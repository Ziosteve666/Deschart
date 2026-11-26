"""Run against a migrated test DB as a role allowed to SET ROLE. Rolls back test data."""
import os
import psycopg
from psycopg.errors import InsufficientPrivilege, CheckViolation
from app.market_data.models import Snapshot
from app.persistence.snapshots import record

sample = Snapshot(ticker="TEST", source="synthetic-db-test", as_of="2026-06-12T04:00:00Z",
                  candles=[dict(date="2026-06-12", open=10, high=11, low=9, close=10, volume=3)])
with psycopg.connect(os.environ["DESCHART_TEST_DSN"]) as conn:
    assert conn.execute("select relrowsecurity from pg_class where oid='deschart_market.snapshot'::regclass").fetchone() == (True,)
    assert conn.execute("select to_regclass('deschart_market.snapshot_ticker_as_of_idx') is not null").fetchone() == (True,)
    for role in ("anon", "authenticated"):
        with conn.transaction():
            conn.execute("set local role " + role)
            try:
                with conn.transaction():
                    record(conn, sample)
            except InsufficientPrivilege:
                pass
            else:
                raise AssertionError("Client write accepted")
            conn.execute("reset role")
    conn.execute("set local role deschart_market_writer")
    record(conn, sample)
    record(conn, sample)
    assert conn.execute("select count(*) from deschart_market.snapshot where snapshot_id=%s",
                        (sample.snapshot_id,)).fetchone() == (1,)
    try:
        with conn.transaction():
            conn.execute("""insert into deschart_market.snapshot select repeat('f',64),source,
                         ticker,as_of,first_session,last_session,0,quality_flags,checked_at
                         from deschart_market.snapshot where snapshot_id=%s""", (sample.snapshot_id,))
    except CheckViolation:
        pass
    else:
        raise AssertionError("Invalid count accepted")
    conn.rollback()
print("Database checks passed; synthetic receipts rolled back")
