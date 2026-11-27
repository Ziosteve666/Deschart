"""Coordinate a small batch on one web worker, with durable recovery."""
import logging
from collections import Counter
from datetime import date, datetime, timedelta, timezone
from threading import Lock
from time import monotonic
from zoneinfo import ZoneInfo

from app.b5.feed import FeedCalendar
from app.engines.b2.common import SessionContext
from app.market_data.eod import PublishedEodProvider
from .analysis import Analysis, reason_text
from .market import FixtureProvider, Provider, ProviderFailure, Universe
from .store import JobConflict, PostgresStore, retry_delay

JAKARTA = ZoneInfo("Asia/Jakarta")
RULES = "b3.1"
LOG = logging.getLogger("uvicorn.error").getChild("deschart.scan")

JOB_LABELS = {
    "queued": "Dalam antrean", "running": "Sedang dipindai", "complete": "Selesai",
    "partial": "Selesai sebagian", "incomplete": "Data sesi belum lengkap", "failed": "Pemindaian gagal",
}
OUTCOME_LABELS = {
    "success": "Berhasil", "failed": "Gagal", "skipped": "Dilewati", "unavailable": "Data belum tersedia",
}


def recent_sessions(at: datetime, count: int = 3, *, calendar: FeedCalendar | None = None) -> list[date]:
    local = at.astimezone(JAKARTA)
    sessions = SessionContext(calendar)
    if not sessions.covers(local.date()):
        return []
    session = sessions.expected(local)
    days = []
    for _ in range(count):
        if session is None or not sessions.covers(session):
            break
        days.append(session)
        session = sessions.previous(session)
    return days


def job_view(job: dict, outcomes: tuple | list[dict] = ()) -> dict:
    visible = list(outcomes)
    if job["status"] in ("queued", "running"):
        visible = [row for row in outcomes if row["status"] in ("success", "skipped")
                   or row["attempt"] == job["attempt"]]
    settings = job.get("settings", {})
    rsi = settings.get("rsi", {})
    universe = job["universe"]
    scan_scope = (universe.get("feed") or {}).get("scan_symbols")
    retry_at = (job["finished_at"] + timedelta(seconds=retry_delay(job))
                if job.get("finished_at") and job["attempt"] < 3 and job["status"] in ("partial", "incomplete", "failed")
                else None)
    return {
        "processed": len(visible), "retry_at": retry_at,
        "rsi_period": rsi.get("period"), "rsi_owner_revision": settings.get("rsi_owner_revision"),
        "id": job["id"], "kind": job["kind"], "session": job["session"], "status": job["status"],
        "label": JOB_LABELS[job["status"]], "attempt": job["attempt"], "limit": len(job["symbols"]),
        "universe_count": len(scan_scope) if scan_scope else len(universe["symbols"]) + len(universe["unavailable"]),
        "universe_revision": job["universe"]["revision"], "created_at": job["created_at"],
        "finished_at": job["finished_at"], "published_at": job["published_at"],
        "counts": {key: sum(row["status"] == key for row in visible) for key in OUTCOME_LABELS},
        "outcomes": [{"ticker": row["ticker"], "label": OUTCOME_LABELS[row["status"]],
                      "analysis_id": row["analysis_id"], "notice": reason_text(row["reason"]) if row["reason"] else None} for row in visible],
    }


