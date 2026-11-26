"""Same-origin B3 API. Read access is limited to an explicitly enabled dataset."""
import logging
import os
import re
import secrets
from contextlib import asynccontextmanager
from datetime import date, datetime, timezone
from threading import BoundedSemaphore
from uuid import UUID

import psycopg
from fastapi import APIRouter, BackgroundTasks, Depends, Header, HTTPException, Query
from pydantic import ValidationError
from anyio import create_task_group, sleep, to_thread

from app.market_data.models import normalize
from .access import enabled
from .analysis import Analysis, reason_text
from .database import verify_database
from .jobs import JOB_LABELS, OUTCOME_LABELS, Coordinator, job_view, recent_sessions
from .market import FixtureProvider, ProviderFailure, configured_provider
from .store import JobConflict, PostgresStore

LOG = logging.getLogger(__name__)

CONFLICTS = {
    "scan_cooldown": "Tunggu sekitar satu menit sebelum memulai pemindaian berikutnya.",
    "retry_unavailable": "Pemindaian ini tidak dapat diulang untuk sesi sekarang.",
    "paused_eod": "Auto EOD sedang nonaktif dan masih memiliki pekerjaan tertunda.",
    "active_other_source": "Pemindaian dari sumber sebelumnya masih berjalan.",
}


def authorized(header: str | None, token: str | None):
    if not token or len(token) < 24:
        raise HTTPException(503, "Akses pemindaian belum disiapkan.")
    if not secrets.compare_digest((header or "").encode(), ("Bearer " + token).encode()):
        raise HTTPException(401, "Kode akses pemindaian tidak cocok.")


