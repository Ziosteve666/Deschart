"""Compile an approved IDX EOD feed into one atomically published local release."""
import argparse
import errno
import fcntl
import json
import os
import sqlite3
from collections import Counter
from contextlib import closing, contextmanager
from dataclasses import dataclass
from datetime import datetime, timezone
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
from time import monotonic, sleep

from app.b3.analysis import VERSION, Analysis
from app.b3.market import MAX_RESPONSE, OperatorProvider, ProviderFailure
from app.b3.store import PostgresStore
from app.b5.feed import FeedContract
from app.market_data.eod import FORMAT, MAX_SYMBOLS, Coverage, PublishedEodProvider, Release, licensed_universe
from app.market_data.models import JAKARTA

MAX_SECONDS = 3600
MAX_BYTES = 256 * 1024 * 1024
MAX_ROW = 48_000


@dataclass(frozen=True)
class Publication:
    coverage: Coverage
    changed: bool


@contextmanager
def publication_lock(output: Path):
    with output.with_name(f".{output.name}.lock").open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as exc:
            if exc.errno in (errno.EACCES, errno.EAGAIN):
                raise ValueError("IDX refresh already running") from None
            raise
        yield


def reserve_http_request(path: Path, contract: FeedContract, *, at: datetime | None = None):
    """Persist usage across worker exits and retries, with no network calls on rejection."""
    now = at if at is not None else datetime.now(timezone.utc)
    jakarta_day = now.astimezone(JAKARTA).date().isoformat()
    minute_ago = now.timestamp() - 60
    path.touch(mode=0o600, exist_ok=True)
    with closing(sqlite3.connect(path, timeout=2)) as db, db:
        db.execute("begin immediate")
        db.execute("create table if not exists requests (day text not null, started real not null)")
        db.execute("create index if not exists by_minute on requests (started)")
        db.execute("delete from requests where day < ? and started <= ?", (jakarta_day, minute_ago))
        minute = db.execute("select count(*) from requests where started > ?", (minute_ago,)).fetchone()[0]
        if minute >= contract.requests_per_minute:
            raise ProviderFailure("provider_rate_limited")
        daily = db.execute("select count(*) from requests where day = ?", (jakarta_day,)).fetchone()[0]
        if daily >= contract.requests_per_day:
            raise ProviderFailure("provider_rate_limited")
        db.execute("insert into requests values (?, ?)", (jakarta_day, now.timestamp()))


def screener_row(ticker, status, reason, view=None):
    return {
        "ticker": ticker, "status": status, "reason": reason, "analysis_id": None, "attempt": 1,
        "provenance": view["provenance"] if view else None,
        "stochastic": view["views"]["stochastic"] if view else None,
        "rsi": view["views"]["rsi"] if view else None,
    }


def verify_bars(data, calendar):
    snapshot = data.snapshot
    bars = snapshot.candles
    if data.audit.currency != "IDR" or any(bar.finality != "final" for bar in bars):
        raise ProviderFailure("invalid_snapshot")
    if any(left.date != calendar.previous(right.date) for left, right in zip(bars, bars[1:])):
        raise ProviderFailure("session_gap")
    if snapshot.adjustment == "raw" and any(
        bar.traded_value_idr is not None and not bar.low * bar.volume <= bar.traded_value_idr <= bar.high * bar.volume
        for bar in bars
    ):
        raise ProviderFailure("inconsistent_traded_value")


def identity_metadata(universe, session):
    manifest = universe.model_dump(mode="json")
    manifest["feed"]["usage"] = sorted(manifest["feed"]["usage"])
    manifest["feed"]["calendar"]["closures"] = sorted(manifest["feed"]["calendar"]["closures"])
    return json.dumps([manifest, str(session)], sort_keys=True).encode()


