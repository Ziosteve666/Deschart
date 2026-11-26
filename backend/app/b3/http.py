"""Same-origin B3 API. Read access is limited to an explicitly enabled dataset."""
import os
import secrets
from contextlib import asynccontextmanager
from datetime import date, datetime, timezone
from threading import BoundedSemaphore
from uuid import UUID

import psycopg
from fastapi import APIRouter, BackgroundTasks, Header, HTTPException, Query
from pydantic import ValidationError
from anyio import create_task_group, to_thread

from app.market_data.models import normalize
from .analysis import Analysis, reason_text
from .jobs import JOB_LABELS, OUTCOME_LABELS, Coordinator, job_view, recent_sessions
from .market import FixtureProvider, ProviderFailure, configured_provider
from .store import JobConflict, PostgresStore

CONFLICTS = {
    "scan_cooldown": "Tunggu sekitar satu menit sebelum memulai pemindaian berikutnya.",
    "retry_unavailable": "Pemindaian ini tidak dapat diulang untuk sesi sekarang.",
    "active_other_source": "Pemindaian dari sumber sebelumnya masih berjalan.",
}


def authorized(header: str | None, token: str | None):
    if not token or len(token) < 24:
        raise HTTPException(503, "Akses pemindaian belum disiapkan.")
    if not secrets.compare_digest((header or "").encode(), ("Bearer " + token).encode()):
        raise HTTPException(401, "Kode akses pemindaian tidak cocok.")


