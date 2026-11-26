"""Causal daily indicators. None denotes an undefined or warming-up observation."""
from collections.abc import Sequence
from math import isfinite
from statistics import fmean

from app.market_data.models import Candle
from .common import Trend

Series = list[float | None]


def sma(values: Sequence[float | None], period: int) -> Series:
    result = []
    for end in range(1, len(values) + 1):
        window = values[max(0, end - period):end]
        result.append(fmean(window) if len(window) == period and None not in window else None)
    return result


def smooth(values: Sequence[float | None], period: int, alpha: float) -> Series:
    """Seed each contiguous valid run with its first full arithmetic mean."""
    seed = []
    previous = None
    result = []
    for value in values:
        if value is None:
            previous = None
            seed.clear()
        elif previous is None:
            seed.append(value)
            if len(seed) == period:
                previous = fmean(seed)
        else:
            previous += alpha * (value - previous)
        result.append(previous)
    return result


def wilder_rsi(closes: Sequence[float], period: int = 10) -> Series:
    changes = [b - a for a, b in zip(closes, closes[1:])]
    gains = smooth([max(0, d) for d in changes], period, 1 / period)
    losses = smooth([max(0, -d) for d in changes], period, 1 / period)
    result = [None] if closes else []
    for gain, loss in zip(gains, losses):
        if gain is None or loss is None:
            result.append(None)
        else:
            result.append(100 * gain / (gain + loss) if gain + loss else 50.0)
    return result


def true_ranges(bars: Sequence[Candle]) -> list[float]:
    previous = bars[0].open
    ranges = []
    for bar in bars:
        ranges.append(max(bar.high - bar.low, abs(bar.high - previous), abs(bar.low - previous)))
        previous = bar.close
    return ranges


def atr(bars: Sequence[Candle], period: int = 14) -> Series:
    return smooth(true_ranges(bars), period, 1 / period)


def adx(bars: Sequence[Candle], period: int) -> Series:
    plus, minus = [], []
    for prev, bar in zip(bars, bars[1:]):
        up, down = bar.high - prev.high, prev.low - bar.low
        plus.append(up if up > max(0, down) else 0.0)
        minus.append(down if down > max(0, up) else 0.0)
    sm_plus = smooth(plus, period, 1 / period)
    sm_minus = smooth(minus, period, 1 / period)
    # The common smoothed true-range divisor cancels from the DX ratio.
    dx = [None if p is None or m is None or p + m == 0 else 100 * abs(p - m) / (p + m)
          for p, m in zip(sm_plus, sm_minus)]
    return [None, *smooth(dx, period, 1 / period)]


def trend(bars: Sequence[Candle], bullish: bool, strength: float | None, minimum: float) -> Trend:
    if len(bars) < 50 or strength is None or not isfinite(strength):
        return "UNKNOWN"
    closes = [b.close for b in bars[-50:]]
    slow, fast = fmean(closes), fmean(closes[-20:])
    if strength < minimum:
        return "NEUTRAL"
    if min(closes[-1], fast) > slow:
        return "TREND_FOLLOWING" if bullish else "COUNTERTREND"
    if max(closes[-1], fast) < slow:
        return "COUNTERTREND" if bullish else "TREND_FOLLOWING"
    return "NEUTRAL"


def pivot(values: Sequence[float], pos: int, left: int, right: int, low: bool) -> bool:
    """Strict extrema. Caller decides whether enough final right bars exist."""
    if pos < left:
        return False
    neighbors = [*values[pos-left:pos], *values[pos+1:pos+right+1]]
    return values[pos] < min(neighbors) if low else values[pos] > max(neighbors)
