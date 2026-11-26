"""Append-only snapshot receipts. Caller owns transaction and DB credentials."""
from datetime import datetime, timedelta, timezone
from psycopg import Connection
from app.market_data.models import Snapshot


def record(connection: Connection, snapshot: Snapshot) -> str:
    checked_at = datetime.now(timezone.utc)
    connection.execute(
        """insert into deschart_market.snapshot
           (snapshot_id, source, ticker, as_of, first_session, last_session,
            candle_count, quality_flags, checked_at)
           values (%s,%s,%s,%s,%s,%s,%s,%s,%s)
           on conflict (snapshot_id) do nothing""",
        (snapshot.snapshot_id, snapshot.source, snapshot.ticker, snapshot.as_of,
         snapshot.candles[0].date, snapshot.candles[-1].date, len(snapshot.candles),
         snapshot.quality(checked_at, 55, timedelta(days=7)), checked_at),
    )
    return snapshot.snapshot_id
