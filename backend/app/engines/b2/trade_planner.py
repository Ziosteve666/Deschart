"""Conditional long BOW/BOB scenarios for one regular-market session."""
from datetime import date, datetime
from decimal import Decimal, ROUND_CEILING, ROUND_FLOOR
from math import isfinite
from statistics import median
from typing import Literal, Self

from pydantic import AwareDatetime, Field, ValidationError, field_validator, model_validator

from app.market_data.models import Candle, JAKARTA, Record, Snapshot, normalize
from .common import SessionContext, Gate, Policy, Raw, Result, evaluate
from .indicators import adx, atr, pivot, trend

VERSION = "trade-planner.b2.2"
Kind = Literal["BOW", "BOB"]
Setup = Literal["SETUP_VALID", "WAITING", "BLOCKED", "DATA_UNAVAILABLE"]


class Settings(Policy):
    left: int = Field(default=3, ge=1, le=50)
    right: int = Field(default=2, ge=1, le=50)
    level_lookback: int = Field(default=90, ge=5, le=512)
    stop_ticks: int = Field(default=3, ge=1, le=100)
    stop_atr: float = Field(default=.5, gt=0)
    max_stop_fraction: float = Field(default=.08, gt=0, lt=1)
    buy_fee: float = Field(default=.0015, ge=0, lt=1)
    sell_fee: float = Field(default=.0025, ge=0, lt=1)
    block_below_rr: float = Field(default=1, ge=0)
    eligible_rr: float = Field(default=1.5, gt=0)

    @model_validator(mode="after")
    def thresholds(self) -> Self:
        if self.eligible_rr < self.block_below_rr:
            raise ValueError("Eligibility threshold below veto")
        return self


class SessionReference(Record):
    """Operator/exchange reference for the planned regular-board trading session."""
    ticker: str
    session: date
    board: Literal["main", "development", "new_economy", "acceleration", "special_monitoring"]
    exchange_tick: int | None = Field(default=None, gt=0, strict=True)
    previous_price: int = Field(gt=0, strict=True)
    as_of: AwareDatetime

    _symbol = field_validator("ticker")(normalize)


class Level(Record):
    price: float
    pivot_date: date
    confirmed_at: date


class Scenario(Record):
    kind: Kind
    status: Setup
    reasons: tuple[str, ...]
    session: date | None = None
    tick: int | None = None
    reference: SessionReference | None = None
    atr14: float | None = None
    base: Level | None = None
    target_level: Level | None = None
    entry: int | None = None
    stop: int | None = None
    target: int | None = None
    target2: int | None = None
    target2_level: Level | None = None
    gross_rr: float | None = None
    net_rr: float | None = None


class RefinedScenario(Scenario):
    entry_zone: tuple[int, int] | None = None
    breakout_volume_ratio: float | None = None
    market_trend: str | None = None


def tick_size(previous_price: int) -> int:
    for upper, step in [(200, 1), (500, 2), (2000, 5), (5000, 10)]:
        if previous_price < upper:
            return step
    return 25


def on_grid(price: float, tick: int, *, up: bool) -> int:
    units = Decimal(str(price)) / tick
    return tick * int(units.to_integral_value(rounding=ROUND_CEILING if up else ROUND_FLOOR))


def _levels(bars: tuple[Candle, ...], cfg: Settings, low: bool) -> list[Level]:
    values = [b.low if low else b.high for b in bars]
    levels = []
    end = len(bars)
    for i in range(max(cfg.left, end - cfg.level_lookback), end - cfg.right):
        if not pivot(values, i, cfg.left, cfg.right, low):
            continue
        # A resistance may break on the last final bar (BOB trigger).
        later = bars[i+1:] if low else bars[i+1:-1]
        if any((b.close < values[i] if low else b.close > values[i]) for b in later):
            continue
        levels.append(Level(price=values[i], pivot_date=bars[i].date, confirmed_at=bars[i+cfg.right].date))
    return sorted(levels, key=lambda v: (v.price, v.pivot_date))