def publish(source: OperatorProvider, output: Path, analysis: Analysis, *, at: datetime | None = None,
            max_symbols=MAX_SYMBOLS, max_seconds=MAX_SECONDS) -> Publication:
    if not 1 <= max_symbols <= MAX_SYMBOLS or not 1 <= max_seconds <= MAX_SECONDS:
        raise ValueError("Invalid IDX refresh budget")
    def clock():
        return at if at is not None else datetime.now(timezone.utc)

    start = clock()
    if start.utcoffset() is None:
        raise ValueError("Refresh time must be timezone aware")
    deadline = monotonic() + max_seconds
    with publication_lock(output):
        universe = source.universe
        if not source.approval or not licensed_universe(universe, source.approval):
            raise ValueError("IDX feed approval or coverage is invalid")
        feed = universe.feed
        calendar = feed.calendar
        session = calendar.expected(start)
        if not session or universe.updated_at > start:
            raise ValueError("IDX calendar or source timestamp is unverified")
        count = len(universe.symbols) + len(universe.unavailable)
        if count > max_symbols:
            raise ValueError("IDX ticker budget exceeded")
        requests = len(universe.symbols) + int(feed.corporate_actions)
        if source.endpoint and (requests > feed.requests_per_day or (requests - 1) * 60 / feed.requests_per_minute > max_seconds):
            raise ValueError("IDX provider request budget cannot cover this publication")
        previous = PublishedEodProvider(output, source.approval).release() if output.exists() else None
        if previous and (previous.universe.scope != universe.scope or session < previous.coverage.session
                         or universe.updated_at < previous.universe.updated_at):
            raise ValueError("IDX source changed or candidate is older than the active publication")
        with TemporaryDirectory(prefix=".idx-stage-", dir=output.parent) as staging:
            candidate = Path(staging) / "release.sqlite"
            release = compile_release(source, candidate, universe, session, clock, analysis, deadline)
            if previous:
                if previous.coverage.release == release.coverage.release:
                    return Publication(previous.coverage, changed=False)
                if previous.data_revision != release.data_revision and universe.updated_at <= previous.universe.updated_at:
                    raise ValueError("Changed IDX data requires a newer manifest timestamp")
            # The temporary directory is private and the published file is
            # readable only by the operator and its service group.
            candidate.chmod(0o640)
            with candidate.open("rb") as file:
                os.fsync(file.fileno())
            os.replace(candidate, output)
            directory = os.open(output.parent, os.O_RDONLY | os.O_DIRECTORY)
            try:
                os.fsync(directory)
            finally:
                os.close(directory)
            return Publication(release.coverage, changed=True)


