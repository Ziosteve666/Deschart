"""Ingest real IDX histories into a private market database and run a full technical scan."""

import argparse
import csv
import hashlib
import json
import os
import subprocess
import sys
from contextlib import closing, nullcontext
from datetime import date, datetime
from pathlib import Path
from time import monotonic, sleep

from app.b3.market import OperatorProvider, ProviderFailure
from app.b3.store import PostgresStore
from app.engines.b2.common import DailyBar
from app.engines.calendar import calendar_is_covered, is_trading_day
from app.idx.store import (
    ARCHIVE,
    BATCH,
    connect,
    coverage_report,
    expected,
    initialize,
    queue,
    save_history,
    step,
)
from app.market_data.eod import MAX_SYMBOLS, licensed_universe
from app.market_data.models import JAKARTA, normalize
from app.market_data.provider import universe
from tools.idx_zio_archive import ZioArchive
from tools.publish_idx_eod import publication_lock, reserve_http_request, verify_bars

ARCHIVE_REV = "9bb3b26bd28ab46bc2f3e74a7c03805ce053301b"


def permission_key(approval):
    return hashlib.sha256(approval.encode()).hexdigest()


class Archive:
    source = ARCHIVE
    revision = ARCHIVE_REV
    identity = "historical:pholenk"
    calendar = None
    signature = ARCHIVE_REV + ":ohlcv.v1"
    incremental = False

    def __init__(self, root):
        self.root = root
        # Verify provenance from Git objects. Ignore local working-tree modifications.
        files = subprocess.check_output(
            ["git", "-C", root, "ls-tree", "--name-only", ARCHIVE_REV + ":dataset/stocks/csv"], text=True
        )
        self.files = set(files.splitlines())
        self.symbols = universe()
        self.last = date.fromisoformat(expected(None))

    def fetch(self, ticker):
        name = f"{ARCHIVE_REV}:dataset/stocks/csv/{ticker}.csv"
        if ticker + ".csv" not in self.files:
            raise ProviderFailure("missing_export")
        raw = subprocess.check_output(["git", "-C", self.root, "show", name])
        rows = csv.DictReader(raw.decode("utf-8-sig").splitlines())
        bars, seen = [], set()
        rejected = 0
        for row in rows:
            day = date.fromisoformat(row["Date"])
            if not calendar_is_covered(day):
                continue
            if (
                normalize(row["Ticker"]) != ticker
                or day in seen
                or day > self.last
                or not is_trading_day(day)
            ):
                raise ProviderFailure("invalid_session_or_symbol")
            seen.add(day)
            try:
                bars.append(
                    DailyBar(
                        date=day,
                        volume=int(row["Volume"]),
                        finality="final",
                        **{k: float(row[k.title()]) for k in ("open", "high", "low", "close")},
                    )
                )
            except ValueError:
                rejected += 1
        origin = (ARCHIVE_REV, None, datetime.now(JAKARTA).isoformat())
        return sorted(bars, key=lambda bar: bar.date), "raw", rejected, origin

    def verify(self):
        # Data was read from immutable Git blobs at the pinned revision.
        return


