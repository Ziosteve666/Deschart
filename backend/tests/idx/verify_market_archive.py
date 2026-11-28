"""Independent, offline acceptance check of a completed scan against pinned BEI-derived CSVs."""

import argparse
import csv
import io
import json
import math
import subprocess
from collections import Counter
from datetime import date, timedelta
from pathlib import Path

import pandas as pd
from app.engines.calendar import calendar_is_covered, is_trading_day
from app.idx.store import connect, observations
from app.market_data.provider import universe
from tools.idx_market import ARCHIVE_REV


def expected_tail(history, period):
    if not history:
        return [None] * 5
    # Take only the consecutive final sessions ending at this ticker's latest valid candle.
    end = date.fromisoformat(history[-1]["date"])
    index = {row["date"]: row for row in history}
    window = []
    while end.isoformat() in index:
        window.append(index[end.isoformat()])
        end -= timedelta(days=1)
        while not is_trading_day(end):
            end -= timedelta(days=1)
    df = pd.DataFrame(reversed(window))
    close = df.close
    gains = close.diff().clip(lower=0)
    losses = -close.diff().clip(upper=0)

    def wilder(values):
        seed = values.iloc[1 : period + 1].mean()
        return (
            pd.concat([pd.Series([seed]), values.iloc[period + 1 :]])
            .ewm(alpha=1 / period, adjust=False)
            .mean()
            .iloc[-1]
        )

    momentum = None
    if len(close) > period:
        up, down = wilder(gains), wilder(losses)
        momentum = 100 * up / (up + down) if up + down else 50.0
    low = df.low.rolling(10).min()
    high = df.high.rolling(10).max()
    k = ((close - low) * 100 / (high - low).replace(0, float("nan"))).rolling(5).mean()
    values = [
        close.rolling(20).mean().iloc[-1],
        close.rolling(50).mean().iloc[-1],
        momentum,
        k.iloc[-1],
        k.rolling(5).mean().iloc[-1],
    ]
    return [None if pd.isna(value) else value for value in values]


def verify(path, checkout, scan_id):
    stats = Counter()
    with connect(path) as db:
        job = db.execute("select * from scans where id=?", (scan_id,)).fetchone()
        assert job["status"] == "complete"
        rows = db.execute(
            """select r.*,c.history,c.last_session from results r join coverage c
                on r.ticker=c.ticker and c.import_id=? where scan_id=? order by ticker""",
            (job["import_id"], scan_id),
        ).fetchall()
        assert [row["ticker"] for row in rows] == sorted(universe())
        for row in rows:
            symbol = row["ticker"]
            raw = subprocess.run(
                ["git", "-C", checkout, "show", f"{ARCHIVE_REV}:dataset/stocks/csv/{symbol}.csv"],
                capture_output=True,
                check=False,
            )
            if raw.returncode:
                assert b"does not exist" in raw.stderr or b"exists on disk, but not in" in raw.stderr, (
                    raw.stderr
                )
            source = []
            for item in csv.DictReader(io.StringIO(raw.stdout.decode("utf-8-sig"))):
                day = date.fromisoformat(item["Date"])
                if not calendar_is_covered(day):
                    continue
                assert is_trading_day(day) and item["Ticker"].strip().upper() == symbol
                try:
                    o, h, l, c = (float(item[key]) for key in ("Open", "High", "Low", "Close"))
                    volume = int(item["Volume"])
                except ValueError:
                    continue
                if (
                    all(math.isfinite(x) for x in (o, h, l, c))
                    and 0 < l <= min(o, c) <= max(o, c) <= h
                    and volume >= 0
                ):
                    source.append((day.isoformat(), o, h, l, c, volume))
            bars = observations(db, row["history"])
            stored = [tuple(b[k] for k in ("date", "open", "high", "low", "close", "volume")) for b in bars]
            assert stored == sorted(source), symbol
            assert all(b["traded_value_idr"] is None for b in bars)
            assert row["freshness"] == ("stale" if stored else "unavailable")
            for key, value in zip(
                ("ma20", "ma50", "rsi", "k", "d"), expected_tail(bars, job["period"]), strict=True
            ):
                if value is None:
                    assert row[key] is None, (symbol, key)
                else:
                    assert math.isclose(row[key], value, rel_tol=1e-9, abs_tol=1e-9), (symbol, key)
                    stats[key] += 1
            stats[row["freshness"]] += 1
            stats["bars"] += len(bars)
        assert job["total"] == job["processed"] == len(rows)
        assert db.execute("pragma integrity_check").fetchone()[0] == "ok"
        assert not db.execute("pragma foreign_key_check").fetchall()
    return {"tickers": len(rows), "expected": job["expected"], "period": job["period"], **stats}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("db", type=Path)
    parser.add_argument("checkout", type=Path)
    parser.add_argument("scan_id", type=int)
    args = parser.parse_args()
    print(json.dumps(verify(args.db, args.checkout, args.scan_id)))
