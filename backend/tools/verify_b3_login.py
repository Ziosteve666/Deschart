"""Verify the backend login and role over certified TLS, rolling back the probe."""
import os
from datetime import datetime, timedelta, timezone

import psycopg
from psycopg.errors import InsufficientPrivilege

from app.market_data.models import Snapshot
from app.persistence.snapshots import record


def main():
    dsn = os.getenv("DESCHART_B3_DATABASE_URL") or os.environ["DESCHART_DATABASE_URL"]
    try:
        with psycopg.connect(dsn, connect_timeout=5, sslmode="verify-full") as conn:
            assert conn.execute("select session_user, ssl from pg_stat_ssl where pid=pg_backend_pid()").fetchone() == (
                "deschart_backend", True,
            )
            conn.execute("set local role deschart_market_writer")
            now = datetime.now(timezone.utc)
            sample = Snapshot(ticker="UATT", source="TLS rollback probe", as_of=now,
                              candles=[dict(date=now.date() - timedelta(days=1),
                                            open=100, high=100, low=100, close=100, volume=0)])
            identifier = record(conn, sample)
            assert conn.execute("select 1 from deschart_market.snapshot where snapshot_id=%s",
                                (identifier,)).fetchone() == (1,)
            try:
                with conn.transaction():
                    conn.execute("update deschart_market.snapshot set source='rejected' where snapshot_id=%s",
                                 (identifier,))
            except InsufficientPrivilege:
                pass
            else:
                raise AssertionError("Unexpected write access")
            conn.execute("select 1 from deschart_market.b3_job limit 1")
            conn.rollback()
    except psycopg.Error as exc:
        raise SystemExit(f"Database probe failed ({type(exc).__name__})") from None
    print("TLS and restricted access verified. Probe rolled back.")


if __name__ == "__main__":
    main()
