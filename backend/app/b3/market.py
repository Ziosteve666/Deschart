"""Bounded ingestion of operator-approved IDX datasets. Fixture data is isolated."""
import json
import os
from collections import deque
from collections.abc import Callable
from datetime import date, datetime, time, timedelta, timezone
from email.utils import parsedate_to_datetime
from functools import lru_cache
from hashlib import sha256
from math import ceil, sin
from pathlib import Path
from threading import Lock
from time import monotonic, sleep
from typing import Literal, Protocol, Self
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

from pydantic import AwareDatetime, Field, model_validator

from app.b5.feed import CorporateActions, FeedAudit, FeedContract, Suspension
from app.engines.b2.common import MarketSnapshot
from app.engines.b2.trade_planner import SessionReference
from app.engines.calendar import expected_last_candle_date, previous_trading_day
from app.market_data.models import JAKARTA, Record, normalize

MAX_RESPONSE = 512_000


class ProviderFailure(Exception):
    """A machine-readable reason that is translated at the API boundary."""


class Universe(Record):
    mode: Literal["fixture", "licensed", "personal_csv"]
    source: str = Field(min_length=1, max_length=100)
    revision: str = Field(min_length=1, max_length=100)
    updated_at: AwareDatetime
    permission: Literal["synthetic_uat_only", "operator_verified_redistribution", "owner_supplied_personal_use"]
    symbols: tuple[str, ...] = Field(min_length=1, max_length=2000)
    unavailable: tuple[str, ...] = Field(default=(), max_length=2000)
    gaps: tuple[str, ...] = Field(default=(), max_length=50)
    feed: FeedContract | None = None

    @model_validator(mode="after")
    def valid_universe(self) -> Self:
        symbols = (*self.symbols, *self.unavailable)
        if any(normalize(symbol) != symbol for symbol in symbols) or len(set(symbols)) != len(symbols):
            raise ValueError("Universe must contain unique normalized tickers")
        required_permission = {"fixture": "synthetic_uat_only", "licensed": "operator_verified_redistribution",
                               "personal_csv": "owner_supplied_personal_use"}
        if self.permission != required_permission[self.mode]:
            raise ValueError("Inconsistent source permission")
        if self.mode != "licensed" and self.feed is not None:
            raise ValueError("Only a licensed source can declare licensed feed metadata")
        scan_symbols = self.scan_symbols
        if len(scan_symbols) != len(set(scan_symbols)) or not set(scan_symbols).issubset(symbols):
            raise ValueError("Invalid configured scan universe")
        return self

    @property
    def scope(self) -> str:
        if self.feed:
            approval = sha256(self.feed.approval_ref.encode()).hexdigest()[:24]
            return f"{self.mode}:{approval}:{self.feed.dataset}:{self.source}"
        return f"{self.mode}:{self.source}"

    @property
    def scan_symbols(self) -> tuple[str, ...]:
        if self.feed and self.feed.scan_symbols is not None:
            return self.feed.scan_symbols
        return (*self.symbols, *self.unavailable)


class MarketData(Record):
    snapshot: MarketSnapshot
    revision: str = Field(min_length=1, max_length=100)
    published_at: AwareDatetime | None
    reference: SessionReference | None = None
    audit: FeedAudit | None = None

    @model_validator(mode="after")
    def source_timestamp(self) -> Self:
        verified_at = self.published_at or self.snapshot.as_of
        if verified_at > self.snapshot.as_of:
            raise ValueError("Publication after acquisition")
        tail = self.snapshot.candles[-1]
        published = verified_at.astimezone(JAKARTA)
        if published.date() < tail.date:
            raise ValueError("Publication before latest session")
        if tail.finality == "final" and tail.date > expected_last_candle_date(published):
            raise ValueError("Declared finality predates the session cutoff")
        return self

    def matches(self, universe: Universe, symbol: str) -> bool:
        if self.snapshot.ticker != symbol or self.snapshot.source != universe.source:
            return False
        if universe.mode == "personal_csv":
            return self.published_at is None and self.revision == universe.revision
        feed = universe.feed
        if feed is None:
            return True
        return bool(self.audit and self.audit.universe_revision == universe.revision
                    and self.audit.dataset == feed.dataset and self.audit.calendar_revision == feed.calendar.revision)

    @property
    def snapshot_id(self) -> str:
        return self.snapshot.snapshot_id


class Provider(Protocol):
    @property
    def universe(self) -> Universe: ...
    def history(self, ticker: str, *, session: date | None = None) -> MarketData: ...
    def corporate_actions(self) -> CorporateActions: ...


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def _retry_after(header: str) -> float:
    if header.isdecimal() and len(header) <= 10:
        return max(30, int(header))
    try:
        deadline = parsedate_to_datetime(header)
        if deadline.tzinfo is not None:
            return max(30, (deadline - datetime.now(timezone.utc)).total_seconds())
    except (TypeError, ValueError, OverflowError):
        pass
    return 60