class Licensed:
    incremental = True

    def __init__(self, path, manifest, directory, https):
        approval = os.environ.get("DESCHART_B5_DATA_APPROVAL", "").strip()
        url = os.environ.get("DESCHART_B3_FEED_URL") if https else None
        token = os.environ.get("DESCHART_B3_FEED_TOKEN") if https else None
        if not approval or (https and not (url and token)):
            raise ValueError("Feed approval and configured source required")
        quota = path.with_suffix(".quota.sqlite")
        self.provider = OperatorProvider(
            manifest,
            directory,
            url,
            token,
            ttl=0,
            approval=approval,
            request_guard=lambda feed: reserve_http_request(quota, feed),
        )
        self.manifest = self.provider.universe
        if not licensed_universe(self.manifest, approval) or self.manifest.updated_at > datetime.now(JAKARTA):
            raise ValueError("Invalid licensed universe")
        feed = self.manifest.feed
        calendar = feed.calendar.model_dump(mode="json")
        calendar["closures"] = sorted(calendar["closures"])
        self.calendar = json.dumps(calendar, sort_keys=True)
        self.source = self.manifest.source
        self.revision = self.manifest.revision
        self.identity = f"licensed:{permission_key(approval)}:{self.manifest.scope}"
        self.symbols = sorted((*self.manifest.symbols, *self.manifest.unavailable))
        self.session = date.fromisoformat(expected(self.calendar))
        self.delay = 60 / feed.requests_per_minute if https else 0
        self.next_request = 0.0
        self.signature = hashlib.sha256(manifest.read_bytes()).hexdigest() + ":" + self.session.isoformat()

    def fetch(self, ticker):
        if ticker in self.manifest.unavailable:
            raise ProviderFailure("coverage_unavailable")
        sleep(max(0, self.next_request - monotonic()))
        self.next_request = monotonic() + self.delay
        data = self.provider.history(ticker, session=self.session)
        verify_bars(data, self.manifest.feed.calendar)
        basis = json.dumps(
            [
                data.snapshot.adjustment,
                data.audit.adjustment_revision,
                data.audit.adjustment_method,
                data.audit.calendar_revision,
            ]
        )
        origin = (data.revision, data.published_at.isoformat(), data.snapshot.as_of.isoformat())
        return data.snapshot.candles, basis, 0, origin

    def verify(self):
        if self.provider.universe != self.manifest or expected(self.calendar) != self.session.isoformat():
            raise ValueError("Universe or session changed during ingestion")


