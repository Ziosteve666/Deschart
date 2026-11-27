"""Durable bounded jobs and append-only analysis artifacts in private PostgreSQL."""
import hashlib
import json
from contextlib import contextmanager
from datetime import date
from uuid import UUID, uuid4

import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from .market import Universe

QUEUE_LOCK = 23_870_431
WORK_LOCK = 23_870_432


class JobConflict(Exception):
    pass


def retry_delay(job: dict) -> int:
    return 60 * (2 ** (job["attempt"] - 1)) if job["kind"] == "eod" else 60


def artifact_id(scope: str, view: dict, reference) -> str:
    provenance = view["provenance"].copy()
    # Exact evaluation time is retained in the immutable first result. Between
    # close/finality boundaries the same observed revision and configs are reusable.
    provenance.pop("evaluated_at")
    contracts = view["contracts"]
    rules = {key: (contract["engine_version"], contract["config_id"], contract["status"], contract["reasons"])
             for key, contract in contracts.items()}
    identity = [scope, view["version"], provenance, rules, view["rsi_period"],
                reference.model_dump(mode="json") if reference else None]
    if (revision := view["settings"].get("rsi_owner_revision")) is not None:
        identity.append(revision)
    return hashlib.sha256(json.dumps(identity, sort_keys=True).encode()).hexdigest()


