"""Durable, versioned technical market data. One private volume per data licence."""

import csv
import hashlib
import json
import sqlite3
from contextlib import closing, contextmanager
from datetime import datetime
from itertools import groupby, pairwise
from pathlib import Path

from app.b3.analysis import price_series
from app.b5.feed import FeedCalendar
from app.engines.b2.common import DailyBar, SessionContext
from app.engines.b2.stochastic import Settings
from app.market_data.models import JAKARTA

BATCH = 50
ARCHIVE = "Pholenk/IDX-Dataset · Indonesia Stock Exchange · ODbL 1.0"


@contextmanager
def connect(path, *, create=False):
    mode = "rwc" if create else "rw"
    with (
        closing(sqlite3.connect(Path(path).resolve().as_uri() + "?mode=" + mode, uri=True, timeout=15)) as db,
        db,
    ):
        db.row_factory = sqlite3.Row
        db.execute("pragma foreign_keys=on")
        yield db


def initialize(path, identity):
    with connect(path, create=True) as db:
        if db.execute("select 1 from sqlite_schema where type='table' limit 1").fetchone():
            verify_schema(db)
            binding = db.execute("select identity from dataset where id=1").fetchone()
            if not binding or binding[0] != identity:
                raise ValueError("Use a separate database for each dataset and permission scope")
            return
        schema = Path(__file__).with_name("schema.sql").read_text()
        db.execute("pragma journal_mode=wal")
        db.executescript("begin immediate;\n" + schema)
        db.execute("insert into dataset values(1,?,null)", (identity,))


def verify_schema(db):
    version = db.execute("pragma user_version").fetchone()[0]
    application = db.execute("pragma application_id").fetchone()[0]
    if (application, version) != (0x44494458, 1):
        raise ValueError("Unrecognized market database or schema version")


def expected(calendar):
    local = datetime.now(JAKARTA)
    sessions = SessionContext(FeedCalendar.model_validate_json(calendar) if calendar else None)
    day = sessions.expected(local) if sessions.covers(local.date()) else None
    if not day or not sessions.covers(day):
        raise ValueError("Kalender BEI belum tersedia.")
    return day.isoformat()


def observations(db, history):
    if not history:
        return []
    rows = db.execute(
        """select m.candles from histories h, json_each(h.blocks) part
                         join months m on m.id=part.value where h.id=? order by part.key""",
        (history,),
    )
    return [bar for row in rows for bar in json.loads(row[0])]


def save_history(db, bars, basis, previous, *, incremental):
    # Incoming window supersedes old observations within its range, including corrections.
    if not bars or len(bars) > 512 or any(a.date >= b.date for a, b in pairwise(bars)):
        raise ValueError("invalid_window")
    if incremental and previous and previous["history"]:
        if bars[-1].date.isoformat() < previous["last_session"]:
            raise ValueError("regressive_window")
        old = db.execute("select basis from histories where id=?", (previous["history"],)).fetchone()
        if old["basis"] == basis:
            before = [
                item
                for item in observations(db, previous["history"])
                if item["date"] < bars[0].date.isoformat()
            ]
        else:
            before = []
    else:
        before = []
    window = (before + [b.model_dump(mode="json") for b in bars])[-512:]
    # Revisions share unchanged months, while archived scan profiles remain reproducible.
    blocks = []
    for _, month in groupby(window, key=lambda item: item["date"][:7]):
        data = json.dumps(list(month), separators=(",", ":"))
        block = hashlib.sha256(data.encode()).hexdigest()
        db.execute("insert or ignore into months values(?,?)", (block, data))
        blocks.append(block)
    payload = json.dumps(blocks)
    key = hashlib.sha256(json.dumps([basis, payload]).encode()).hexdigest()
    db.execute("insert or ignore into histories values(?,?,?)", (key, basis, payload))
    return key, bars[-1].date.isoformat(), len(window)


def technical(bars, period, calendar):
    """Reset indicator warm-up at each missing exchange session."""
    sessions = SessionContext(calendar)
    result = []
    start = 0
    settings = Settings()
    for index in range(1, len(bars)):
        if sessions.previous(bars[index].date) != bars[index - 1].date:
            result.extend(price_series(bars[start:index], period, settings))
            start = index
    if bars:
        result.extend(price_series(bars[start:], period, settings))
    return result


def read_series(db, history, period, calendar):
    bars = [DailyBar.model_validate(item) for item in observations(db, history)]
    return technical(bars, period, calendar)


