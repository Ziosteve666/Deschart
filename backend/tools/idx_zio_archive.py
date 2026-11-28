"""Offline, owner-only adapter for an authorized Zio Quant gzip/metadata pair."""

import csv
import gzip
import hashlib
import json
import sqlite3
from datetime import date, datetime
from pathlib import Path

from app.engines.b2.common import DailyBar, SessionContext
from app.market_data.models import JAKARTA, normalize
from app.market_data.provider import universe
from tools.import_zio_private import COLUMNS, MAX_ARCHIVE_BYTES, archive_lines


class ZioArchive:
    source = "Zio Quant · Yahoo Finance · arsip privat"
    calendar = None
    incremental = False

    def __init__(self, archive: Path, metadata: Path, *, confirmed: bool):
        if not confirmed:
            raise ValueError("Explicit authorization for private archive use required")
        if archive.stat().st_size > MAX_ARCHIVE_BYTES or metadata.stat().st_size > 16384:
            raise ValueError("archive_too_large")
        raw = metadata.read_bytes()
        meta = json.loads(raw)
        self.declared = date.fromisoformat(meta["last_candle_date"])
        updated = datetime.fromisoformat(meta["updated_at_wib"])
        self.published = (
            updated.replace(tzinfo=JAKARTA) if updated.tzinfo is None else updated.astimezone(JAKARTA)
        )
        sessions = SessionContext()
        if (
            meta["version"] != 2
            or self.published > datetime.now(JAKARTA)
            or not all(sessions.covers(d) for d in (self.declared, self.published.date()))
            or not sessions.is_session(self.declared)
            or self.declared > sessions.expected(self.published)
        ):
            raise ValueError("archive_finality_invalid")
        self.symbols = universe()
        with archive.open("rb") as src:
            digest = hashlib.file_digest(src, "sha256")
        digest.update(raw)
        self.revision = digest.hexdigest()
        self.signature = self.revision + ":ohlcv.v1"
        self.identity = "historical:zio:" + self.revision
        # Disk-backed temporary index. A partial or malformed archive never becomes a release.
        self.db = sqlite3.connect("")
        try:
            self.db.execute("""create table raw(ticker text, day text, o text, h text, l text,
                               c text, v text, primary key(ticker,day)) without rowid""")
            with gzip.open(archive, "rb") as src:
                rows = csv.DictReader(archive_lines(src), strict=True)
                if tuple(rows.fieldnames or ()) != ("Ticker", *COLUMNS):
                    raise ValueError("archive_columns_invalid")

                def records():
                    for row in rows:
                        if None in row or None in row.values():
                            raise ValueError("archive_row_invalid")
                        yield (
                            normalize(row["Ticker"]),
                            date.fromisoformat(row["Date"]).isoformat(),
                            *(row[k] for k in COLUMNS[1:]),
                        )

                self.db.executemany("insert into raw values(?,?,?,?,?,?,?)", records())
            actual = self.db.execute("select max(day),count(*),count(distinct ticker) from raw").fetchone()
            if actual != (self.declared.isoformat(), meta["rows"], meta["n_tickers"]):
                raise ValueError("archive_metadata_mismatch")
        except BaseException:
            self.db.close()
            raise

    def fetch(self, ticker):
        bars = []
        rejected = 0
        sessions = SessionContext()
        for raw in self.db.execute("select day,o,h,l,c,v from raw where ticker=? order by day", (ticker,)):
            day = date.fromisoformat(raw[0])
            if not sessions.covers(day):
                continue
            if not sessions.is_session(day):
                raise ValueError("non_session_bar")
            try:
                volume = int(raw[5])
                if volume == 0:  # Zio fills missing Yahoo volume with zero.
                    raise ValueError("ambiguous_volume")
                bars.append(
                    DailyBar(
                        date=day,
                        open=float(raw[1]),
                        high=float(raw[2]),
                        low=float(raw[3]),
                        close=float(raw[4]),
                        volume=volume,
                        finality="final",
                    )
                )
            except ValueError:
                rejected += 1
        return (
            bars[-512:],
            "split",
            rejected,
            (self.revision, self.published.isoformat(), datetime.now(JAKARTA).isoformat()),
        )

    def verify(self):
        return

    def close(self):
        self.db.close()
