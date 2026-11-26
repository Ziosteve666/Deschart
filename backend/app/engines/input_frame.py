"""Adapt one validated daily snapshot for internal legacy comparison."""
import pandas as pd

from app.market_data.models import Snapshot


def daily_frame(snapshot: Snapshot) -> pd.DataFrame:
    return pd.DataFrame(
        [(b.open, b.high, b.low, b.close, b.volume) for b in snapshot.candles],
        columns=["Open", "High", "Low", "Close", "Volume"],
        index=pd.DatetimeIndex([bar.date for bar in snapshot.candles], name="Date"),
    )