class OperatorProvider:
    """Fetch one validated envelope per ticker via a supplied directory or HTTPS feed."""

    def __init__(self, manifest: Path, directory: Path | None, endpoint: str | None, token: str | None,
                 *, ttl: int = 90, approval: str | None = None,
                 request_guard: Callable[[FeedContract], None] | None = None):
        self.manifest = manifest
        self.directory = directory
        self.endpoint = endpoint
        self.token = token
        self.ttl = ttl
        self.approval = approval
        self.request_guard = request_guard
        self._lock = Lock()
        self._manifest_lock = Lock()
        self._requests = deque()
        self._request_day = None
        self._daily_requests = 0
        self._outage_until = 0
        self._cache = {}
        self._manifest = None
        self._manifest_mtime = None
        self._backoff_until = 0
        self._opener = build_opener(_NoRedirect())
        if bool(directory) == bool(endpoint):
            raise ValueError("Configure exactly one market source")
        if endpoint:
            url = urlsplit(endpoint)
            if url.scheme != "https" or not url.hostname or url.username or url.password or url.query or url.fragment:
                raise ValueError("Market endpoint must be an HTTPS base URL")

    @property
    def retry_after_seconds(self) -> int:
        return max(1, ceil(self._backoff_until - monotonic()))

    @property
    def universe(self) -> Universe:
        return self._manifest_snapshot()[0]

    def _manifest_snapshot(self) -> tuple[Universe, int]:
        with self._manifest_lock:
            try:
                mtime = self.manifest.stat().st_mtime_ns
                if self._manifest is None or mtime != self._manifest_mtime:
                    raw = self._read(self.manifest)
                    if len(raw) > MAX_RESPONSE:
                        raise ValueError("Universe exceeds size limit")
                    data = Universe.model_validate_json(raw)
                    if data.mode != "licensed":
                        raise ValueError("Operator source requires explicit redistribution permission")
                    if self.approval and (data.feed is None or data.feed.approval_ref != self.approval
                                          or data.source == FixtureProvider.universe.source
                                          or set((*data.symbols, *data.unavailable)) & FIXTURE_SYMBOLS):
                        raise ValueError("Licensed dataset approval or isolation failed")
                    self._manifest, self._manifest_mtime = data, mtime
                return self._manifest, self._manifest_mtime
            except (OSError, ValueError) as exc:
                raise ProviderFailure("universe_unavailable") from exc

    @staticmethod
    def _read(path: Path) -> bytes:
        with path.open("rb") as stream:
            return stream.read(MAX_RESPONSE + 1)

    def _reserve_request(self, contract: FeedContract | None) -> None:
        if contract is None:
            return
        now = monotonic()
        local = datetime.now(JAKARTA)
        if self._request_day != local.date():
            self._request_day = local.date()
            self._daily_requests = 0
        if self._daily_requests >= contract.requests_per_day:
            tomorrow = datetime.combine(local.date() + timedelta(days=1), time.min, JAKARTA)
            self._backoff_until = now + (tomorrow - local).total_seconds()
            raise ProviderFailure("provider_rate_limited")
        while self._requests and self._requests[0] <= now - 60:
            self._requests.popleft()
        if len(self._requests) >= contract.requests_per_minute:
            self._backoff_until = self._requests[0] + 60
            raise ProviderFailure("provider_rate_limited")
        self._requests.append(now)
        self._daily_requests += 1
        if self.request_guard is not None:
            self.request_guard(contract)

    def _download(self, resource: str, contract: FeedContract | None) -> bytes:
        headers = {"Accept": "application/json"}
        if self.token:
            headers["Authorization"] = "Bearer " + self.token
        request = Request(f"{self.endpoint.rstrip('/')}/{resource}", headers=headers)
        for attempt in range(2):
            self._reserve_request(contract)
            try:
                with self._opener.open(request, timeout=4) as response:
                    return response.read(MAX_RESPONSE + 1)
            except HTTPError as exc:
                retry = exc.headers.get("Retry-After", "")
                exc.close()
                if exc.code == 404:
                    raise ProviderFailure("missing_snapshot") from exc
                if exc.code == 429 or (exc.code == 503 and retry):
                    self._backoff_until = monotonic() + _retry_after(retry)
                    raise ProviderFailure("provider_rate_limited") from exc
                if attempt or exc.code not in (502, 503, 504):
                    self._outage_until = monotonic() + 30
                    raise ProviderFailure("provider_unavailable") from exc
            except (URLError, TimeoutError, OSError) as exc:
                if attempt:
                    self._outage_until = monotonic() + 30
                    raise ProviderFailure("provider_unavailable") from exc
            sleep(.25)
        raise AssertionError("Unreachable provider retry state")

    def _load(self, resource, universe, revision, parse):
        key = (revision, resource)
        cached = self._cache.get(key)
        if cached and monotonic() < cached[0]:
            return cached[1]
        if monotonic() < self._backoff_until:
            raise ProviderFailure("provider_rate_limited")
        if monotonic() < self._outage_until:
            # Still check the hard request limit before reporting an outage.
            if universe.feed and self._request_day == datetime.now(JAKARTA).date() and (
                self._daily_requests >= universe.feed.requests_per_day
            ):
                self._reserve_request(universe.feed)
            raise ProviderFailure("provider_unavailable")
        try:
            raw = self._read(self.directory / resource) if self.directory else self._download(resource, universe.feed)
            if len(raw) > MAX_RESPONSE:
                raise ProviderFailure("invalid_snapshot")
            data = parse(raw)
        except FileNotFoundError as exc:
            raise ProviderFailure("missing_snapshot") from exc
        except ValueError as exc:
            raise ProviderFailure("invalid_snapshot") from exc
        except OSError as exc:
            raise ProviderFailure("provider_unavailable") from exc
        if len(self._cache) >= 32 and key not in self._cache:
            self._cache.pop(next(iter(self._cache)))
        self._cache[key] = (monotonic() + self.ttl, data)
        return data

    @staticmethod
    def _verify(data: MarketData, universe: Universe, symbol: str, session: date | None, at: datetime) -> MarketData:
        if not data.matches(universe, symbol):
            raise ProviderFailure("invalid_snapshot")
        if universe.feed is None:
            return data
        audit = data.audit
        contract = universe.feed
        calendar = contract.calendar
        tail = data.snapshot.candles[-1]
        local_publication = data.published_at.astimezone(JAKARTA)
        if (data.snapshot.adjustment == "unknown"
                or (data.snapshot.adjustment != "raw" and not audit.adjustment_method)
                or any(not calendar.is_session(bar.date) for bar in data.snapshot.candles)
                or (tail.finality == "final" and tail.date == local_publication.date()
                    and local_publication.time() < calendar.final_not_before)
                or data.snapshot.as_of > at):
            raise ProviderFailure("invalid_snapshot")
        if session is not None and (tail.date != session or tail.finality != "final"):
            raise ProviderFailure("session_incomplete")
        return data

    @staticmethod
    def _suspended(payload: dict, universe: Universe, symbol: str, session: date | None, at: datetime) -> None:
        if universe.feed:
            notice = Suspension.model_validate(payload)
            calendar = universe.feed.calendar
            now = at.astimezone(JAKARTA)
            eligible = (session,) if session is not None else (calendar.expected(now), now.date())
            if (notice.ticker != symbol or notice.session not in eligible or not calendar.is_session(notice.session)
                    or notice.dataset != universe.feed.dataset or notice.universe_revision != universe.revision
                    or notice.calendar_revision != calendar.revision or notice.published_at > now
                    or notice.published_at.astimezone(JAKARTA).date() < notice.session):
                raise ProviderFailure("invalid_snapshot")
        elif payload != {"status": "suspended"}:
            raise ProviderFailure("invalid_snapshot")
        raise ProviderFailure("suspended")

    def history(self, ticker: str, *, session: date | None = None,
                clock: Callable[[], datetime] | None = None) -> MarketData:
        symbol = normalize(ticker)
        with self._lock:
            universe, version = self._manifest_snapshot()
            if symbol in universe.unavailable:
                raise ProviderFailure("coverage_unavailable")
            if symbol not in universe.symbols:
                raise ProviderFailure("unsupported")
            if session is not None and (not universe.feed or not universe.feed.calendar.is_session(session)):
                raise ProviderFailure("session_incomplete")

            def parse(raw):
                at = clock() if clock is not None else datetime.now(timezone.utc)
                payload = json.loads(raw)
                if isinstance(payload, dict) and payload.get("status") == "suspended":
                    self._suspended(payload, universe, symbol, session, at)
                data = MarketData.model_validate(payload)
                if data.published_at is None:
                    raise ValueError("Licensed data requires publication time")
                return self._verify(data, universe, symbol, session, at)

            resource = f"sessions/{session}/{symbol}.json" if session else f"{symbol}.json"
            return self._load(resource, universe, version, parse)

    def corporate_actions(self) -> CorporateActions:
        with self._lock:
            universe, version = self._manifest_snapshot()
            if universe.feed is None or not universe.feed.corporate_actions:
                raise ProviderFailure("corporate_actions_unavailable")

            def parse(raw):
                data = CorporateActions.model_validate_json(raw)
                if (data.source != universe.source or data.dataset != universe.feed.dataset
                        or data.universe_revision != universe.revision
                        or data.published_at > datetime.now(timezone.utc)):
                    raise ProviderFailure("invalid_snapshot")
                return data

            try:
                return self._load("corporate-actions.json", universe, version, parse)
            except ProviderFailure as exc:
                if str(exc) in ("provider_rate_limited", "provider_unavailable"):
                    raise
                raise ProviderFailure("corporate_actions_unavailable") from exc


