"""One acquisition-time and market-quality boundary for all corrected engines."""
import hashlib
import logging
from collections.abc import Callable
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from statistics import median
from typing import Generic, Literal, TypeVar

from pydantic import AwareDatetime, Field, ValidationError

from app.b5.feed import FeedCalendar
from app.engines.calendar import calendar_is_covered, expected_last_candle_date, is_trading_day, previous_trading_day
from app.market_data.models import Candle, JAKARTA, Record, Snapshot

Item = TypeVar("Item", bound=Record)
Status = Literal["OK", "NO_SIGNAL", "DATA_UNAVAILABLE", "INVALID_INPUT", "BLOCKED", "CALCULATION_ERROR"]
Raw = Snapshot | dict | None
Trend = Literal["TREND_FOLLOWING", "NEUTRAL", "COUNTERTREND", "UNKNOWN"]


@dataclass(frozen=True)
class SessionContext:
    calendar: FeedCalendar | None = None
    target: date | None = None

    def covers(self, day: date) -> bool:
        return self.calendar.covers(day) if self.calendar else calendar_is_covered(day)

    def is_session(self, day: date) -> bool:
        return self.calendar.is_session(day) if self.calendar else is_trading_day(day)

    def previous(self, day: date) -> date | None:
        return self.calendar.previous(day) if self.calendar else previous_trading_day(day)

    def expected(self, at: datetime) -> date | None:
        return self.calendar.expected(at) if self.calendar else expected_last_candle_date(at)

    def next(self, day: date) -> date | None:
        if self.calendar:
            return self.calendar.next(day)
        day += timedelta(days=1)
        while self.covers(day) and not self.is_session(day):
            day += timedelta(days=1)
        return day if self.covers(day) else None


class DailyBar(Candle):
    # Actual regular-session transaction value in rupiah from the same provider.
    traded_value_idr: int | None = Field(default=None, ge=0, strict=True)


class MarketSnapshot(Snapshot):
    candles: tuple[DailyBar, ...] = Field(min_length=1, max_length=512)


class Policy(Record):
    min_final_bars: int = Field(default=55, ge=2, le=512)
    liquidity_window: int = Field(default=20, ge=1, le=512)
    min_median_turnover: float = Field(default=1e9, gt=0)
    max_age_days: int = Field(default=7, ge=1)


class Result(Record, Generic[Item]):
    schema_version: Literal["b2.v1"] = "b2.v1"
    engine_version: str
    config_id: str | None
    status: Status
    reasons: tuple[str, ...] = ()
    ticker: str | None = None
    snapshot_id: str | None = None
    acquired_at: AwareDatetime | None = None
    evaluated_at: AwareDatetime | None = None
    evaluation_session: date | None = None
    items: tuple[Item, ...] = ()


class Gate(Exception):
    def __init__(self, status: Status, reason: str):
        self.status = status
        self.reason = reason
        super().__init__(reason)


def turnover(bars: tuple[DailyBar, ...], window: int) -> float:
    if len(bars) < window:
        raise Gate("DATA_UNAVAILABLE", "insufficient_liquidity_history")
    values = [b.traded_value_idr for b in bars[-window:]]
    if None in values:
        raise Gate("DATA_UNAVAILABLE", "missing_traded_value")
    return median(values)