def create_router(provider=None, store=None, *, limit=None) -> APIRouter:
    provider = configured_provider() if provider is None else provider
    dsn = os.getenv("DESCHART_B3_DATABASE_URL") or os.getenv("DESCHART_DATABASE_URL")
    store = PostgresStore(dsn) if store is None and dsn else store
    limit = int(os.getenv("DESCHART_B3_SCAN_LIMIT", "12")) if limit is None else limit
    if not 1 <= limit <= 24:
        raise ValueError("DESCHART_B3_SCAN_LIMIT must be in 1..24")
    coordinator = Coordinator(provider, store, limit) if provider and store else None
    profile_slots = BoundedSemaphore(2)

    def resume_on_startup():
        try:
            if coordinator and coordinator.provider.universe:
                coordinator.work(coordinator.scope, startup=True)
        except ProviderFailure:
            pass

    @asynccontextmanager
    async def lifespan(_app):
        async with create_task_group() as group:
            if coordinator:
                group.start_soon(to_thread.run_sync, resume_on_startup)
            yield

    router = APIRouter(prefix="/api/b3", lifespan=lifespan)

    def data_source():
        if provider is None:
            raise HTTPException(503, "Sumber data analisis belum diaktifkan.")
        try:
            universe = provider.universe
        except ProviderFailure as exc:
            raise HTTPException(503, reason_text(str(exc))) from None
        now = provider.clock if isinstance(provider, FixtureProvider) else datetime.now(timezone.utc)
        if universe.updated_at > now and universe.mode == "licensed":
            raise HTTPException(503, "Waktu pembaruan daftar saham belum dapat diverifikasi.")
        return universe, now

    def scans():
        universe, now = data_source()
        if coordinator is None:
            raise HTTPException(503, "Penyimpanan pemindaian belum tersambung.")
        return coordinator, universe, now

    @router.get("/status")
    def status():
        universe, now = data_source()
        sessions = recent_sessions(now)
        return {
            "mode": universe.mode, "source": universe.source, "revision": universe.revision,
            "updated_at": universe.updated_at, "permission": universe.permission,
            "supported_count": len(universe.symbols), "unavailable": universe.unavailable,
            "gaps": universe.gaps, "scan_limit": limit, "scan_available": coordinator is not None,
            "expected_session": sessions[0] if sessions else None,
            "fixture_tickers": universe.symbols if universe.mode == "fixture" else (),
        }

    @router.get("/stocks/{ticker}")
    def stock(ticker: str, analysis_id: str | None = Query(default=None, pattern=r"^[0-9a-f]{64}$")):
        universe, _ = data_source()
        try:
            symbol = normalize(ticker)
        except ValueError:
            raise HTTPException(422, "Kode saham belum valid.") from None
        if analysis_id is not None:
            if not coordinator:
                raise HTTPException(503, "Riwayat analisis belum tersambung.")
            try:
                saved = store.profile(coordinator.scope, symbol, analysis_id)
            except psycopg.Error:
                raise HTTPException(503, "Riwayat analisis belum dapat dibuka.") from None
            if saved is None:
                raise HTTPException(404, "Riwayat analisis ini tidak tersedia.")
            return {**saved, "mode": universe.mode, "archived": True}
        if not profile_slots.acquire(blocking=False):
            raise HTTPException(429, "Permintaan profil sedang penuh. Coba lagi sebentar.")
        try:
            data = provider.history(symbol)
            at = provider.clock if isinstance(provider, FixtureProvider) else datetime.now(timezone.utc)
            return {**Analysis().run(data, at), "mode": universe.mode, "archived": False}
        except ProviderFailure as exc:
            code = str(exc)
            http = 404 if code == "unsupported" else 429 if code == "provider_rate_limited" else 503
            raise HTTPException(http, reason_text(code)) from None
        except ValidationError:
            raise HTTPException(503, reason_text("invalid_rsi_config")) from None
        finally:
            profile_slots.release()

    def submit(kind, background, authorization, session, retry=None):
        manual_token = os.getenv("DESCHART_B3_SCAN_TOKEN")
        eod_token = os.getenv("DESCHART_B3_EOD_TOKEN")
        if manual_token and eod_token and secrets.compare_digest(manual_token.encode(), eod_token.encode()):
            raise HTTPException(503, "Akses Manual Scan dan Auto EOD belum disiapkan terpisah.")
        authorized(authorization, manual_token if kind == "manual" else eod_token)
        service, _, now = scans()
        days = recent_sessions(now)
        if not days or (session is not None and session not in days):
            raise HTTPException(409, "Sesi belum siap atau di luar riwayat pemindaian otomatis.")
        try:
            job = service.enqueue(kind, session or days[0], retry=retry)
            if job["status"] in ("queued", "running"):
                background.add_task(service.work, job["scope"])
            return job_view(job)
        except JobConflict as exc:
            raise HTTPException(409, CONFLICTS[str(exc)]) from None
        except ValidationError:
            raise HTTPException(503, reason_text("invalid_rsi_config")) from None
        except psycopg.Error:
            raise HTTPException(503, "Penyimpanan pemindaian belum dapat dihubungi.") from None

    @router.post("/scans", status_code=202)
    def start(background: BackgroundTasks, authorization: str | None = Header(default=None)):
        return submit("manual", background, authorization, None)

    @router.post("/scans/{job_id}/retry", status_code=202)
    def retry_scan(job_id: UUID, background: BackgroundTasks, authorization: str | None = Header(default=None)):
        return submit("manual", background, authorization, None, retry=job_id)

    @router.post("/eod/trigger", status_code=202)
    def trigger_eod(background: BackgroundTasks, authorization: str | None = Header(default=None),
                    session: date | None = None):
        return submit("eod", background, authorization, session)

    @router.get("/scans/{job_id}")
    @router.get("/scans/latest")
    def scan_status(job_id: UUID | None = None):
        service, _, _ = scans()
        try:
            job = store.job(service.scope, job_id)
        except psycopg.Error:
            raise HTTPException(503, "Status pemindaian belum dapat dibaca.") from None
        if job is None and job_id:
            raise HTTPException(404, "Pemindaian ini tidak ditemukan.")
        return job_view(job, job["outcomes"]) if job else None

    @router.get("/screener")
    def screener():
        service, universe, now = scans()
        try:
            job, rows = store.published(service.scope)
        except psycopg.Error:
            raise HTTPException(503, "Hasil pemindaian belum dapat dibaca.") from None
        published_job = job_view(job, rows) if job else None
        for row in rows:
            reason = row.pop("reason")
            row["notice"] = reason_text(reason) if reason else None
            row["label"] = OUTCOME_LABELS[row["status"]]
        days = recent_sessions(now)
        return {
            "mode": universe.mode, "source": universe.source,
            "current": bool(job and days and job["session"] == days[0]
                            and job["universe"]["revision"] == universe.revision),
            "job": published_job, "rows": rows,
        }

    @router.get("/eod")
    def eod_status():
        service, universe, now = scans()
        days = recent_sessions(now)
        try:
            history, completed = store.eod_status(service.scope)
        except psycopg.Error:
            raise HTTPException(503, "Riwayat Auto EOD belum dapat dibaca.") from None
        attempted = {job["session"] for job in history}
        return {
            "mode": universe.mode, "expected_session": days[0] if days else None,
            "missed_sessions": [day for day in days if day not in attempted],
            "last_completed_session": completed["session"] if completed else None,
            "last_successful_update": completed["published_at"] if completed else None,
            "history": [{**job, "label": JOB_LABELS[job["status"]]} for job in history],
        }

    return router