class FixtureProvider:
    """Deterministic fabricated OHLCV and turnover for the founder-authorized UAT."""
    clock = datetime(2026, 11, 26, 17, tzinfo=JAKARTA)
    universe = Universe(mode="fixture", source="Data sintetis DESCHART", revision="uat.1", updated_at=clock,
                        permission="synthetic_uat_only", symbols=("UATA", "UATB", "UATC", "UATD"),
                        unavailable=("UATE",), gaps=("Cakupan uji memakai kode saham rekaan.",))

    def corporate_actions(self) -> CorporateActions:
        raise ProviderFailure("corporate_actions_unavailable")

    @lru_cache(maxsize=4)
    def history(self, ticker: str, *, session: date | None = None) -> MarketData:
        symbol = normalize(ticker)
        if session is not None and session != self.clock.date():
            raise ProviderFailure("session_incomplete")
        if symbol == "UATE":
            raise ProviderFailure("coverage_unavailable")
        if symbol not in self.universe.symbols:
            raise ProviderFailure("unsupported")
        days = [self.clock.date()]
        for _ in range(79):
            days.append(previous_trading_day(days[-1]))
        idx = self.universe.symbols.index(symbol)
        values = [round(125 + 6 * sin(i / 4 + idx) + i / 15) for i in range(80)]
        if idx == 0:
            values = [125] * 79 + [126]
        if idx == 1:
            values = [130] * 74 + [120] * 5 + [124]
        if idx == 2:
            values = [180] * 79 + [179]
        volume = 20_000_000 if idx < 3 else 200_000
        candles = [dict(date=day, open=values[max(i-1, 0)], high=200 + min(i, 69) if idx == 0 else 200 if idx < 3 else c + 8,
                        low=100 if idx < 3 else c - 8, close=c, volume=volume,
                        traded_value_idr=c * volume, finality="final")
                   for i, (day, c) in enumerate(zip(reversed(days), values))]
        snap = MarketSnapshot(ticker=symbol, source=self.universe.source, as_of=self.clock,
                              adjustment="raw", candles=candles)
        return MarketData(snapshot=snap, published_at=self.clock, revision=self.universe.revision)