def compile_release(source, path, universe, session, clock, analysis, deadline):
    digest = sha256(identity_metadata(universe, session))
    feed = universe.feed
    counts, errors = Counter(), Counter()
    first_error = None
    rsi = analysis.config["rsi"]
    min_bars = max(analysis.rsi.min_final_bars, analysis.stochastic.min_final_bars, rsi["period"] + 1, 50)
    turnover_window = max(analysis.rsi.liquidity_window, analysis.stochastic.liquidity_window)
    ready_at = monotonic()

    def reserve():
        nonlocal ready_at
        delay = max(ready_at - monotonic(), 0)
        if monotonic() + delay >= deadline:
            raise ValueError("IDX refresh time budget exceeded")
        if delay:
            sleep(delay)
        if source.endpoint:
            ready_at = monotonic() + 60 / feed.requests_per_minute

    def write(db, ticker, data, row):
        envelope = data.model_dump_json() if data else None
        result = json.dumps(row, ensure_ascii=False, separators=(",", ":"))
        if len(result.encode()) > MAX_ROW or (envelope and len(envelope.encode()) > MAX_RESPONSE):
            raise ValueError("IDX publication row budget exceeded")
        digest.update(json.dumps([ticker, envelope, row["reason"] if data is None else None],
                                 separators=(",", ":")).encode())
        db.execute("insert into stocks values (?, ?, ?, ?)", (ticker, envelope, row["reason"], result))

    with closing(sqlite3.connect(path)) as db, db:
        db.executescript(f"""
            pragma page_size=4096;
            pragma user_version={FORMAT};
            pragma max_page_count={MAX_BYTES // 4096};
            create table stocks (ticker text primary key, envelope text, reason text, screener text not null);
            create table release (metadata text not null, actions text);
        """)
        for ticker in sorted(universe.symbols):
            reserve()
            try:
                data = source.history(ticker, session=session, clock=clock)
                verify_bars(data, feed.calendar)
            except ProviderFailure as exc:
                code = str(exc)
                if code == "suspended":
                    counts["suspended"] += 1
                    write(db, ticker, None, screener_row(ticker, "skipped", code))
                elif code in ("provider_rate_limited", "provider_unavailable", "universe_unavailable"):
                    raise ValueError(f"IDX refresh interrupted at {ticker}: {code}") from None
                else:
                    errors[code] += 1
                    first_error = first_error or f"{ticker}: {code}"
                continue
            view = analysis.run(data, clock(), calendar=feed.calendar)
            reason = next((contract["reasons"][0] for key, contract in view["contracts"].items()
                           if key in ("stochastic", "rsi") and contract["reasons"]), None)
            if view["status"] == "failed":
                errors[reason or "calculation_failed"] += 1
                first_error = first_error or f"{ticker}: {reason}"
                continue
            counts["validated"] += 1
            counts["short_history"] += len(data.snapshot.candles) < min_bars
            counts["missing_turnover"] += any(bar.traded_value_idr is None for bar in data.snapshot.candles[-turnover_window:])
            write(db, ticker, data, screener_row(ticker, view["status"], reason, view))
        if errors:
            raise ValueError(f"IDX refresh rejected ({first_error}; {dict(errors)})")
        if not counts["validated"]:
            raise ValueError("IDX publication has no validated candles")
        for ticker in sorted(universe.unavailable):
            write(db, ticker, None, screener_row(ticker, "unavailable", "coverage_unavailable"))
        actions = None
        if feed.corporate_actions:
            reserve()
            actions = source.corporate_actions().model_dump_json()
            digest.update(actions.encode())
        published_at = clock()
        if source.universe != universe or monotonic() >= deadline or feed.calendar.expected(published_at) != session:
            raise ValueError("IDX source or expected session changed during the refresh, or exceeded its time budget")
        data_revision = digest.hexdigest()
        revision = sha256(json.dumps([FORMAT, VERSION, data_revision, analysis.config], sort_keys=True).encode()).hexdigest()
        coverage = Coverage(
            release=revision, session=session, published_at=published_at, validated=counts["validated"],
            suspended=counts["suspended"], unavailable=len(universe.unavailable),
            short_history=counts["short_history"], missing_turnover=counts["missing_turnover"],
        )
        release = Release(universe=universe, coverage=coverage, settings=analysis.config,
                          analysis_version=VERSION, data_revision=data_revision)
        db.execute("insert into release values (?, ?)", (release.model_dump_json(), actions))
    return release


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--universe", type=Path, required=True, help="Operator-approved B5 manifest")
    inputs = parser.add_mutually_exclusive_group(required=True)
    inputs.add_argument("--directory", type=Path, help="Approved normalized export")
    inputs.add_argument("--https", action="store_true", help="Read DESCHART_B3_FEED_URL using its provider credential")
    parser.add_argument("--output", type=Path, required=True, help="SQLite publication on a durable volume")
    parser.add_argument("--max-symbols", type=int, default=MAX_SYMBOLS)
    parser.add_argument("--max-seconds", type=int, default=MAX_SECONDS)
    args = parser.parse_args()
    approval = os.getenv("DESCHART_B5_DATA_APPROVAL", "").strip()
    endpoint = os.getenv("DESCHART_B3_FEED_URL") if args.https else None
    token = os.getenv("DESCHART_B3_FEED_TOKEN") if args.https else None
    dsn = os.getenv("DESCHART_B3_DATABASE_URL") or os.getenv("DESCHART_DATABASE_URL")
    if not approval or (args.https and not (endpoint and token)) or not dsn:
        parser.exit(2, "IDX refresh requires an approval reference, credentials for HTTPS, and the B3 database login.\n")
    try:
        owner = PostgresStore(dsn).current_rsi_settings()
        if owner is None:
            raise ValueError("Owner RSI configuration is unavailable")
        analysis = Analysis({"rsi": {"period": owner["period"]}, "stochastic": {}, "planner": {},
                             "rsi_owner_revision": owner["version"]})
        quota = args.output.with_name(f".{args.output.name}.quota.sqlite")
        def guard(contract):
            reserve_http_request(quota, contract)

        source = OperatorProvider(args.universe, args.directory, endpoint, token, ttl=0, approval=approval,
                                  request_guard=guard if args.https else None)
        result = publish(source, args.output, analysis, max_symbols=args.max_symbols, max_seconds=args.max_seconds)
    except (ValueError, ProviderFailure) as exc:
        parser.exit(1, f"IDX refresh failed: {exc}\n")
    except Exception as exc:
        parser.exit(1, f"IDX refresh failed: {type(exc).__name__}\n")
    print(json.dumps({"changed": result.changed, **result.coverage.model_dump(mode="json")}))


if __name__ == "__main__":
    main()