def _scenario(kind: Kind, bars, supports, resistances, volatility, session, tick, cfg,
              b3=False) -> Scenario:
    scenario_type = RefinedScenario if b3 else Scenario
    meta = dict(kind=kind, session=session, tick=tick, atr14=volatility)
    close = bars[-1].close
    if kind == "BOW":
        candidates = [level for level in supports if level.price <= close]
        base = candidates[-1] if candidates else None
    else:
        # Nearest resistance from the pre-breakout close; do not chase old breaks.
        base = next((r for r in resistances if r.price >= bars[-2].close), None)
    if base is None:
        return scenario_type(**meta, status="WAITING", reasons=("missing_confirmed_base",))
    trigger = on_grid(base.price, tick, up=False) + tick
    if kind == "BOW":
        entry = trigger
        in_zone = close <= entry
    else:
        entry = max(trigger, on_grid(close, tick, up=True))
        in_zone = close >= trigger
    if b3:
        zone_floor = on_grid(base.price, tick, up=True) if kind == "BOW" else trigger
        if kind == "BOW" and in_zone:
            entry = min(entry, on_grid(close, tick, up=True))
        prior_volume = median(bar.volume for bar in bars[-21:-1])
        meta.update(entry_zone=(zone_floor, entry),
                    breakout_volume_ratio=bars[-1].volume / prior_volume
                    if kind == "BOB" and in_zone and prior_volume > 0 else None,
                    market_trend=trend(bars, True, adx(bars, 14)[-1], 20))
    stop = on_grid(base.price - max(cfg.stop_ticks * tick, cfg.stop_atr * volatility), tick, up=False)
    meta.update(base=base, entry=entry, stop=stop)
    if stop <= 0 or stop >= entry or (entry - stop) / entry > cfg.max_stop_fraction:
        return scenario_type(**meta, status="BLOCKED", reasons=("stop_outside_policy",))
    if b3 and close <= stop:
        return scenario_type(**meta, status="BLOCKED", reasons=("stop_already_breached",))
    # Evaluate the first hurdle, including one already overtaken at the latest close.
    target_level = next((r for r in resistances if r.price > base.price), None)
    if target_level is None:
        return scenario_type(**meta, status="WAITING", reasons=("missing_confirmed_target",))
    target = on_grid(target_level.price, tick, up=False)
    meta.update(target_level=target_level, target=target)
    if target <= max(entry, close):
        return scenario_type(**meta, status="BLOCKED", reasons=("target_already_reached",))
    second = next((r for r in resistances if on_grid(r.price, tick, up=False) > target), None)
    if second is not None:
        meta.update(target2=on_grid(second.price, tick, up=False), target2_level=second)
    debit = Decimal(entry) * (1 + Decimal(str(cfg.buy_fee)))
    sell_factor = 1 - Decimal(str(cfg.sell_fee))
    rr = (Decimal(target) * sell_factor - debit) / (debit - Decimal(stop) * sell_factor)
    meta.update(gross_rr=(target-entry)/(entry-stop), net_rr=float(rr))
    if rr < Decimal(str(cfg.block_below_rr)):
        return scenario_type(**meta, status="BLOCKED", reasons=("net_reward_below_veto",))
    if rr < Decimal(str(cfg.eligible_rr)):
        return scenario_type(**meta, status="WAITING", reasons=("insufficient_net_reward",))
    if not in_zone:
        reason = "await_pullback" if kind == "BOW" else "await_breakout"
        return scenario_type(**meta, status="WAITING", reasons=(reason,))
    return scenario_type(**meta, status="SETUP_VALID", reasons=("conditional_entry",))


def _scenarios(snapshot: Snapshot, now: datetime, cfg: Settings, reference: SessionReference | dict | None,
               b3: bool, sessions: SessionContext) -> list[Scenario]:
    if snapshot.adjustment != "raw":
        raise Gate("DATA_UNAVAILABLE", "raw_execution_prices_required")
    bars = snapshot.candles if snapshot.candles[-1].finality == "final" else snapshot.candles[:-1]
    session = sessions.next(bars[-1].date)
    if session is None:
        raise Gate("DATA_UNAVAILABLE", "session_rule_coverage")
    if reference is not None:
        try:
            reference = SessionReference.model_validate(
                reference.model_dump() if isinstance(reference, SessionReference) else reference)
        except ValidationError as exc:
            raise Gate("INVALID_INPUT", "invalid_session_reference") from exc
        if reference.ticker != snapshot.ticker or reference.session != session:
            raise Gate("INVALID_INPUT", "session_reference_mismatch")
        reference_day = reference.as_of.astimezone(JAKARTA).date()
        if reference.as_of > now or reference_day < bars[-1].date or (sessions.target and reference_day > session):
            raise Gate("INVALID_INPUT", "reference_time_mismatch")
        if reference.previous_price != bars[-1].close:
            raise Gate("DATA_UNAVAILABLE", "reference_price_requires_reconciliation")
    if not bars[-1].close.is_integer():
        raise Gate("INVALID_INPUT", "non_integer_raw_close")
    standard = reference is None or reference.board in ("main", "development", "new_economy")
    verified_edition = date(2026, 10, 20) <= session <= date(2026, 12, 31)
    if standard and verified_edition:
        tick = tick_size(int(bars[-1].close))
        if reference and reference.exchange_tick not in (None, tick):
            raise Gate("INVALID_INPUT", "inconsistent_exchange_tick")
    elif reference is not None and reference.exchange_tick is not None:
        tick = reference.exchange_tick
    else:
        raise Gate("DATA_UNAVAILABLE", "missing_exchange_tick")
    volatility = atr(bars)[-1]
    if volatility is None or not isfinite(volatility) or volatility <= 0:
        raise Gate("DATA_UNAVAILABLE", "invalid_atr")
    supports = _levels(bars, cfg, True)
    resistances = _levels(bars, cfg, False)
    scenarios = []
    for kind in ("BOW", "BOB"):
        scenario = _scenario(kind, bars, supports, resistances, volatility, session, tick, cfg, b3)
        if snapshot.candles[-1].finality == "provisional" and scenario.status == "SETUP_VALID":
            scenario = scenario.model_copy(update={"status": "WAITING", "reasons": ("session_in_progress",)})
        if reference is None and scenario.status == "SETUP_VALID":
            scenario = scenario.model_copy(update={"status": "WAITING", "reasons": ("verify_session_reference",)})
        scenarios.append(scenario.model_copy(update={"reference": reference}))
    return scenarios


def analyze(snapshot: Raw, now: datetime, reference: SessionReference | dict | None = None,
            config: Settings = Settings(), *, b3=False, sessions: SessionContext = SessionContext()) -> Result[Scenario]:
    version, scenario_type = ("trade-planner.b3.1", RefinedScenario) if b3 else (VERSION, Scenario)
    result = evaluate(snapshot, now, config, version, scenario_type,
                      lambda s: _scenarios(s, now, config, reference, b3, sessions), sessions=sessions)
    if result.items:
        return result
    status = "BLOCKED" if result.status == "BLOCKED" else "DATA_UNAVAILABLE"
    return result.model_copy(update={"items": tuple(Scenario(kind=k, status=status, reasons=result.reasons)
                                                    for k in ("BOW", "BOB"))})