def validate_ohlcv(snapshot: MarketSnapshot, now: datetime, max_age_days: int,
                   sessions: SessionContext = SessionContext()) -> tuple[DailyBar, ...]:
    """Check price history and finality before applying signal or liquidity rules."""
    if now.utcoffset() is None:
        raise Gate("INVALID_INPUT", "timezone_required")
    bars = snapshot.candles
    local = now.astimezone(JAKARTA)
    dates = [b.date for b in bars]
    if snapshot.as_of > now:
        raise Gate("INVALID_INPUT", "acquired_after_evaluation")
    if snapshot.adjustment == "unknown":
        raise Gate("DATA_UNAVAILABLE", "unknown_adjustment")
    if not all(sessions.covers(d) for d in [local.date(), *dates]):
        raise Gate("DATA_UNAVAILABLE", "calendar_unavailable")
    if any(not sessions.is_session(d) for d in dates):
        raise Gate("INVALID_INPUT", "non_session_bar")
    if any(a != sessions.previous(b) for a, b in zip(dates, dates[1:])):
        raise Gate("DATA_UNAVAILABLE", "session_gap")
    if snapshot.adjustment == "raw" and any(
        b.traded_value_idr is not None and not b.low * b.volume <= b.traded_value_idr <= b.high * b.volume
        for b in bars
    ):
        raise Gate("INVALID_INPUT", "inconsistent_traded_value")
    if any(b.finality != "final" for b in bars[:-1]) or bars[-1].finality == "unknown":
        raise Gate("DATA_UNAVAILABLE", "unverified_finality")
    acquired = snapshot.as_of.astimezone(JAKARTA)
    available = sessions.expected(acquired)
    expected = sessions.expected(local)
    if available is None or expected is None:
        raise Gate("DATA_UNAVAILABLE", "calendar_unavailable")
    if bars[-1].finality == "final" and dates[-1] > available:
        raise Gate("DATA_UNAVAILABLE", "premature_finality")
    finals = bars if bars[-1].finality == "final" else bars[:-1]
    if not finals:
        raise Gate("DATA_UNAVAILABLE", "insufficient_history")
    if sessions.target is not None:
        target = sessions.target
        if dates[-1] > target:
            raise Gate("INVALID_INPUT", "session_mismatch")
        if not sessions.is_session(target) or target > expected or finals[-1].date != target:
            raise Gate("DATA_UNAVAILABLE", "session_incomplete")
    elif now - snapshot.as_of > timedelta(days=max_age_days) or finals[-1].date < expected:
        raise Gate("DATA_UNAVAILABLE", "stale")
    if bars[-1].finality == "provisional" and dates[-1] != local.date():
        raise Gate("DATA_UNAVAILABLE", "stale_provisional")
    return finals


def check(snapshot: Snapshot, now: datetime, policy: Policy, sessions: SessionContext = SessionContext()) -> None:
    finals = validate_ohlcv(snapshot, now, policy.max_age_days, sessions)
    if len(finals) < policy.min_final_bars:
        raise Gate("DATA_UNAVAILABLE", "insufficient_history")
    if turnover(finals, policy.liquidity_window) < policy.min_median_turnover:
        raise Gate("BLOCKED", "insufficient_liquidity")
    if finals[-1].volume == 0:
        raise Gate("BLOCKED", "no_final_session_volume")


def evaluate(raw: Raw, now: datetime, policy: Policy, version: str, item_type: type[Item],
             calculate: Callable[[Snapshot], list[Item]], *, sessions: SessionContext = SessionContext()) -> Result[Item]:
    meta = dict(engine_version=version, config_id=hashlib.sha256(policy.model_dump_json().encode()).hexdigest())
    result_type = Result[item_type]
    if not isinstance(now, datetime) or now.utcoffset() is None:
        return result_type(**meta, status="INVALID_INPUT", reasons=("timezone_required",))
    meta["evaluated_at"] = now
    if raw is None:
        return result_type(**meta, status="DATA_UNAVAILABLE", reasons=("missing_snapshot",))
    try:
        snapshot = MarketSnapshot.model_validate(raw.model_dump() if isinstance(raw, Snapshot) else raw)
    except ValidationError as exc:
        missing = any(e["type"] == "missing" or (e["loc"] == ("candles",) and e["type"] == "too_short")
                      for e in exc.errors(include_input=False))
        return result_type(**meta, status="DATA_UNAVAILABLE" if missing else "INVALID_INPUT",
                           reasons=("missing_data" if missing else "invalid_snapshot",))
    meta.update(ticker=snapshot.ticker, snapshot_id=snapshot.snapshot_id, acquired_at=snapshot.as_of,
                evaluation_session=snapshot.candles[-1].date)
    try:
        check(snapshot, now, policy, sessions)
        items = calculate(snapshot)
        return result_type(**meta, status="OK" if items else "NO_SIGNAL", items=tuple(items))
    except Gate as exc:
        return result_type(**meta, status=exc.status, reasons=(exc.reason,))
    except Exception:
        logging.getLogger(__name__).exception("B2 calculation failed: %s %s", version, snapshot.snapshot_id)
        return result_type(**meta, status="CALCULATION_ERROR", reasons=("calculation_failed",))
