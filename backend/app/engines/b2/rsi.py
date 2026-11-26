"""Independent regular/hidden divergence events with point-in-time confirmation."""
import os
from datetime import date, datetime
from typing import Annotated, Literal, Self

from pydantic import Field, ValidationError, model_validator

from app.market_data.models import Record, Snapshot
from .common import SessionContext, Gate, Policy, Raw, Result, Trend, evaluate, turnover
from .indicators import adx, pivot, smooth, trend, wilder_rsi

VERSION = "rsi-divergence.b2.2"
Kind = Literal["REGULAR_BULLISH", "HIDDEN_BULLISH", "REGULAR_BEARISH", "HIDDEN_BEARISH"]


Period = Annotated[int, Field(strict=True, ge=2, le=256)]


class OwnerConfig(Record):
    """Allowlisted server-side input for a future authenticated owner editor."""
    schema_version: Literal["rsi-owner.v1"]
    period: Period


class Settings(Policy):
    owner_config_version: Literal["rsi-owner.v1"] = "rsi-owner.v1"
    period: Period = 10
    ema_period: int = Field(default=10, ge=2, le=256)
    left: Literal[2] = 2
    right: Literal[2] = 2
    min_gap: int = Field(default=5, ge=1)
    max_gap: int = Field(default=25, le=512)
    min_price_fraction: float = Field(default=.03, gt=0, lt=1)
    min_rsi_delta: float = Field(default=4, gt=0, lt=100)
    price_line_tolerance: float = Field(default=.002, ge=0, lt=1)
    rsi_line_tolerance: float = Field(default=1, ge=0, lt=100)
    trigger_window: int = Field(default=5, ge=1, le=512)
    active_sessions: int = Field(default=5, ge=0, le=512)

    @model_validator(mode="after")
    def windows(self) -> Self:
        if self.min_gap > self.max_gap or self.right > self.trigger_window:
            raise ValueError("Inconsistent divergence windows")
        return self


class Signal(Record):
    kind: Kind
    rsi_period: int
    state: Literal["DEVELOPING", "CONFIRMED", "EXPIRED", "INVALIDATED"]
    first_pivot: date
    second_pivot: date
    first_price: float
    second_price: float
    first_rsi: float
    second_rsi: float
    pivot_confirmed_at: date | None
    detected_at: date | None
    state_date: date
    trend: Trend


def _clear_line(values, i, j, sign, tolerance, relative):
    for pos in range(i + 1, j):
        line = values[i] + (values[j] - values[i]) * (pos - i) / (j - i)
        slack = line * tolerance if relative else tolerance
        if sign * (values[pos] - line) < -slack:
            return False
    return True


def _lifecycle(bars, j, final, oscillator, ema, bull, cfg):
    sign = 1 if bull else -1
    level = bars[j].low if bull else bars[j].high
    boundary = j + cfg.right
    confirmed = None
    on_side = False
    for pos in range(j, final + 1):
        if pos > j and sign * (bars[pos].close - level) < 0:
            return "INVALIDATED", confirmed, pos
        if confirmed is not None:
            if pos - confirmed > cfg.active_sessions:
                return "EXPIRED", confirmed, pos
            continue
        if pos - j > cfg.trigger_window:
            return "EXPIRED", None, pos
        if ema[pos-1] is None or ema[pos] is None:
            continue
        above = sign * (oscillator[pos] - ema[pos]) > 0
        crossed = above and sign * (oscillator[pos-1] - ema[pos-1]) <= 0
        on_side = above and (on_side or crossed)
        if (pos >= boundary and on_side and bars[pos].volume > 0
                and turnover(bars[:pos+1], cfg.liquidity_window) >= cfg.min_median_turnover):
            confirmed = pos
    if confirmed is not None:
        return "CONFIRMED", confirmed, confirmed
    return "DEVELOPING", None, j


def _signals(snapshot: Snapshot, cfg: Settings) -> list[Signal]:
    bars = snapshot.candles
    closes = [b.close for b in bars]
    oscillator = wilder_rsi(closes, cfg.period)
    ema = smooth(oscillator, cfg.ema_period, 2 / (cfg.ema_period + 1))
    final = len(bars) - 1 - (bars[-1].finality == "provisional")
    if final < max(cfg.period + cfg.ema_period, cfg.period + cfg.min_gap + cfg.right):
        raise Gate("DATA_UNAVAILABLE", "insufficient_indicator_history")
    strength = adx(bars, 14)
    events = []
    for bull in (True, False):
        prices = [b.low if bull else b.high for b in bars]
        sign = 1 if bull else -1
        prior = []
        for j in range(max(cfg.left, cfg.period), len(bars)):
            if not pivot(prices, j, cfg.left, cfg.right, bull):
                continue
            found = set()
            ready = max(cfg.min_final_bars, cfg.liquidity_window, cfg.period + cfg.ema_period + 1,
                        cfg.period + cfg.min_gap + cfg.right + 1)
            for i in reversed(prior):
                if j + 1 < ready:
                    break
                if j - i > cfg.max_gap:
                    break
                if j - i < max(cfg.min_gap, cfg.right):
                    continue
                price_move = sign * (prices[j] / prices[i] - 1)
                rsi_move = sign * (oscillator[j] - oscillator[i])
                if price_move <= -cfg.min_price_fraction and rsi_move >= cfg.min_rsi_delta:
                    kind = "REGULAR_BULLISH" if bull else "REGULAR_BEARISH"
                elif price_move >= cfg.min_price_fraction and rsi_move <= -cfg.min_rsi_delta:
                    kind = "HIDDEN_BULLISH" if bull else "HIDDEN_BEARISH"
                else:
                    continue
                if kind in found:
                    continue
                if not (_clear_line(prices, i, j, sign, cfg.price_line_tolerance, True)
                        and _clear_line(oscillator, i, j, sign, cfg.rsi_line_tolerance, False)):
                    continue
                state, detected, state_at = _lifecycle(bars, j, final, oscillator, ema, bull, cfg)
                boundary = j + cfg.right
                events.append(Signal(
                    kind=kind, rsi_period=cfg.period, state=state, first_pivot=bars[i].date, second_pivot=bars[j].date,
                    first_price=prices[i], second_price=prices[j], first_rsi=oscillator[i],
                    second_rsi=oscillator[j], pivot_confirmed_at=bars[boundary].date if boundary <= final else None,
                    detected_at=bars[detected].date if detected is not None else None,
                    state_date=bars[state_at].date, trend=trend(bars[:j+1], bull, strength[j], 20),
                ))
                found.add(kind)
            if j + cfg.right <= final:
                prior.append(j)
    return sorted(events, key=lambda event: (event.second_pivot, event.kind))


def analyze(snapshot: Raw, now: datetime, config: Settings | None = None, *,
            sessions: SessionContext = SessionContext()) -> Result[Signal]:
    if config is None:
        raw = os.getenv("DESCHART_RSI_CONFIG")
        try:
            config = Settings() if raw is None else Settings(period=OwnerConfig.model_validate_json(raw).period)
        except ValidationError:
            return Result[Signal](engine_version=VERSION, config_id=None, status="INVALID_INPUT",
                                  reasons=("invalid_rsi_config",))
    return evaluate(snapshot, now, config, VERSION, Signal, lambda s: _signals(s, config), sessions=sessions)