def ingest(path, source, *, refresh=False):
    started = monotonic()
    if not 0 < len(source.symbols) <= MAX_SYMBOLS:
        raise ValueError("Invalid market universe size")
    with publication_lock(path):
        initialize(path, source.identity)
        with connect(path) as db:
            active = db.execute("select i.* from dataset d join imports i on i.id=d.active").fetchone()
            previous = active["id"] if active else None
            if active and json.loads(active["calendar"] or "null") != json.loads(source.calendar or "null"):
                previous = None
            same = active is not None and active["signature"] == source.signature
            if same and not refresh:
                needs_retry = db.execute(
                    "select 1 from coverage where import_id=? and reason is not null limit 1", (previous,)
                ).fetchone()
                if not source.incremental or not needs_retry:
                    return previous
            pending = db.execute(
                """select id from imports where signature=? and state='staging'
                                    and id > ? order by id desc limit 1""",
                (source.signature, active["id"] if active else 0),
            ).fetchone()
            if pending:
                run = pending["id"]
            else:
                run = db.execute(
                    """insert into imports(source,revision,calendar,attempted,signature,state)
                    values(?,?,?,?,?,'staging')""",
                    (
                        source.source,
                        source.revision,
                        source.calendar,
                        datetime.now(JAKARTA).isoformat(),
                        source.signature,
                    ),
                ).lastrowid
            done = {r[0] for r in db.execute("select ticker from coverage where import_id=?", (run,))}
        stopped = None
        for start in range(0, len(source.symbols), BATCH):
            for ticker in source.symbols[start : start + BATCH]:
                if ticker in done:
                    continue
                with connect(path) as db:
                    old = db.execute(
                        "select * from coverage where import_id=? and ticker=?", (previous, ticker)
                    ).fetchone()
                history = (old["history"], old["last_session"], old["bars"]) if old else (None, None, 0)
                origin = (
                    (old["provider_revision"], old["published_at"], old["acquired_at"])
                    if old
                    else (None, None, None)
                )
                rejected = 0
                reason = None
                # Skip verified tickers on retries. An operator can request corrected same-session bars.
                reuse = same and old and not old["reason"] and not refresh
                if not reuse:
                    if monotonic() - started >= 3600:
                        stopped = "time_budget_exhausted"
                    try:
                        if stopped:
                            raise ProviderFailure(stopped)
                        bars, basis, rejected, updated = source.fetch(ticker)
                        if not bars:
                            raise ProviderFailure("no_valid_ohlcv")
                        if (
                            old
                            and old["published_at"]
                            and updated[1]
                            and datetime.fromisoformat(updated[1])
                            < datetime.fromisoformat(old["published_at"])
                        ):
                            raise ProviderFailure("regressive_publication")
                        with connect(path) as db:
                            history = save_history(db, bars, basis, old, incremental=source.incremental)
                        origin = updated
                        reason = "invalid_ohlcv_rows" if rejected else None
                    except (ValueError, KeyError, ProviderFailure) as exc:
                        reason = str(exc) if isinstance(exc, ProviderFailure) else "invalid_snapshot"
                        if reason in ("provider_rate_limited", "provider_unavailable"):
                            stopped = reason
                with connect(path) as db:
                    db.execute(
                        "insert into coverage values(?,?,?,?,?,?,?,?,?,?)",
                        (run, ticker, *history, rejected, reason, *origin),
                    )
        source.verify()
        with connect(path) as db:
            db.execute("update imports set state='published' where id=?", (run,))
            db.execute("update dataset set active=? where id=1", (run,))
        return run


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", type=Path, required=True)
    tasks = parser.add_subparsers(dest="action", required=True)
    tasks.add_parser("archive").add_argument("checkout", type=Path)
    zio = tasks.add_parser("zio-archive")
    zio.add_argument("--archive", type=Path, required=True)
    zio.add_argument("--metadata", type=Path, required=True)
    zio.add_argument("--confirm-private-use", action="store_true", required=True)
    feed = tasks.add_parser("feed")
    feed.add_argument("--manifest", type=Path, required=True)
    feed.add_argument(
        "--refresh-same-session", action="store_true", help="Check verified tickers for provider corrections"
    )
    inputs = feed.add_mutually_exclusive_group(required=True)
    inputs.add_argument("--directory", type=Path)
    inputs.add_argument("--https", action="store_true")
    scan = tasks.add_parser("scan")
    periods = scan.add_mutually_exclusive_group()
    periods.add_argument("--period", type=int, choices=range(2, 257), default=10, metavar="2..256")
    periods.add_argument("--owner-settings", action="store_true", help="Use the existing Owner RSI period")
    tasks.add_parser("report")
    args = parser.parse_args()
    if args.action in ("archive", "zio-archive", "feed"):
        if args.action == "zio-archive":
            source = ZioArchive(args.archive, args.metadata, confirmed=args.confirm_private_use)
        elif args.action == "archive":
            source = Archive(args.checkout)
        else:
            source = Licensed(args.db, args.manifest, args.directory, args.https)
        with closing(source) if isinstance(source, ZioArchive) else nullcontext(source):
            run = ingest(args.db, source, refresh=getattr(args, "refresh_same_session", False))
        with connect(args.db) as db:
            counts = dict(
                db.execute(
                    """select coalesce(reason,'validated'),count(*) from coverage
                                        where import_id=? group by reason""",
                    (run,),
                )
            )
        print(json.dumps({"import_id": run, "tickers": len(source.symbols), "outcomes": counts}))
        if args.action == "feed" and set(counts) - {"validated", "coverage_unavailable", "suspended"}:
            raise SystemExit(1)
    elif args.action == "scan":
        period = args.period
        if args.owner_settings:
            dsn = os.getenv("DESCHART_B3_DATABASE_URL") or os.getenv("DESCHART_DATABASE_URL")
            owner = PostgresStore(dsn).current_rsi_settings() if dsn else None
            if not owner:
                parser.exit(2, "Owner RSI configuration is unavailable.\n")
            period = owner["period"]
        job = queue(args.db, period)
        while step(args.db):
            pass
        print(json.dumps({"scan_id": job}))
    else:
        with connect(args.db) as db:
            release = db.execute("select i.* from imports i join dataset d on d.active=i.id").fetchone()
            if release is None:
                parser.exit(1, "No completed market import.\n")
            coverage_report(
                db,
                sys.stdout,
                release["id"],
                expected(release["calendar"]),
                historical=release["calendar"] is None,
            )


if __name__ == "__main__":
    main()