def queue(path, period, *, first_scan_id=None):
    with connect(path) as db:
        db.execute("begin immediate")
        release = db.execute("select i.* from imports i join dataset d on i.id=d.active").fetchone()
        if not release:
            raise ValueError("Belum ada impor IDX.")
        day = expected(release["calendar"])
        args = (release["id"], day, period)
        existing = db.execute(
            "select id from scans where import_id=? and expected=? and period=?", args
        ).fetchone()
        if existing:
            return existing[0]
        if db.execute("select 1 from scans where status='running'").fetchone():
            raise ValueError("Pemindaian lain masih berjalan.")
        count = db.execute("select count(*) from coverage where import_id=?", (release["id"],)).fetchone()[0]
        return db.execute(
            """insert into scans(id,import_id,expected,period,status,total)
               values((select ? where not exists (select 1 from scans)),?,?,?,'running',?)""",
            (first_scan_id, *args, count),
        ).lastrowid


def freshness(row, target, *, historical):
    if not row["bars"]:
        return "unavailable"
    if row["last_session"] != target or historical:
        return "stale"
    return "unverified" if row["reason"] else "current"


def step(path):
    """Commit one bounded batch and its progress together, including across worker restarts."""
    with connect(path) as db:
        db.execute("begin immediate")
        job = db.execute("""select s.*,i.calendar,i.source from scans s join imports i on i.id=s.import_id
                            where s.status='running' order by s.id limit 1""").fetchone()
        if not job:
            return False
        calendar = FeedCalendar.model_validate_json(job["calendar"]) if job["calendar"] else None
        rows = db.execute(
            """select c.* from coverage c
            where c.import_id=? and c.ticker > coalesce((select max(ticker) from results where scan_id=?),'')
            order by c.ticker limit ?""",
            (job["import_id"], job["id"], BATCH),
        ).fetchall()
        for row in rows:
            state = freshness(row, job["expected"], historical=calendar is None)
            tail = read_series(db, row["history"], job["period"], calendar)[-1] if row["history"] else {}
            db.execute(
                "insert into results values(?,?,?,?,?,?,?,?)",
                (job["id"], row["ticker"], state, *(tail.get(k) for k in ("ma20", "ma50", "rsi", "k", "d"))),
            )
        processed = job["processed"] + len(rows)
        db.execute(
            "update scans set processed=?,status=? where id=?",
            (processed, "complete" if processed == job["total"] else "running", job["id"]),
        )
        return processed < job["total"]


FILTERS = {"all": "1", "oversold": "r.rsi < 30", "ma": "r.ma20 > r.ma50", "stoch": "r.k > r.d"}


SORTS = {"ticker": "r.ticker", "latest": "c.last_session desc, r.ticker", "rsi": "r.rsi is null, r.rsi, r.ticker"}


def page(db, job, offset, limit, prefix="", screen="all", state="all", sort="ticker"):
    where = "r.scan_id=? and r.ticker >= ? and r.ticker < ? and " + FILTERS[screen]
    args = (job["id"], prefix, prefix + "\uffff")
    if state != "all":
        where += " and r.freshness=?"
        args = (*args, state)
    total = db.execute("select count(*) from results r where " + where, args).fetchone()[0]
    rows = db.execute(
        """select r.*,c.last_session,c.bars,c.reason,c.rejected from results r
        join coverage c on c.ticker=r.ticker and c.import_id=? where """
        + where
        + f" order by {SORTS[sort]} limit ? offset ?",
        (job["import_id"], *args, limit, offset),
    )
    return {"total": total, "rows": [dict(row) for row in rows]}


def spreadsheet_text(value):
    if value and value.lstrip().startswith(("=", "+", "-", "@")):
        return "'" + value
    return value


def coverage_report(db, writer, import_id, target, *, historical):
    output = csv.writer(writer)
    output.writerow(
        (
            "ticker",
            "bars",
            "last_session",
            "expected_session",
            "freshness",
            "rejected_rows",
            "reason",
            "provider_revision",
            "published_at",
            "acquired_at",
        )
    )
    rows = db.execute("select * from coverage where import_id=? order by ticker", (import_id,))
    for row in rows:
        status = freshness(row, target, historical=historical)
        output.writerow(
            (
                row["ticker"],
                row["bars"],
                row["last_session"],
                target,
                status,
                row["rejected"],
                row["reason"],
                spreadsheet_text(row["provider_revision"]),
                row["published_at"],
                row["acquired_at"],
            )
        )