class Coordinator:
    def __init__(self, provider: Provider, store: PostgresStore, limit: int, *, eod_enabled=False, owner_settings=False,
                 full_universe=False, eod_allowed=None):
        self.provider = provider
        self.store = store
        self.limit = limit
        self._eod_enabled = eod_enabled
        self._eod_allowed = eod_allowed
        self.owner_settings = owner_settings
        self.full_universe = full_universe
        self._work_guard = Lock()
        self._last_recovery = float("-inf")

    @property
    def eod_enabled(self):
        return self._eod_enabled and (self._eod_allowed is None or self._eod_allowed())

    def now(self):
        return self.provider.clock if isinstance(self.provider, FixtureProvider) else datetime.now(timezone.utc)

    @property
    def scope(self):
        return self.provider.universe.scope

    def analysis(self):
        if not self.owner_settings:
            return Analysis()
        current = self.store.current_rsi_settings()
        if current is None:
            raise RuntimeError("Initial RSI revision is required")
        return Analysis({"rsi": {"period": current["period"]}, "stochastic": {}, "planner": {},
                         "rsi_owner_revision": current["version"]})

    def enqueue(self, kind: str, session: date, retry=None, *, scope=None, universe: Universe | None = None):
        universe = self.provider.universe if universe is None else universe
        symbols = universe.scan_symbols
        if (self.full_universe or universe.feed) and len(symbols) > self.limit:
            raise JobConflict("scan_capacity")
        return self.store.enqueue(scope or universe.scope, kind, session, universe,
                                  symbols[:self.limit], None if retry else self.analysis().config, RULES,
                                  retry=retry, eod_enabled=self.eod_enabled,
                                  account_job=self.owner_settings and kind == "manual")

    def work(self, scope: str, *, startup=False, recovery=False):
        if not self._work_guard.acquire(blocking=False):
            return
        try:
            if recovery:
                now = monotonic()
                if now - self._last_recovery < 15:
                    return
                self._last_recovery = now
            with self.store.worker() as worker:
                if worker is not None:
                    if startup:
                        self.store.retire_other_source(worker, scope, eod_enabled=self.eod_enabled)
                    self._run(worker, scope)
        except Exception as exc:
            # Job rows and completed outcomes survive. A future trigger can resume.
            # Avoid logging exception arguments from connection strings.
            LOG.error("DESCHART scan interrupted; durable progress retained (%s)", type(exc).__name__)
        finally:
            self._work_guard.release()

    def _run(self, worker, scope):
        job = self.store.pending(worker, scope, eod_enabled=self.eod_enabled)
        if not job:
            return
        universe = self.provider.universe
        original = Universe.model_validate(job["universe"])
        calendar = universe.feed.calendar if universe.feed else None
        days = recent_sessions(self.now(), calendar=calendar)
        if (job["rules"] != RULES or original.revision != universe.revision or original.source != universe.source
                or original.feed != universe.feed or original.symbols != universe.symbols
                or original.unavailable != universe.unavailable or job["session"] not in days
                or (isinstance(self.provider, PublishedEodProvider) and original != universe)):
            self.store.finish(worker, job["id"], "failed", False)
            LOG.warning("DESCHART scan %s session=%s stopped after rules, scope, or session changed",
                        job["kind"], job["session"])
            return
        started = monotonic()
        analysis = Analysis(job["settings"])
        outcomes = self.store.processed(worker, job["id"])
        for ticker in job["symbols"]:
            previous = outcomes.get(ticker)
            if previous and (previous["status"] in ("success", "skipped") or previous["attempt"] == job["attempt"]):
                continue
            data = view = None
            reason = None
            at = self.now()
            try:
                target = job["session"]
                if isinstance(self.provider, PublishedEodProvider):
                    data = self.provider.history(ticker, session=target, expected_universe=original)
                elif calendar and (job["kind"] == "eod" or target != days[0]):
                    data = self.provider.history(ticker, session=target)
                else:
                    data = self.provider.history(ticker)
                at = self.now()
                if not data.matches(universe, ticker):
                    raise ProviderFailure("invalid_snapshot")
                bars = data.snapshot.candles
                tail = bars[-1]
                if tail.finality == "final":
                    finalized = tail.date
                elif job["kind"] == "manual" and tail.finality == "provisional" and len(bars) > 1:
                    finalized = bars[-2].date
                else:
                    finalized = None
                if finalized != job["session"]:
                    raise ProviderFailure("session_incomplete")
                # A final, session-addressed catch-up keeps actual clocks and excludes later bars.
                archive_session = target if calendar and target != days[0] else None
                view = analysis.run(data, at, calendar=calendar, target_session=archive_session)
                status = view["status"]
                for contract in (view["contracts"]["stochastic"], view["contracts"]["rsi"]):
                    if contract["reasons"]:
                        reason = contract["reasons"][0]
                        break
            except ProviderFailure as exc:
                reason = str(exc)
                if reason == "release_changed":
                    self.store.finish(worker, job["id"], "failed", False)
                    return
                if reason == "suspended" and universe.feed and job["kind"] == "eod":
                    status = "skipped"
                else:
                    status = "failed" if reason == "invalid_snapshot" else "unavailable"
            except ValueError:
                status, reason = "failed", "invalid_snapshot"
            self.store.save(worker, job, ticker, status, reason, view, data)
            outcomes[ticker] = {"status": status, "attempt": job["attempt"], "reason": reason}
        counts = Counter(row["status"] for row in outcomes.values())
        if counts["failed"] or counts["unavailable"]:
            if counts["success"] or counts["skipped"]:
                status = "partial"
            else:
                status = "failed" if counts["failed"] else "incomplete"
        else:
            status = "complete"
        publish = status == "complete" or (status == "partial" and (job["kind"] != "eod" or not universe.feed))
        self.store.finish(worker, job["id"], status, publish)
        reasons = Counter(row["reason"] for row in outcomes.values() if row["reason"])
        LOG.info("DESCHART scan %s session=%s status=%s attempt=%d duration=%.2fs counts=%s reasons=%s",
                 job["kind"], job["session"], status, job["attempt"], monotonic() - started, dict(counts), dict(reasons))
