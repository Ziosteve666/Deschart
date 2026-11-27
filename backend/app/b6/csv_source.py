"""Import owner-supplied IDX daily bars without contacting the data source."""
import csv
import io
from datetime import date, datetime, timezone
from hashlib import sha256
from pathlib import Path
from threading import Lock
from typing import Literal, Self

from pydantic import AwareDatetime, Field, model_validator

from app.b3.market import FIXTURE_SYMBOLS, MAX_RESPONSE, MarketData, ProviderFailure, Universe
from app.engines.b2.common import DailyBar, MarketSnapshot, SessionContext
from app.market_data.models import JAKARTA, Record, normalize

SOURCE_LABELS = {"yahoo_csv": "Yahoo Finance · CSV pemilik", "authorized_csv": "CSV berizin · impor pemilik"}
MAX_SYMBOLS = 24
MAX_BUNDLE = 2_000_000
OHLCV = {"Date", "Open", "High", "Low", "Close", "Volume"}
TURNOVER = "Regular Turnover IDR"


class CsvBundle(Record):
    source: Literal["yahoo_csv", "authorized_csv"]
    currency: Literal["IDR"]
    volume_unit: Literal["shares"]
    timezone: Literal["Asia/Jakarta"]
    adjustment: Literal["raw", "split"]
    acquired_at: AwareDatetime
    final_through: date
    symbols: dict[str, str] = Field(min_length=1, max_length=MAX_SYMBOLS)

    @model_validator(mode="after")
    def verify_metadata(self) -> Self:
        sessions = SessionContext()
        if (self.acquired_at > datetime.now(timezone.utc) or not sessions.covers(self.final_through)
                or not sessions.is_session(self.final_through) or self.final_through > sessions.expected(self.acquired_at.astimezone(JAKARTA))):
            raise ValueError("Final session or acquisition time cannot be verified")
        if self.source == "yahoo_csv" and self.adjustment != "split":
            raise ValueError("Yahoo OHLC must be treated as split-adjusted")
        tickers = [normalize(ticker) for ticker in self.symbols]
        if len(set(tickers)) != len(tickers) or set(tickers) & FIXTURE_SYMBOLS:
            raise ValueError("Duplicate ticker or fixture symbol")
        if any(len(value) > MAX_RESPONSE for value in self.symbols.values()):
            raise ValueError("Ticker CSV too large")
        return self


class PersonalCsvProvider:
    def __init__(self, path: Path | None):
        self.path = path
        self._lock = Lock()
        self._signature = None
        self._bundle = None
        self._universe = None
        self._symbols = {}
        self._history = {}

    def _refresh(self):
        if self.path is None:
            raise ProviderFailure("universe_unavailable")
        try:
            stat = self.path.stat()
            signature = (stat.st_dev, stat.st_ino, stat.st_size, stat.st_mtime_ns, stat.st_ctime_ns)
            if signature == self._signature:
                return
            with self.path.open("rb") as file:
                raw = file.read(MAX_BUNDLE + 1)
            self.load(raw)
            self._signature = signature
        except (ValueError, OSError) as exc:
            raise ProviderFailure("universe_unavailable") from exc

    def load(self, raw):
        if len(raw) > MAX_BUNDLE:
            raise ValueError("Bundle too large")
        bundle = CsvBundle.model_validate_json(raw)
        symbols = {normalize(ticker): value for ticker, value in bundle.symbols.items()}
        universe = Universe(
            mode="personal_csv", permission="owner_supplied_personal_use",
            source=SOURCE_LABELS[bundle.source], revision=sha256(raw).hexdigest(),
            updated_at=bundle.acquired_at, symbols=tuple(sorted(symbols)),
            gaps=(("Nilai transaksi pasar reguler tidak tersedia dari CSV Yahoo.",)
                  if bundle.source == "yahoo_csv" else ()),
        )
        self._symbols, self._universe, self._bundle = symbols, universe, bundle
        self._history.clear()

    def coverage(self):
        with self._lock:
            self._refresh()
            return self.loaded_coverage()

    def loaded_coverage(self):
        last = {}
        for ticker in self._universe.symbols:
            try:
                data = self._history.get(ticker)
                if data is None:
                    self._history[ticker] = data = self._parse(ticker)
                if isinstance(data, str):
                    raise ProviderFailure(data)
                last[ticker] = {"session": data.snapshot.candles[-1].date, "candles": len(data.snapshot.candles)}
            except ProviderFailure as exc:
                last[ticker] = {"session": None, "reason": str(exc)}
        return {"final_through": self._bundle.final_through, "ticker_coverage": last}

    @property
    def universe(self) -> Universe:
        with self._lock:
            self._refresh()
            return self._universe

    def history(self, ticker: str, *, session: date | None = None) -> MarketData:
        symbol = normalize(ticker)
        with self._lock:
            self._refresh()
            if symbol not in self._symbols:
                raise ProviderFailure("unsupported")
            if symbol not in self._history:
                try:
                    self._history[symbol] = self._parse(symbol)
                except ProviderFailure as exc:
                    self._history[symbol] = str(exc)
            data = self._history[symbol]
            if isinstance(data, str):
                raise ProviderFailure(data)
            if session is not None and data.snapshot.candles[-1].date != session:
                raise ProviderFailure("session_incomplete")
            return data

    def _parse(self, symbol: str) -> MarketData:
        bundle = self._bundle
        try:
            reader = csv.DictReader(io.StringIO(self._symbols[symbol].removeprefix("\ufeff")), strict=True)
            columns = reader.fieldnames or []
            if (not OHLCV.issubset(columns) or len(set(columns)) != len(columns)
                    or set(columns) - (OHLCV | {"Adj Close", TURNOVER})
                    or (TURNOVER in columns and bundle.source == "yahoo_csv")):
                raise ValueError("Unexpected CSV columns")
            bars = []
            for row in reader:
                if len(bars) == 512 or None in row or any(value is None for value in row.values()):
                    raise ValueError("Invalid row size or too many candles")
                day = date.fromisoformat(row["Date"])
                if day > bundle.final_through:
                    raise ValueError("Session exceeds attested finality")
                bars.append(DailyBar(
                    date=day, open=row["Open"], high=row["High"], low=row["Low"], close=row["Close"],
                    volume=int(row["Volume"]), finality="final",
                    traded_value_idr=int(row[TURNOVER]) if row.get(TURNOVER) else None,
                ))
            bars.sort(key=lambda bar: bar.date)
            snapshot = MarketSnapshot(
                ticker=symbol, source=self._universe.source, as_of=bundle.acquired_at,
                adjustment=bundle.adjustment, candles=bars,
            )
            sessions = SessionContext()
            if any(not sessions.covers(bar.date) or not sessions.is_session(bar.date) for bar in bars):
                raise ValueError("Non-trading day or uncovered calendar")
            if any(left.date != sessions.previous(right.date) for left, right in zip(bars, bars[1:])):
                raise ProviderFailure("session_gap")
            return MarketData(snapshot=snapshot, published_at=None, revision=self._universe.revision)
        except (ValueError, csv.Error) as exc:
            raise ProviderFailure("invalid_snapshot") from exc

    def corporate_actions(self):
        raise ProviderFailure("corporate_actions_unavailable")
