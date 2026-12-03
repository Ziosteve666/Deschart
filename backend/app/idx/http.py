"""Entitled, same-origin access to a pinned market-wide OHLCV scan."""

import hashlib
import io
import os
import secrets
from contextlib import asynccontextmanager, contextmanager
from threading import Lock
from typing import Annotated, Literal

import psycopg
from anyio import create_task_group, to_thread
from app.b5.feed import FeedCalendar
from app.idx.store import connect, coverage_report, freshness, page, queue, read_series, step, verify_schema
from fastapi import APIRouter, BackgroundTasks, Depends, Header, HTTPException, Path, Query
from fastapi.responses import Response

ScanId = Annotated[int, Path(ge=1, le=2**63 - 1)]


def market_router(path, accounts, settings):
    # Check the dataset binding before serving any market data. Historical UAT is owner-only.
    with connect(path) as db:
        verify_schema(db)
        identity = db.execute("select identity from dataset").fetchone()[0]
    historical = identity == "historical:pholenk" or identity.startswith("historical:zio:")
    if not historical:
        approval = os.getenv("DESCHART_B5_DATA_APPROVAL", "").strip()
        key = hashlib.sha256(approval.encode()).hexdigest()
        if not approval or not identity.startswith(f"licensed:{key}:"):
            raise ValueError("Market database and feed approval do not match")
    lock = Lock()
    # Avoid reusing a stale result URL for a different scan after a cold start.
    first_scan_id = secrets.randbits(52) + 1 if os.getenv("DESCHART_IDX_SNAPSHOT") == "1" else None

    @contextmanager
    def open_dataset():
        with connect(path) as db:
            db.execute("begin")
            binding = db.execute("select identity from dataset").fetchone()
            if not binding or binding[0] != identity:
                raise HTTPException(503, "Izin dataset pasar perlu diverifikasi kembali.")
            yield db

    def worker():
        if lock.acquire(blocking=False):
            try:
                while step(path):
                    pass
            finally:
                lock.release()

    @asynccontextmanager
    async def lifespan(_app):
        async with create_task_group() as group:
            group.start_soon(to_thread.run_sync, worker)
            yield

    def access(authorization: str | None = Header(default=None)):
        if historical:
            accounts.owner_research(authorization)
        else:
            accounts.research(authorization)

    router = APIRouter(prefix="/api/idx", dependencies=[Depends(access)], lifespan=lifespan)

    def job_record(db, scan_id):
        job = db.execute(
            """select s.*,i.source,i.revision,i.calendar,i.attempted from scans s
            join imports i on s.import_id=i.id where s.id=?""",
            (scan_id,),
        ).fetchone()
        if not job:
            raise HTTPException(404, "Pemindaian belum tersedia.")
        return job

    def job_info(job):
        fields = (
            "id",
            "status",
            "total",
            "processed",
            "period",
            "source",
            "expected",
            "revision",
            "attempted",
        )
        return {**{key: job[key] for key in fields}, "historical": historical}

    @router.post("/scans", status_code=202)
    def start(background: BackgroundTasks):
        try:
            current = settings()
        except psycopg.Error:
            raise HTTPException(503, "Konfigurasi RSI pemilik belum dapat dibaca.") from None
        if not current:
            raise HTTPException(503, "Konfigurasi RSI pemilik belum tersedia.")
        try:
            scan_id = queue(path, current["period"], first_scan_id=first_scan_id)
        except ValueError as exc:
            raise HTTPException(409, str(exc)) from None
        background.add_task(worker)
        with open_dataset() as db:
            return job_info(job_record(db, scan_id))

    @router.get("/scans/{scan_id}")
    def results(
        scan_id: ScanId,
        background: BackgroundTasks,
        offset: int = Query(0, ge=0, le=2000),
        limit: int = Query(50, ge=1, le=50),
        prefix: str = Query("", pattern=r"^[A-Z0-9]{0,6}$"),
        screen: Literal["all", "ma", "oversold", "stoch"] = "all",
        state: Literal["all", "current", "stale", "unavailable", "unverified"] = "all",
        sort: Literal["ticker", "latest", "rsi"] = "ticker",
    ):
        with open_dataset() as db:
            job = job_record(db, scan_id)
            if job["status"] == "running":
                background.add_task(worker)
            counts = dict(
                db.execute(
                    "select freshness,count(*) from results where scan_id=? group by freshness", (scan_id,)
                )
            )
            return {
                "job": job_info(job),
                "counts": counts,
                **page(db, job, offset, limit, prefix, screen, state, sort),
            }

    @router.get("/scans/{scan_id}/coverage.csv")
    def download(scan_id: ScanId):
        with open_dataset() as db:
            job = job_record(db, scan_id)
            body = io.StringIO(newline="")
            coverage_report(db, body, job["import_id"], job["expected"], historical=historical)
            return Response(
                body.getvalue(),
                media_type="text/csv",
                headers={"Content-Disposition": f'attachment; filename="idx-coverage-{scan_id}.csv"'},
            )

    @router.get("/scans/{scan_id}/stocks/{ticker}")
    def profile(scan_id: ScanId, ticker: str):
        with open_dataset() as db:
            job = job_record(db, scan_id)
            row = db.execute(
                """select c.* from coverage c
                                where c.import_id=? and ticker=?""",
                (job["import_id"], ticker),
            ).fetchone()
            if not row:
                raise HTTPException(404, "Kode di luar daftar pemindaian.")
            calendar = FeedCalendar.model_validate_json(job["calendar"]) if job["calendar"] else None
            data = read_series(db, row["history"], job["period"], calendar)
            return {
                "ticker": ticker,
                "job": job_info(job),
                "series": data,
                "reason": row["reason"],
                "last_session": row["last_session"],
                "rejected": row["rejected"],
                "freshness": freshness(row, job["expected"], historical=historical),
                "provider_revision": row["provider_revision"],
                "published_at": row["published_at"],
                "acquired_at": row["acquired_at"],
            }

    return router
