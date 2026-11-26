from datetime import date, datetime, time

from app.engines.calendar import WIB, previous_trading_day
from app.engines.b2.common import MarketSnapshot


def sample(closes, *, low=100, high=200, lows=None, highs=None, end=date(2026, 11, 26)):
    dates = [end]
    for _ in closes[1:]:
        dates.append(previous_trading_day(dates[-1]))
    bars = [dict(date=d, open=c, close=c, low=lows[i] if lows else low,
                 high=highs[i] if highs else high, volume=20_000_000, traded_value_idr=int(c * 20_000_000), finality="final")
            for i, (d, c) in enumerate(zip(reversed(dates), closes))]
    return MarketSnapshot(ticker="TEST", source="synthetic-b2", adjustment="raw",
                    as_of=datetime.combine(end, time(17), WIB), candles=bars)


def prefix(snapshot, count, provisional=False):
    bars = list(snapshot.candles[:count])
    if provisional:
        bars[-1] = bars[-1].model_copy(update={"finality": "provisional", "volume": 1, "traded_value_idr": None})
    now = datetime.combine(bars[-1].date, time(12 if provisional else 17), WIB)
    return snapshot.model_copy(update={"candles": tuple(bars), "as_of": now})
