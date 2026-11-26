"""Dated Stochastic crosses on B1 snapshots."""
from datetime import date, datetime
from typing import Literal, Self

from pydantic import Field, model_validator

from app.market_data.models import Record, Snapshot
from .common import SessionContext, Gate, Policy, Raw, Result, Trend, evaluate, turnover
from .indicators import adx, sma, trend

VERSION = "stochastic.b2.2"


class Settings(Policy):
    lookback: int = Field(default=10, ge=2, le=512)
    smooth_k: int = Field(default=5, ge=1, le=512)
    smooth_d: int = Field(default=5, ge=2, le=512)
    golden_below: float = Field(default=35, gt=0, le=100)
    death_above: float = Field(default=70, ge=0, lt=100)
    adx_period: int = Field(default=14, ge=2, le=256)
    min_adx: float = Field(default=20, ge=0, le=100)

    @model_validator(mode="after")
    def zones(self) -> Self:
        if self.golden_below > self.death_above:
            raise ValueError("Cross zones overlap")
        return self


class Signal(Record):
    kind: Literal["GOLDEN_CROSS", "DEATH_CROSS"]
    state: Literal["CONFIRMED_EOD", "DEVELOPING"]
    cross_date: date
    age_sessions: int
    k: float
    d: float
    trend: Trend
    adx: float | None
    median_prior_turnover: float
    reasons: tuple[str, ...]


class EarlyWatch(Record):
    kind: Literal["EARLY_WATCH"] = "EARLY_WATCH"
    state: Literal["WATCH"] = "WATCH"
    cross_date: None = None
    session: date
    k: float
    d: float
    trend: Trend


def series(bars, cfg: Settings):
    """The same slow K/D for the chart and screener."""
    raw_k = []
    for i, bar in enumerate(bars):
        window = bars[max(0, i + 1 - cfg.lookback):i + 1]
        low, high = min(b.low for b in window), max(b.high for b in window)
        raw_k.append(100 * (bar.close - low) / (high - low)
                     if len(window) == cfg.lookback and high > low else None)
    k = sma(raw_k, cfg.smooth_k)
    return k, sma(k, cfg.smooth_d)


def _signals(snapshot: Snapshot, cfg: Settings, early_watch: bool = False) -> list[Signal | EarlyWatch]:
    bars = snapshot.candles
    final = len(bars) - 1 - (bars[-1].finality == "provisional")
    required = max(cfg.min_final_bars, cfg.liquidity_window + 1, cfg.lookback + cfg.smooth_k + cfg.smooth_d - 1)
    if final + 1 < max(cfg.lookback + cfg.smooth_k + cfg.smooth_d - 1, cfg.liquidity_window + 1):
        raise Gate("DATA_UNAVAILABLE", "insufficient_indicator_history")
    k, d = series(bars, cfg)
    strength = adx(bars, cfg.adx_period)
    if None in (d[final-1], d[final]):
        raise Gate("DATA_UNAVAILABLE", "undefined_stochastic")
    signals = []
    rejected_liquidity = False
    # Age is measured in observed trading sessions, including a provisional tail.
    latest = len(bars) - 1
    for i in range(latest - 1, latest + 1):
        if i + 1 < required or None in (k[i], d[i], k[i-1], d[i-1]):
            continue
        change = bars[i].close - bars[i-1].close
        bull = k[i-1] <= d[i-1] and k[i] > d[i] and k[i] < cfg.golden_below and change > 0
        bear = k[i-1] >= d[i-1] and k[i] < d[i] and k[i] > cfg.death_above and change < 0
        if not (bull or bear):
            continue
        if i < final:
            if bull and (k[final] <= d[final] or bars[final].close < bars[i].low):
                continue
            if bear and (k[final] >= d[final] or bars[final].close > bars[i].high):
                continue
        value = turnover(bars[:i], cfg.liquidity_window)
        if value < cfg.min_median_turnover or (bars[i].finality == "final" and bars[i].volume == 0):
            rejected_liquidity = True
            continue
        signals.append(Signal(
            kind="GOLDEN_CROSS" if bull else "DEATH_CROSS",
            state="CONFIRMED_EOD" if i <= final else "DEVELOPING",
            cross_date=bars[i].date, age_sessions=latest - i, k=k[i], d=d[i],
            trend=trend(bars[:i+1], bull, strength[i], cfg.min_adx), adx=strength[i],
            median_prior_turnover=value, reasons=("zone_passed", "cross_session_change_passed"),
        ))
    if rejected_liquidity and not signals:
        raise Gate("BLOCKED", "insufficient_cross_session_liquidity")
    if (early_watch and not signals and final == latest and final + 1 >= required
            and None not in (k[final-1], k[final], d[final])
            and 0 <= d[final] - k[final] <= 3
            and k[final-1] < k[final] < cfg.golden_below):
        signals.append(EarlyWatch(session=bars[final].date, k=k[final], d=d[final],
                                  trend=trend(bars, True, strength[final], cfg.min_adx)))
    return signals


def analyze(snapshot: Raw, now: datetime, config: Settings = Settings(), *, early_watch: bool = False,
            sessions: SessionContext = SessionContext()):
    if early_watch:
        return evaluate(snapshot, now, config, "stochastic.b3.1", Signal | EarlyWatch,
                        lambda s: _signals(s, config, True), sessions=sessions)
    return evaluate(snapshot, now, config, VERSION, Signal, lambda s: _signals(s, config), sessions=sessions)