class PostgresStore:
    def __init__(self, dsn: str):
        self.dsn = dsn

    @staticmethod
    @contextmanager
    def writer_transaction(conn):
        with conn.transaction():
            conn.execute("set local statement_timeout = '5s'")
            conn.execute("set local role deschart_market_writer")
            yield conn

    @contextmanager
    def connection(self, worker=None):
        if worker is not None:
            with self.writer_transaction(worker) as conn:
                yield conn
            return
        with psycopg.connect(self.dsn, connect_timeout=5, sslmode="verify-full", row_factory=dict_row) as conn:
            with self.writer_transaction(conn):
                yield conn

    @contextmanager
    def worker(self):
        # Writes use the same session that owns the lease. A disconnected
        # worker cannot write after another process takes over.
        with psycopg.connect(self.dsn, connect_timeout=5, autocommit=True, sslmode="verify-full",
                             row_factory=dict_row) as conn:
            row = conn.execute("select pg_try_advisory_lock(%s) as locked", (WORK_LOCK,)).fetchone()
            yield conn if row["locked"] else None

    def enqueue(self, scope: str, kind: str, session: date, universe: Universe, symbols: tuple[str, ...],
                settings: dict, rules: str, retry: UUID | None = None, *, eod_enabled=False, account_job=False):
        if kind == "eod" and not eod_enabled:
            raise JobConflict("paused_eod")
        with self.connection() as conn:
            conn.execute("select pg_advisory_xact_lock(%s)", (QUEUE_LOCK,))
            active = conn.execute(
                """select * from deschart_market.b3_job where status in ('queued','running')"""
            ).fetchone()
            if active and active["kind"] == "eod" and not eod_enabled:
                if not account_job or not conn.execute(
                    "select pg_try_advisory_xact_lock(%s) as acquired", (WORK_LOCK,)
                ).fetchone()["acquired"]:
                    raise JobConflict("paused_eod")
                conn.execute(
                    "update deschart_market.b3_job set status='incomplete', finished_at=now() where id=%s",
                    (active["id"],),
                )
                active = None
            if active:
                if (active["scope"] != scope or (universe.feed and active["kind"] != kind)
                        or (retry and active["id"] != retry)):
                    raise JobConflict("active_other_source")
                return active
            previous = None
            if retry:
                previous = conn.execute(
                    "select * from deschart_market.b3_job where id=%s and scope=%s and kind='manual'",
                    (retry, scope),
                ).fetchone()
                if not previous or previous["session"] != session:
                    raise JobConflict("retry_unavailable")
            elif kind == "eod":
                previous = conn.execute(
                    "select * from deschart_market.b3_job where scope=%s and kind='eod' and session=%s",
                    (scope, session),
                ).fetchone()
            if previous:
                if retry and (previous["status"] == "complete" or previous["attempt"] >= 3
                              or previous["rules"] != rules or previous["universe"]["revision"] != universe.revision):
                    raise JobConflict("retry_unavailable")
                if (previous["status"] != "complete" and previous["attempt"] < 3 and previous["rules"] == rules
                        and previous["universe"]["revision"] == universe.revision):
                    updated = conn.execute(
                        """update deschart_market.b3_job
                           set status='queued', attempt=attempt+1, finished_at=null
                           where id=%s and finished_at <= now() - make_interval(secs => %s) returning *""",
                        (previous["id"], retry_delay(previous)),
                    ).fetchone()
                    if updated:
                        return updated
                    if retry:
                        raise JobConflict("scan_cooldown")
                return previous
            if universe.mode == "personal_csv" and kind == "manual":
                saved = conn.execute(
                    """select * from deschart_market.b3_job where scope=%s and kind='manual'
                       and session=%s and universe->>'revision'=%s and settings=%s and rules=%s
                       order by created_at desc limit 1""",
                    (scope, session, universe.revision, Jsonb(settings), rules),
                ).fetchone()
                if saved:
                    saved["outcomes"] = self.outcomes(conn, saved["id"])
                    return saved
                total = conn.execute(
                    "select count(*) as total from deschart_market.b3_job where scope=%s", (scope,),
                ).fetchone()["total"]
                if total >= 365:
                    raise JobConflict("personal_archive_full")
            if kind == "manual" and universe.feed:
                recent = conn.execute(
                    """select id from deschart_market.b3_job where kind='manual'
                       and created_at > now() - interval '60 seconds' limit 1"""
                ).fetchone()
                if recent:
                    raise JobConflict("scan_cooldown")
            elif kind == "manual":
                recent = conn.execute(
                    """select id from deschart_market.b3_job where scope=%s and kind='manual'
                       and created_at > now() - interval '60 seconds' limit 1""", (scope,),
                ).fetchone()
                if recent:
                    raise JobConflict("scan_cooldown")
            return conn.execute(
                """insert into deschart_market.b3_job
                   (id, scope, kind, session, status, universe, symbols, settings, rules)
                   values (%s,%s,%s,%s,'queued',%s,%s,%s,%s) returning *""",
                (uuid4(), scope, kind, session, Jsonb(universe.model_dump(mode="json")), list(symbols),
                 Jsonb(settings), rules),
            ).fetchone()

    def job(self, scope: str, job: UUID | None = None):
        with self.connection() as conn:
            if job is not None:
                row = conn.execute("select * from deschart_market.b3_job where scope=%s and id=%s",
                                   (scope, job)).fetchone()
            else:
                row = conn.execute(
                    """select * from deschart_market.b3_job where scope=%s
                       order by (status in ('queued','running')) desc, created_at desc limit 1""", (scope,),
                ).fetchone()
            if not row:
                return None
            return {**row, "outcomes": self.outcomes(conn, row["id"])}

    @staticmethod
    def outcomes(conn, job_id):
        return conn.execute(
            """select ticker,status,reason,attempt,analysis_id from deschart_market.b3_outcome
               where job_id=%s order by ticker""", (job_id,),
        ).fetchall()

    def current_rsi_settings(self):
        with self.connection() as conn:
            return conn.execute(
                "select version, period from deschart_accounts.rsi_versions order by version desc limit 1"
            ).fetchone()

    def active_account_scope(self):
        with self.connection() as conn:
            row = conn.execute(
                """select scope from deschart_market.b3_job
                   where scope like 'b4-account:%' and status in ('queued','running')"""
            ).fetchone()
            return row["scope"] if row else None

    def fail_replaced_account_scope(self, scope: str):
        with self.worker() as worker:
            if worker is not None:
                with self.connection(worker) as conn:
                    conn.execute(
                        """update deschart_market.b3_job set status='failed', finished_at=now()
                           where scope=%s and scope like 'b4-account:%%' and status in ('queued','running')""",
                        (scope,),
                    )

    def retire_other_source(self, worker, scope: str, *, eod_enabled=False):
        with self.connection(worker) as conn:
            conn.execute(
                """update deschart_market.b3_job set status='failed', finished_at=now()
                   where scope<>%s and status in ('queued','running') and (kind='manual' or %s)""",
                (scope, eod_enabled),
            )

    def pending(self, worker, scope: str, *, eod_enabled=False):
        with self.connection(worker) as conn:
            return conn.execute(
                """update deschart_market.b3_job set status='running', started_at=coalesce(started_at,now())
                   where scope=%s and status in ('queued','running') and (kind='manual' or %s)
                   returning *""", (scope, eod_enabled),
            ).fetchone()

    def processed(self, worker, job: UUID):
        with self.connection(worker) as conn:
            return {row["ticker"]: row for row in conn.execute(
                "select ticker,status,attempt,reason from deschart_market.b3_outcome where job_id=%s", (job,)
            )}

    def save(self, worker, job: dict, ticker: str, status: str, reason: str | None, view: dict | None, data):
        with self.connection(worker) as conn:
            identifier = None
            if view:
                identifier = artifact_id(job["scope"], view, data.reference)
                payload = {**view, "session_reference": data.reference.model_dump(mode="json") if data.reference else None}
                payload["series"] = [
                    {key: bar[key] for key in ("ma20", "ma50", "rsi", "k", "d")} for bar in view["series"]
                ]
                conn.execute(
                    """insert into deschart_market.b3_snapshot (snapshot_id, candles) values (%s,%s)
                       on conflict do nothing""", (data.snapshot_id, Jsonb(
                           [bar.model_dump(mode="json") for bar in data.snapshot.candles]
                       )),
                )
                conn.execute(
                    """insert into deschart_market.b3_analysis (id, snapshot_id, scope, ticker, payload)
                       values (%s,%s,%s,%s,%s) on conflict do nothing""",
                    (identifier, data.snapshot_id, job["scope"], ticker, Jsonb(payload)),
                )
            conn.execute(
                """insert into deschart_market.b3_outcome (job_id,ticker,status,reason,attempt,analysis_id)
                   values (%s,%s,%s,%s,%s,%s) on conflict (job_id,ticker) do update
                   set status=excluded.status, reason=excluded.reason, attempt=excluded.attempt,
                       analysis_id=excluded.analysis_id""",
                (job["id"], ticker, status, reason, job["attempt"], identifier),
            )

    def finish(self, worker, job: UUID, status: str, publish: bool):
        with self.connection(worker) as conn:
            conn.execute(
                """update deschart_market.b3_job set status=%s, finished_at=now(),
                   published_at=case when %s then now() else published_at end where id=%s""",
                (status, publish, job),
            )

    @staticmethod
    def publication(conn, scope: str, shared: str | None, job_id: UUID | None = None):
        return conn.execute(
            """select * from deschart_market.b3_job
               where scope=any(%s) and published_at is not null and (%s::uuid is null or id=%s)
               order by session desc, (scope=%s) desc, published_at desc, id desc limit 1""",
            ([scope, shared] if shared else [scope], job_id, job_id, scope),
        ).fetchone()

    def published(self, scope: str, *, shared: str | None = None, job_id: UUID | None = None):
        with self.connection() as conn:
            row = self.publication(conn, scope, shared, job_id)
            if not row:
                return None, []
            results = conn.execute(
                """select o.ticker, o.status, o.reason, o.analysis_id, o.attempt,
                   a.payload->'views'->'stochastic' as stochastic, a.payload->'views'->'rsi' as rsi,
                   a.payload->'provenance' as provenance
                   from deschart_market.b3_outcome o left join deschart_market.b3_analysis a
                     on a.id=o.analysis_id
                   where o.job_id=%s order by o.ticker""", (row["id"],),
            ).fetchall()
        return row, results

    def publication_history(self, scope: str, shared: str | None):
        with self.connection() as conn:
            return conn.execute(
                """select id, kind, session, status, published_at,
                          settings #> '{rsi,period}' as rsi_period
                   from deschart_market.b3_job where scope=any(%s) and published_at is not null
                   order by session desc, published_at desc, id desc limit 12""",
                ([scope, shared] if shared else [scope],),
            ).fetchall()

    def watchlist(self, scope: str, shared: str | None, symbols: list[str]):
        with self.connection() as conn:
            job = self.publication(conn, scope, shared)
            if not job:
                return None, []
            rows = conn.execute(
                """select o.ticker, o.analysis_id,
                   case when a.payload->'series'<>'[]'::jsonb then (s.candles->-1)->'close' end as close,
                   case when a.payload->'series'<>'[]'::jsonb then (s.candles->-2)->'close' end as previous_close,
                   coalesce(a.payload #> '{views,stochastic,confirmed,0,title}',
                            a.payload #> '{views,stochastic,early_watch,0,title}',
                            a.payload #> '{views,stochastic,risk_warnings,0,title}') as stochastic,
                   coalesce(a.payload #> '{views,rsi,confirmed,0,title}',
                            a.payload #> '{views,rsi,risk_warnings,0,title}') as rsi
                   from deschart_market.b3_outcome o left join deschart_market.b3_analysis a on a.id=o.analysis_id
                     left join deschart_market.b3_snapshot s on s.snapshot_id=a.snapshot_id
                   where o.job_id=%s and o.ticker=any(%s) order by o.ticker""", (job["id"], symbols),
            ).fetchall()
        return job, rows

    def profile(self, scope: str, ticker: str, identifier: str):
        with self.connection() as conn:
            row = conn.execute(
                """select a.payload, s.candles from deschart_market.b3_analysis a
                   join deschart_market.b3_snapshot s using (snapshot_id)
                   where a.id=%s and a.scope=%s and a.ticker=%s""", (identifier, scope, ticker),
            ).fetchone()
        if not row:
            return None
        payload = row["payload"]
        if payload["series"]:
            payload["series"] = [{**bar, **indicator} for bar, indicator in
                                 zip(row["candles"], payload["series"], strict=True)]
        return payload

    def eod_status(self, scope: str):
        with self.connection() as conn:
            latest = conn.execute(
                """select id,session,status,attempt,finished_at,universe->>'revision' as universe_revision from deschart_market.b3_job
                   where scope=%s and kind='eod' order by session desc limit 8""", (scope,),
            ).fetchall()
            completed = conn.execute(
                """select session,published_at from deschart_market.b3_job
                   where scope=%s and kind='eod' and status='complete' order by session desc limit 1""",
                (scope,),
            ).fetchone()
        return latest, completed
