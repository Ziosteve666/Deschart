"""Rollback-only probe for the restricted B3 runtime login."""
from datetime import datetime, timedelta, timezone

import psycopg
from psycopg.errors import InsufficientPrivilege

from app.market_data.models import Snapshot
from app.persistence.snapshots import record


def verify_database(dsn: str) -> None:
    try:
        with psycopg.connect(dsn, connect_timeout=5, sslmode="verify-full") as conn:
            if not conn.pgconn.ssl_in_use or conn.execute("select session_user").fetchone() != ("deschart_backend",):
                raise RuntimeError("Database login did not match the dedicated TLS role")
            conn.execute("set local statement_timeout = '5s'")
            conn.execute("set local role deschart_market_writer")
            now = datetime.now(timezone.utc)
            sample = Snapshot(ticker="UATT", source="TLS rollback probe", as_of=now,
                              candles=[dict(date=now.date() - timedelta(days=1),
                                            open=100, high=100, low=100, close=100, volume=0)])
            identifier = record(conn, sample)
            conn.execute("insert into deschart_market.b3_snapshot (snapshot_id,candles) values (%s,'[]')", (identifier,))
            if conn.execute("select 1 from deschart_market.b3_snapshot where snapshot_id=%s",
                            (identifier,)).fetchone() != (1,):
                raise RuntimeError("Database probe could not read its B3 snapshot")
            try:
                with conn.transaction():
                    conn.execute("update deschart_market.b3_snapshot set candles='[]' where snapshot_id=%s", (identifier,))
            except InsufficientPrivilege:
                pass
            else:
                raise RuntimeError("Database probe found excess snapshot permissions")
            conn.execute("select id from deschart_market.b3_job limit 1")
            conn.rollback()
    except (psycopg.Error, ValueError) as exc:
        raise RuntimeError(f"Database probe failed ({type(exc).__name__})") from None
