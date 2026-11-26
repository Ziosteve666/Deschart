"""Bounded ingestion of operator-approved IDX datasets. Fixture data is isolated."""
import json
import os
from datetime import datetime, time, timezone
from email.utils import parsedate_to_datetime
from functools import lru_cache
from math import ceil, sin
from pathlib import Path
from threading import Lock
from time import monotonic, sleep
from typing import Literal, Protocol, Self
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

from pydantic import AwareDatetime, Field, ValidationError, model_validator

from app.engines.b2.common import MarketSnapshot
from app.engines.b2.trade_planner import SessionReference
from app.engines.calendar import expected_last_candle_date, previous_trading_day
from app.market_data.models import JAKARTA, Record, normalize

MAX_RESPONSE = 512_000


class ProviderFailure(Exception):
    """A machine-readable reason that is translated at the API boundary."""


class Universe(Record):
    mode: Literal["fixture", "licensed"]
    source: str = Field(min_length=1, max_length=100)
    revision: str = Field(min_length=1, max_length=100)
    updated_at: AwareDatetime
    permission: Literal["synthetic_uat_only", "operator_verified_redistribution"]
    symbols: tuple[str, ...] = Field(min_length=1, max_length=2000)
    unavailable: tuple[str, ...] = Field(default=(), max_length=2000)
    gaps: tuple[str, ...] = Field(default=(), max_length=50)

    @model_validator(mode="after")
    def valid_universe(self) -> Self:
        symbols = (*self.symbols, *self.unavailable)
        if any(normalize(symbol) != symbol for symbol in symbols) or len(set(symbols)) != len(symbols):
            raise ValueError("Universe must contain unique normalized tickers")
        if (self.mode == "fixture") != (self.permission == "synthetic_uat_only"):
            raise ValueError("Inconsistent source permission")
        return self


class MarketData(Record):
    snapshot: MarketSnapshot
    revision: str = Field(min_length=1, max_length=100)
    published_at: AwareDatetime
    reference: SessionReference | None = None

    @model_validator(mode="after")
    def source_timestamp(self) -> Self:
        if self.published_at > self.snapshot.as_of:
            raise ValueError("Publication after acquisition")
        tail = self.snapshot.candles[-1]
        published = self.published_at.astimezone(JAKARTA)
        if published.date() < tail.date:
            raise ValueError("Publication before latest session")
        if tail.finality == "final" and tail.date > expected_last_candle_date(published):
            raise ValueError("Declared finality predates the session cutoff")
        return self

    @property
    def snapshot_id(self) -> str:
        return self.snapshot.snapshot_id


class Provider(Protocol):
    @property
    def universe(self) -> Universe: ...
    def history(self, ticker: str) -> MarketData: ...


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
                 *, ttl: int = 90):
        self.manifest = manifest
        self.directory = directory
        self.endpoint = endpoint
        self.token = token
        self.ttl = ttl
        self._lock = Lock()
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
        try:
            mtime = self.manifest.stat().st_mtime_ns
            if self._manifest is None or mtime != self._manifest_mtime:
                raw = self._read(self.manifest)
                if len(raw) > MAX_RESPONSE:
                    raise ValueError("Universe exceeds size limit")
                data = Universe.model_validate_json(raw)
                if data.mode != "licensed":
                    raise ValueError("Operator source requires explicit redistribution permission")
                self._manifest, self._manifest_mtime = data, mtime
            return self._manifest
        except (OSError, ValueError) as exc:
            raise ProviderFailure("universe_unavailable") from exc

    @staticmethod
    def _read(path: Path) -> bytes:
        with path.open("rb") as stream:
            return stream.read(MAX_RESPONSE + 1)

    def _download(self, symbol: str) -> bytes:
        headers = {"Accept": "application/json"}
        if self.token:
            headers["Authorization"] = "Bearer " + self.token
        request = Request(f"{self.endpoint.rstrip('/')}/{symbol}.json", headers=headers)
        for attempt in range(2):
            try:
                with self._opener.open(request, timeout=4) as response:
                    return response.read(MAX_RESPONSE + 1)
            except HTTPError as exc:
                if exc.code == 404:
                    raise ProviderFailure("missing_snapshot") from exc
                retry = exc.headers.get("Retry-After", "")
                if exc.code == 429 or (exc.code == 503 and retry):
                    self._backoff_until = monotonic() + _retry_after(retry)
                    raise ProviderFailure("provider_rate_limited") from exc
                if attempt or exc.code not in (502, 503, 504):
                    raise ProviderFailure("provider_unavailable") from exc
            except (URLError, TimeoutError, OSError) as exc:
                if attempt:
                    raise ProviderFailure("provider_unavailable") from exc
            sleep(.25)
        raise AssertionError("Unreachable provider retry state")

    def history(self, ticker: str) -> MarketData:
        symbol = normalize(ticker)
        with self._lock:
            universe = self.universe
            if symbol in universe.unavailable:
                raise ProviderFailure("coverage_unavailable")
            if symbol not in universe.symbols:
                raise ProviderFailure("unsupported")
            key = (self._manifest_mtime, symbol)
            cached = self._cache.get(key)
            if cached and monotonic() < cached[0]:
                return cached[1]
            if monotonic() < self._backoff_until:
                raise ProviderFailure("provider_rate_limited")
            try:
                raw = self._read(self.directory / f"{symbol}.json") if self.directory else self._download(symbol)
                if len(raw) > MAX_RESPONSE:
                    raise ProviderFailure("invalid_snapshot")
                if json.loads(raw) == {"status": "suspended"}:
                    raise ProviderFailure("suspended")
                data = MarketData.model_validate_json(raw)
            except FileNotFoundError as exc:
                raise ProviderFailure("missing_snapshot") from exc
            except (ValidationError, ValueError) as exc:
                raise ProviderFailure("invalid_snapshot") from exc
            except OSError as exc:
                raise ProviderFailure("provider_unavailable") from exc
            if data.snapshot.ticker != symbol or data.snapshot.source != universe.source:
                raise ProviderFailure("invalid_snapshot")
            if len(self._cache) >= 32:
                self._cache.pop(next(iter(self._cache)))
            self._cache[key] = (monotonic() + self.ttl, data)
            return data


class FixtureProvider:
    """Deterministic fabricated OHLCV and turnover for the founder-authorized UAT."""
    clock = datetime(2026, 11, 26, 17, tzinfo=JAKARTA)
    universe = Universe(mode="fixture", source="Data sintetis DESCHART", revision="uat.1", updated_at=clock,
                        permission="synthetic_uat_only", symbols=("UATA", "UATB", "UATC", "UATD"),
                        unavailable=("UATE",), gaps=("Cakupan uji memakai kode saham rekaan.",))

    @lru_cache(maxsize=4)
    def history(self, ticker: str) -> MarketData:
        symbol = normalize(ticker)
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


def configured_provider() -> Provider | None:
    mode = os.getenv("DESCHART_B3_PROVIDER", "disabled")
    if mode == "disabled":
        return None
    if mode == "fixture":
        return FixtureProvider()
    if mode == "licensed":
        manifest = Path(os.environ["DESCHART_B3_UNIVERSE"])
        directory = os.getenv("DESCHART_B3_DATA_DIR")
        return OperatorProvider(manifest, Path(directory) if directory else None,
                                os.getenv("DESCHART_B3_FEED_URL"), os.getenv("DESCHART_B3_FEED_TOKEN"))
    raise ValueError("Unknown DESCHART_B3_PROVIDER")