def create_router(provider=None, store=None, *, limit=None, uat=False, test_fixture_eod=False, accounts=None) -> APIRouter:
    provider = configured_provider() if provider is None else provider
    dsn = os.getenv("DESCHART_B3_DATABASE_URL") or os.getenv("DESCHART_DATABASE_URL")
    store = PostgresStore(dsn) if store is None and dsn else store
    if limit is None:
        try:
            limit = int(os.getenv("DESCHART_B3_SCAN_LIMIT", "5" if uat else "12"))
        except ValueError:
            raise ValueError("DESCHART_B3_SCAN_LIMIT must be an integer") from None
    if not 1 <= limit <= 24:
        raise ValueError("DESCHART_B3_SCAN_LIMIT must be in 1..24")
    if uat and limit > 5:
        raise ValueError("Hosted UAT permits at most 5 tickers per scan")
    eod_enabled = enabled("DESCHART_B3_EOD_ENABLED")
    if eod_enabled and (provider is None or isinstance(provider, FixtureProvider)):
        raise ValueError("Auto EOD requires a licensed provider")
    if eod_enabled:
        eod_token = os.getenv("DESCHART_B3_EOD_TOKEN", "")
        if not dsn or len(eod_token) < 24 or eod_token == os.getenv("DESCHART_B3_SCAN_TOKEN"):
            raise ValueError("Auto EOD requires its own secret and a database connection")
    if test_fixture_eod and (uat or not isinstance(provider, FixtureProvider)):
        raise ValueError("Fixture Auto EOD override is for isolated fixture tests")
    eod_enabled = eod_enabled or test_fixture_eod
    coordinator = Coordinator(provider, store, limit, eod_enabled=eod_enabled, owner_settings=accounts is not None) if provider and store else None
    profile_slots = BoundedSemaphore(2)

    def resume_on_startup():
        try:
            if coordinator and coordinator.provider.universe:
                if accounts:
                    pending_scope = store.active_account_scope()
                    if pending_scope and pending_scope.split(":", 2)[-1] == coordinator.scope:
                        coordinator.work(pending_scope)
                    elif pending_scope:
                        store.fail_replaced_account_scope(pending_scope)
                    elif eod_enabled:
                        coordinator.work(coordinator.scope)
                else:
                    coordinator.work(coordinator.scope, startup=True)
        except (ProviderFailure, psycopg.Error) as exc:
            LOG.warning("DESCHART scan recovery deferred (%s)", type(exc).__name__)

    async def recover_account_jobs():
        while True:
            await to_thread.run_sync(resume_on_startup)
            await sleep(30)

    @asynccontextmanager
    async def lifespan(_app):
        if uat:
            await to_thread.run_sync(verify_database, dsn)
            if accounts and not await to_thread.run_sync(store.current_rsi_settings):
                raise RuntimeError("B4 requires an initial RSI revision")
        async with create_task_group() as group:
            if coordinator:
                if accounts:
                    group.start_soon(recover_account_jobs)
                else:
                    group.start_soon(to_thread.run_sync, resume_on_startup)
            try:
                yield
            finally:
                if accounts:
                    group.cancel_scope.cancel()

    router = APIRouter(prefix="/api/b3", lifespan=lifespan)

    def research_user(authorization: str | None = Header(default=None)) -> UUID | None:
        return accounts.research(authorization) if accounts else None

    def account_scope(base, user_id):
        return f"b4-account:{user_id}:{base}" if user_id else base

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
    def status(_user: UUID | None = Depends(research_user)):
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

    @router.get("/tickers")
    def tickers(query: str = Query(default="", max_length=12), _user: UUID | None = Depends(research_user)):
        universe, _ = data_source()
        prefix = query.strip().upper().removesuffix(".JK")
        if not re.fullmatch(r"[A-Z0-9]{0,6}", prefix):
            return {"mode": universe.mode, "symbols": []}
        return {"mode": universe.mode, "symbols": [symbol for symbol in universe.symbols
                                                   if symbol.startswith(prefix)][:12]}

    @router.get("/stocks/{ticker}")
    def stock(ticker: str, analysis_id: str | None = Query(default=None, pattern=r"^[0-9a-f]{64}$"),
              user_id: UUID | None = Depends(research_user)):
        universe, _ = data_source()
        try:
            symbol = normalize(ticker)
        except ValueError:
            raise HTTPException(422, "Kode saham belum valid.") from None
        if analysis_id is not None:
            if not coordinator:
                raise HTTPException(503, "Riwayat analisis belum tersambung.")
            try:
                saved = store.profile(account_scope(coordinator.scope, user_id), symbol, analysis_id)
                if saved is None and user_id:
                    saved = store.profile(coordinator.scope, symbol, analysis_id)
            except psycopg.Error:
                raise HTTPException(503, "Riwayat analisis belum dapat dibuka.") from None
            if saved is None:
                raise HTTPException(404, "Riwayat analisis ini tidak tersedia.")
            return {**saved, "mode": universe.mode, "archived": True}
        if not profile_slots.acquire(blocking=False):
            raise HTTPException(429, "Permintaan profil sedang penuh. Coba lagi sebentar.")
        try:
            if accounts and not coordinator:
                raise HTTPException(503, "Konfigurasi RSI belum tersambung.")
            analysis = coordinator.analysis() if coordinator else Analysis()
            data = provider.history(symbol)
            at = provider.clock if isinstance(provider, FixtureProvider) else datetime.now(timezone.utc)
            return {**analysis.run(data, at), "mode": universe.mode, "archived": False}
        except ProviderFailure as exc:
            code = str(exc)
            if code == "provider_rate_limited":
                delay = getattr(provider, "retry_after_seconds", 60)
                raise HTTPException(429, reason_text(code), headers={"Retry-After": str(delay)}) from None
            raise HTTPException(404 if code == "unsupported" else 503, reason_text(code)) from None
        except ValidationError:
            raise HTTPException(503, reason_text("invalid_rsi_config")) from None
        except (psycopg.Error, RuntimeError):
            raise HTTPException(503, "Konfigurasi RSI belum dapat dibaca.") from None
        finally:
            profile_slots.release()

    def submit(kind, background, authorization, session, retry=None, user_id=None):
        manual_token = os.getenv("DESCHART_B3_SCAN_TOKEN")
        eod_token = os.getenv("DESCHART_B3_EOD_TOKEN")
        if kind == "eod" and not eod_enabled:
            raise HTTPException(404, "Auto EOD belum diaktifkan.")
        if not (kind == "manual" and user_id):
            if manual_token and eod_token and secrets.compare_digest(manual_token.encode(), eod_token.encode()):
                raise HTTPException(503, "Akses Manual Scan dan Auto EOD belum disiapkan terpisah.")
            authorized(authorization, manual_token if kind == "manual" else eod_token)
        service, _, now = scans()
        days = recent_sessions(now)
        if not days or (session is not None and session not in days):
            raise HTTPException(409, "Sesi belum siap atau di luar riwayat pemindaian otomatis.")
        try:
            scope = account_scope(service.scope, user_id)
            if retry and user_id and not store.job(scope, retry):
                raise HTTPException(404, "Pemindaian ini tidak ditemukan.")
            job = service.enqueue(kind, session or days[0], retry=retry, scope=scope)
            if job["status"] in ("queued", "running"):
                background.add_task(service.work, job["scope"])
            return job_view(job)
        except JobConflict as exc:
            raise HTTPException(409, CONFLICTS[str(exc)]) from None
        except ValidationError:
            raise HTTPException(503, reason_text("invalid_rsi_config")) from None
        except (psycopg.Error, RuntimeError):
            raise HTTPException(503, "Penyimpanan pemindaian belum dapat dihubungi.") from None

    @router.post("/scans", status_code=202)
    def start(background: BackgroundTasks, authorization: str | None = Header(default=None),
              x_deschart_scan_token: str | None = Header(default=None),
              user_id: UUID | None = Depends(research_user)):
        credential = "Bearer " + x_deschart_scan_token if x_deschart_scan_token is not None else authorization
        return submit("manual", background, credential, None, user_id=user_id)

    @router.post("/scans/{job_id}/retry", status_code=202)
    def retry_scan(job_id: UUID, background: BackgroundTasks, authorization: str | None = Header(default=None),
                   x_deschart_scan_token: str | None = Header(default=None),
                   user_id: UUID | None = Depends(research_user)):
        credential = "Bearer " + x_deschart_scan_token if x_deschart_scan_token is not None else authorization
        return submit("manual", background, credential, None, retry=job_id, user_id=user_id)

    @router.post("/eod/trigger", status_code=202)
    def trigger_eod(background: BackgroundTasks, authorization: str | None = Header(default=None),
                    session: date | None = None):
        return submit("eod", background, authorization, session)

    @router.get("/scans/{job_id}")
    @router.get("/scans/latest")
    def scan_status(job_id: UUID | None = None, user_id: UUID | None = Depends(research_user)):
        service, _, _ = scans()
        try:
            job = store.job(account_scope(service.scope, user_id), job_id)
        except psycopg.Error:
            raise HTTPException(503, "Status pemindaian belum dapat dibaca.") from None
        if job is None and job_id:
            raise HTTPException(404, "Pemindaian ini tidak ditemukan.")
        return job_view(job, job["outcomes"]) if job else None

    @router.get("/screener")
    def screener(user_id: UUID | None = Depends(research_user)):
        service, universe, now = scans()
        try:
            job, rows = store.published(account_scope(service.scope, user_id))
            if job is None and user_id:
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

    @router.get("/eod/jobs/{job_id}")
    def eod_job(job_id: UUID, authorization: str | None = Header(default=None)):
        if not eod_enabled:
            raise HTTPException(404, "Auto EOD belum diaktifkan.")
        authorized(authorization, os.getenv("DESCHART_B3_EOD_TOKEN"))
        service, _, _ = scans()
        try:
            job = store.job(service.scope, job_id)
        except psycopg.Error:
            raise HTTPException(503, "Status Auto EOD belum dapat dibaca.") from None
        if not job or job["kind"] != "eod":
            raise HTTPException(404, "Pemindaian Auto EOD ini tidak ditemukan.")
        return job_view(job, job["outcomes"])

    @router.get("/eod")
    def eod_status(_user: UUID | None = Depends(research_user)):
        service, universe, now = scans()
        days = recent_sessions(now)
        try:
            history, completed = store.eod_status(service.scope)
        except psycopg.Error:
            raise HTTPException(503, "Riwayat Auto EOD belum dapat dibaca.") from None
        attempted = {job["session"] for job in history}
        return {
            "mode": universe.mode, "enabled": eod_enabled, "expected_session": days[0] if days else None,
            "missed_sessions": [day for day in days if day not in attempted] if eod_enabled else [],
            "last_completed_session": completed["session"] if completed else None,
            "last_successful_update": completed["published_at"] if completed else None,
            "history": [{**job, "label": JOB_LABELS[job["status"]]} for job in history],
        }

    return router