FIXTURE_SYMBOLS = frozenset((*FixtureProvider.universe.symbols, *FixtureProvider.universe.unavailable))


def configured_provider(operations=None) -> Provider | None:
    mode = os.getenv("DESCHART_B3_PROVIDER", "disabled")
    if mode == "disabled":
        return None
    if mode == "fixture":
        return FixtureProvider()
    if mode == "personal_csv":
        from app.b6.csv_source import PersonalCsvProvider
        path = Path(value) if (value := os.getenv("DESCHART_B6_CSV_BUNDLE")) else None
        if operations:
            from app.b7.market import ImportedCsvProvider
            return ImportedCsvProvider(path, operations)
        if not path:
            raise ValueError("Personal CSV requires a bundle or durable owner upload storage")
        return PersonalCsvProvider(path)
    if mode == "published_eod":
        from app.market_data.eod import PublishedEodProvider

        approval = os.getenv("DESCHART_B5_DATA_APPROVAL", "").strip()
        snapshot = os.getenv("DESCHART_B3_EOD_SNAPSHOT", "").strip()
        if not approval or not snapshot:
            raise ValueError("Published EOD requires an approval reference and snapshot path")
        return PublishedEodProvider(Path(snapshot), approval)
    if mode == "licensed":
        manifest = Path(os.environ["DESCHART_B3_UNIVERSE"])
        directory = os.getenv("DESCHART_B3_DATA_DIR")
        approval = os.getenv("DESCHART_B5_DATA_APPROVAL", "").strip()
        endpoint = os.getenv("DESCHART_B3_FEED_URL")
        token = os.getenv("DESCHART_B3_FEED_TOKEN")
        if not approval:
            raise ValueError("Licensed data requires a configured approval reference")
        if endpoint and not token:
            raise ValueError("Licensed HTTPS data requires a provider credential")
        return OperatorProvider(manifest, Path(directory) if directory else None, endpoint, token, approval=approval)
    raise ValueError("Unknown DESCHART_B3_PROVIDER")
