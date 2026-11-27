"""Same-origin B3 API. Read access is limited to an explicitly enabled dataset."""
import json
import logging
import os
import re
import secrets
from contextlib import asynccontextmanager
from datetime import date, datetime, timezone
from threading import BoundedSemaphore
from typing import Literal
from uuid import UUID

import psycopg
from fastapi import APIRouter, BackgroundTasks, Depends, Header, HTTPException, Query, Request
from pydantic import BaseModel, ConfigDict, ValidationError
from anyio import create_task_group, to_thread

from app.market_data.eod import MAX_PAGE, MAX_SYMBOLS, PublishedEodProvider
from app.market_data.models import normalize
from .access import enabled
from .analysis import VERSION, Analysis, reason_text
from .database import verify_database
from .jobs import JOB_LABELS, OUTCOME_LABELS, Coordinator, job_view, recent_sessions
from .market import FixtureProvider, ProviderFailure, Universe, configured_provider
from .store import JobConflict, PostgresStore
from app.b6.csv_source import MAX_BUNDLE, PersonalCsvProvider
from app.b7.database import audit
from app.b7.http import admin_identity, bounded_json
from app.b7.market import ImportedCsvProvider, import_bundle

LOG = logging.getLogger(__name__)

CONFLICTS = {
    "scan_cooldown": "Tunggu sekitar satu menit sebelum memulai pemindaian berikutnya.",
    "retry_unavailable": "Pemindaian ini tidak dapat diulang untuk sesi sekarang.",
    "paused_eod": "Auto EOD sedang nonaktif dan masih memiliki pekerjaan tertunda.",
    "active_other_source": "Pemindaian lain masih berjalan. Coba lagi setelah selesai.",
    "personal_archive_full": "Arsip CSV privat sudah mencapai batas penyimpanan. Hubungi operator.",
    "scan_capacity": "Daftar saham melebihi kapasitas pemindaian yang disetujui.",
}


def authorized(header: str | None, token: str | None):
    if not token or len(token) < 24:
        raise HTTPException(503, "Akses pemindaian belum disiapkan.")
    if not secrets.compare_digest((header or "").encode(), ("Bearer " + token).encode()):
        raise HTTPException(401, "Kode akses pemindaian tidak cocok.")


class EodControl(BaseModel):
    model_config = ConfigDict(extra="forbid")
    paused: bool


def create_router(provider=None, store=None, *, limit=None, uat=False, test_fixture_eod=False, accounts=None, operations=None) -> APIRouter:
    provider = configured_provider(operations) if provider is None else provider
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
    personal_csv = isinstance(provider, PersonalCsvProvider)
    published_eod = isinstance(provider, PublishedEodProvider)
    if published_eod and (eod_enabled or os.getenv("DESCHART_PROVIDER", "disabled") != "disabled"):
        raise ValueError("Published EOD requires the published snapshot only, with B3 Auto EOD and legacy data disabled")
    if eod_enabled and (provider is None or isinstance(provider, FixtureProvider) or personal_csv):
        raise ValueError("Auto EOD requires a licensed provider")
    if personal_csv and (accounts is None or accounts.owner_id is None):
        raise ValueError("Personal CSV requires a configured owner and Supabase account verification")
    if personal_csv and os.getenv("DESCHART_PROVIDER", "disabled") != "disabled":
        raise ValueError("Personal CSV requires the legacy provider to be disabled")
    if provider is not None and getattr(provider, "approval", None) and not accounts:
        raise ValueError("Licensed B5 data requires B4 account entitlement")
    if personal_csv and os.getenv("RENDER") == "true" and store is None:
        raise ValueError("Hosted Personal CSV requires verified PostgreSQL storage")
    if eod_enabled and getattr(provider, "approval", None) and not enabled("DESCHART_B5_EOD_READY"):
        raise ValueError("B5 Auto EOD requires explicit readiness approval")
    if eod_enabled:
        eod_token = os.getenv("DESCHART_B3_EOD_TOKEN", "")
        if not dsn or len(eod_token) < 24 or eod_token == os.getenv("DESCHART_B3_SCAN_TOKEN"):
            raise ValueError("Auto EOD requires its own secret and a database connection")
    if test_fixture_eod and (uat or not isinstance(provider, FixtureProvider)):
        raise ValueError("Fixture Auto EOD override is for isolated fixture tests")
    eod_enabled = eod_enabled or test_fixture_eod
    def eod_allowed():
        if not eod_enabled:
            return False
        if operations:
            with operations.connection() as conn:
                record = conn.execute("select paused from eod_control").fetchone()
                return bool(record and not record["paused"])
        return True

    coordinator = Coordinator(provider, store, limit, eod_enabled=eod_enabled,
                              owner_settings=accounts is not None, full_universe=accounts is not None,
                              eod_allowed=eod_allowed) if provider and store else None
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
                    elif eod_allowed():
                        coordinator.work(coordinator.scope)
                else:
                    coordinator.work(coordinator.scope, startup=True)
        except (ProviderFailure, HTTPException, psycopg.Error) as exc:
            LOG.warning("DESCHART scan recovery deferred (%s)", type(exc).__name__)

    @asynccontextmanager
    async def lifespan(_app):
        if os.getenv("RENDER") == "true" and accounts:
            if not operations:
                raise RuntimeError("B7 requires the dedicated TLS database login on Render")
            await to_thread.run_sync(operations.verify_schema)
        if uat or (personal_csv and os.getenv("RENDER") == "true"):
            await to_thread.run_sync(verify_database, dsn)
            if accounts and not await to_thread.run_sync(store.current_rsi_settings):
                raise RuntimeError("B4 requires an initial RSI revision")
        async with create_task_group() as group:
            if coordinator:
                group.start_soon(to_thread.run_sync, resume_on_startup)
            yield

    router = APIRouter(prefix="/api/b3", lifespan=lifespan)

    def research_user(authorization: str | None = Header(default=None)) -> UUID | None:
        if personal_csv:
            return accounts.owner_research(authorization)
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

    def eligible_sessions(universe, now):
        return recent_sessions(now, calendar=universe.feed.calendar if universe.feed else None)

    def capacity_notice(universe):
        if (accounts or universe.feed) and len(universe.scan_symbols) > limit:
            return CONFLICTS["scan_capacity"]
        return None

    def scans():
        universe, now = data_source()
        if coordinator is None:
            raise HTTPException(503, "Penyimpanan pemindaian belum tersambung.")
        return coordinator, universe, now

    @router.get("/status")
    def status(_user: UUID | None = Depends(research_user)):
        snapshot = None
        if published_eod:
            now = datetime.now(timezone.utc)
            try:
                publication = provider.release()
            except ProviderFailure as exc:
                raise HTTPException(503, reason_text(str(exc))) from None
            snapshot = {**publication.coverage.model_dump(mode="json"), "freshness": publication.freshness(now)}
            universe = publication.universe
        else:
            universe, now = data_source()
        sessions = eligible_sessions(universe, now)
        return {
            **({"eod_snapshot": snapshot} if snapshot is not None else {}),
            "mode": universe.mode, "source": universe.source, "revision": universe.revision,
            "updated_at": universe.updated_at, "permission": universe.permission,
            "supported_count": len(universe.symbols), "unavailable": universe.unavailable,
            "gaps": universe.gaps, "scan_limit": limit, "scan_count": len(universe.scan_symbols),
            "scan_available": coordinator is not None and not capacity_notice(universe) and bool(sessions)
                              and (not snapshot or snapshot["freshness"] == "current"),
            "scan_notice": capacity_notice(universe) or (
                None if sessions else "Kalender sesi BEI belum dapat dikonfirmasi."
            ),
            "calendar_revision": universe.feed.calendar.revision if universe.feed else None,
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
                saved = store.profile(account_scope(universe.scope, user_id), symbol, analysis_id)
                if saved is None and user_id:
                    saved = store.profile(universe.scope, symbol, analysis_id)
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
            data = (provider.history(symbol, expected_universe=universe) if published_eod else provider.history(symbol))
            at = provider.clock if isinstance(provider, FixtureProvider) else datetime.now(timezone.utc)
            if not data.matches(universe, symbol):
                raise ProviderFailure("invalid_snapshot")
            return {**analysis.run(data, at, calendar=universe.feed.calendar if universe.feed else None,
                                  historical_prices=personal_csv or published_eod),
                    "mode": universe.mode, "archived": False}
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

    def authorize_eod(authorization):
        if not eod_enabled:
            raise HTTPException(404, "Auto EOD belum diaktifkan.")
        authorized(authorization, os.getenv("DESCHART_B3_EOD_TOKEN"))
        if not eod_allowed():
            raise HTTPException(404, "Auto EOD sedang dijeda.")

    def submit(kind, background, authorization, session, retry=None, user_id=None):
        manual_token = os.getenv("DESCHART_B3_SCAN_TOKEN")
        eod_token = os.getenv("DESCHART_B3_EOD_TOKEN")
        if kind == "eod" and not eod_enabled:
            raise HTTPException(404, "Auto EOD belum diaktifkan.")
        if not (kind == "manual" and user_id):
            if manual_token and eod_token and secrets.compare_digest(manual_token.encode(), eod_token.encode()):
                raise HTTPException(503, "Akses Manual Scan dan Auto EOD belum disiapkan terpisah.")
            if kind == "eod":
                authorize_eod(authorization)
            else:
                authorized(authorization, manual_token)
        service, universe, now = scans()
        days = eligible_sessions(universe, now)
        if published_eod:
            try:
                publication = provider.release()
                if publication.universe != universe or publication.freshness(now) != "current":
                    raise ProviderFailure("session_incomplete")
            except ProviderFailure as exc:
                raise HTTPException(409, reason_text(str(exc))) from None
            days = days[:1]
        if not days or (session is not None and session not in days):
            raise HTTPException(409, "Sesi belum siap atau di luar riwayat pemindaian otomatis.")
        try:
            scope = account_scope(universe.scope, user_id)
            if retry:
                original = store.job(scope, retry)
                if original is None:
                    raise HTTPException(404, "Pemindaian ini tidak ditemukan.")
                session = original["session"]
                if session not in days or (published_eod and Universe.model_validate(original["universe"]) != universe):
                    raise JobConflict("retry_unavailable")
            job = service.enqueue(kind, session or days[0], retry=retry, scope=scope, universe=universe)
            if job["status"] in ("queued", "running"):
                background.add_task(service.work, job["scope"])
            return job_view(job, job.get("outcomes", ()))
        except JobConflict as exc:
            raise HTTPException(409, CONFLICTS[str(exc)]) from None
        except ProviderFailure as exc:
            raise HTTPException(503, reason_text(str(exc))) from None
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
    def scan_status(background: BackgroundTasks, job_id: UUID | None = None,
                    user_id: UUID | None = Depends(research_user)):
        service, universe, _ = scans()
        try:
            job = store.job(account_scope(universe.scope, user_id), job_id)
        except psycopg.Error:
            raise HTTPException(503, "Status pemindaian belum dapat dibaca.") from None
        if job is None and job_id:
            raise HTTPException(404, "Pemindaian ini tidak ditemukan.")
        if job and user_id and job["status"] in ("queued", "running"):
            background.add_task(service.work, job["scope"], recovery=True)
        return job_view(job, job["outcomes"]) if job else None

    def publication_scopes(universe, user_id):
        shared = universe.scope
        return account_scope(shared, user_id), shared if user_id else None

    def is_current(job, universe, now):
        days = eligible_sessions(universe, now)
        feed = job["universe"].get("feed") if job else None
        calendar_revision = feed["calendar"]["revision"] if feed else None
        return bool(job and days and job["session"] == days[0] and job["universe"]["revision"] == universe.revision
                    and (not published_eod or Universe.model_validate(job["universe"]) == universe)
                    and calendar_revision == (universe.feed.calendar.revision if universe.feed else None))

    @router.get("/screener")
    def screener(job_id: UUID | None = None, offset: int = Query(default=0, ge=0, le=MAX_SYMBOLS),
                 limit: int = Query(default=MAX_PAGE, ge=1, le=MAX_PAGE),
                 ticker: str = Query(default="", pattern=r"^[A-Z0-9]{0,6}$"),
                 release: str | None = Query(default=None, pattern=r"^[0-9a-f]{64}$"),
                 indicator: Literal["stochastic", "rsi"] = "stochastic",
                 group: Literal["confirmed", "early_watch", "watch", "risk_warnings", "developing",
                                "developing_risk_warnings", "history"] | None = None,
                 user_id: UUID | None = Depends(research_user)):
        if published_eod and job_id is None:
            now = datetime.now(timezone.utc)
            try:
                publication, rows, has_more = provider.page(offset=offset, limit=limit, ticker=ticker,
                                                             expected_release=release, at=now,
                                                             indicator=indicator, group=group)
                freshness = publication.freshness(now)
                if freshness == "current":
                    if not coordinator:
                        raise HTTPException(503, "Konfigurasi RSI belum tersambung.")
                    if publication.analysis_version != VERSION or publication.settings != coordinator.analysis().config:
                        freshness, rows, has_more = "settings_changed", [], False
            except ProviderFailure as exc:
                if str(exc) == "release_changed":
                    raise HTTPException(409, "Data EOD telah diperbarui. Muat ulang dari halaman pertama.") from None
                raise HTTPException(503, reason_text(str(exc))) from None
            except (psycopg.Error, RuntimeError, ValidationError):
                raise HTTPException(503, "Konfigurasi RSI belum dapat dibaca.") from None
            for row in rows:
                reason = row.pop("reason")
                row["notice"] = reason_text(reason) if reason else None
                row["label"] = OUTCOME_LABELS[row["status"]]
            return {
                "mode": publication.universe.mode, "source": publication.universe.source,
                "current": freshness == "current", "job": None, "rows": rows,
                "eod_snapshot": {**publication.coverage.model_dump(mode="json"), "freshness": freshness,
                                 "rsi_period": publication.settings["rsi"]["period"]},
                "pagination": {"offset": offset, "next_offset": offset + limit if has_more else None},
            }
        _, universe, now = scans()
        scope, shared = publication_scopes(universe, user_id)
        try:
            job, rows = store.published(scope, shared=shared, job_id=job_id)
        except psycopg.Error:
            raise HTTPException(503, "Hasil pemindaian belum dapat dibaca.") from None
        if job_id and not job:
            raise HTTPException(404, "Arsip pemindaian belum tersedia.")
        published_job = job_view(job, rows) if job else None
        for row in rows:
            reason = row.pop("reason")
            row["notice"] = reason_text(reason) if reason else None
            row["label"] = OUTCOME_LABELS[row["status"]]
        return {"mode": universe.mode, "source": universe.source, "current": is_current(job, universe, now),
                "job": published_job, "rows": rows}

    @router.get("/screener/history")
    def scan_history(user_id: UUID | None = Depends(research_user)):
        _, universe, _ = scans()
        try:
            rows = store.publication_history(*publication_scopes(universe, user_id))
        except psycopg.Error:
            raise HTTPException(503, "Arsip pemindaian belum dapat dibaca.") from None
        return [{**row, "label": JOB_LABELS[row["status"]]} for row in rows]

    @router.get("/watchlist")
    def watchlist(symbols: str = Query(max_length=1400), user_id: UUID | None = Depends(research_user)):
        _, universe, now = scans()
        try:
            tickers = list(dict.fromkeys(normalize(item) for item in symbols.split(",")))
        except ValueError:
            raise HTTPException(422, "Daftar kode saham belum valid.") from None
        if len(tickers) > 200:
            raise HTTPException(422, "Maksimal 200 saham per Watchlist.")
        try:
            job, rows = store.watchlist(*publication_scopes(universe, user_id), tickers)
        except psycopg.Error:
            raise HTTPException(503, "Ringkasan Watchlist belum dapat dimuat.") from None
        return {"mode": universe.mode, "current": is_current(job, universe, now),
                "session": job["session"] if job else None, "rows": rows}

    @router.get("/corporate-actions")
    def corporate_actions(offset: int = Query(default=0, ge=0, le=2000),
                          revision: str | None = Query(default=None, max_length=160),
                          _user: UUID | None = Depends(research_user)):
        if provider is None:
            return {"status": "unavailable"}
        universe, now = data_source()
        try:
            batch = provider.corporate_actions()
        except ProviderFailure as exc:
            code = str(exc)
            if code == "corporate_actions_unavailable":
                return {"status": "unavailable"}
            if code == "provider_rate_limited":
                delay = getattr(provider, "retry_after_seconds", 60)
                raise HTTPException(429, reason_text(code), headers={"Retry-After": str(delay)}) from None
            raise HTTPException(503, reason_text(code)) from None
        if (batch.source != universe.source or batch.universe_revision != universe.revision
                or universe.feed is None or batch.dataset != universe.feed.dataset):
            return {"status": "unavailable"}
        if revision and revision != batch.revision:
            raise HTTPException(409, "Publikasi agenda telah berubah. Muat ulang dari halaman pertama.")
        events = sorted(batch.events, key=lambda event: (event.effective_date, event.id), reverse=True)
        end = offset + 30
        return {"status": "available", "source": batch.source, "revision": batch.revision,
                "published_at": batch.published_at, "stale": (now - batch.published_at).days >= 7,
                "events": events[offset:end], "next_offset": end if end < len(events) else None}

    @router.get("/eod/jobs/{job_id}")
    def eod_job(job_id: UUID, background: BackgroundTasks, authorization: str | None = Header(default=None)):
        authorize_eod(authorization)
        service, universe, _ = scans()
        try:
            job = store.job(universe.scope, job_id)
        except psycopg.Error:
            raise HTTPException(503, "Status Auto EOD belum dapat dibaca.") from None
        if not job or job["kind"] != "eod":
            raise HTTPException(404, "Pemindaian Auto EOD ini tidak ditemukan.")
        if job["status"] in ("queued", "running"):
            background.add_task(service.work, job["scope"], recovery=True)
        return job_view(job, job["outcomes"])

    @router.get("/eod/plan")
    def eod_plan(authorization: str | None = Header(default=None)):
        authorize_eod(authorization)
        _, universe, now = scans()
        days = eligible_sessions(universe, now)
        if not days:
            return {"current": None, "catch_up": None}
        try:
            history, _ = store.eod_status(universe.scope)
        except psycopg.Error:
            raise HTTPException(503, "Riwayat Auto EOD belum dapat dibaca.") from None
        runs = {job["session"]: job for job in history}
        catch_up = next((day for day in days[1:] if day not in runs or (
            runs[day]["status"] != "complete" and runs[day]["attempt"] < 3
            and runs[day]["universe_revision"] == universe.revision
        )), None)
        return {"current": days[0], "catch_up": catch_up if universe.feed else None}

    def eod_report(universe, days, *, details=False):
        effective = eod_allowed()
        try:
            history, completed = store.eod_status(universe.scope)
        except psycopg.Error:
            raise HTTPException(503, "Riwayat Auto EOD belum dapat dibaca.") from None
        attempted = {job["session"] for job in history}
        return {
            "mode": universe.mode, "enabled": effective, "expected_session": days[0] if days else None,
            "missed_sessions": [day for day in days if day not in attempted] if effective else [],
            "incomplete_sessions": [job["session"] for job in history
                                    if job["session"] in days and job["status"] in ("partial", "incomplete", "failed")],
            "last_completed_session": completed["session"] if completed else None,
            "last_successful_update": completed["published_at"] if completed else None,
            "history": [{**job, "label": JOB_LABELS[job["status"]],
                         "outcomes": job_view(job_details, job_details["outcomes"])["outcomes"] if job_details else []}
                        for job in history[:4] if (job_details := store.job(universe.scope, job["id"]))]
                       if details else [{**job, "label": JOB_LABELS[job["status"]]} for job in history],
        }

    @router.get("/eod")
    def eod_status(_user: UUID | None = Depends(research_user)):
        _, universe, now = scans()
        return eod_report(universe, eligible_sessions(universe, now))

    if accounts and operations:
        def admin(authorization: str | None = Header(default=None)):
            return admin_identity(accounts, authorization)

        @router.get("/admin/operations")
        def operations_status(actor=Depends(admin)):
            with operations.connection() as conn:
                operations.require_admin(conn, actor)
                csv_record = conn.execute("select imported_at from csv_bundles where user_id=%s", (actor,)).fetchone()
            can_import = isinstance(provider, ImportedCsvProvider) and actor == operations.owner_id
            result = {
                "source": None, "mode": "personal_csv" if personal_csv else os.getenv("DESCHART_B3_PROVIDER", "disabled"),
                "notice": None, "can_import": can_import, "scan_limit": limit, "manual": None,
                "eod_configured": eod_enabled, "eod": {"enabled": False, "history": []},
                "eod_notice": ("Penjadwal eksternal harus dikonfigurasi secara terpisah." if eod_enabled
                               else "Auto EOD nonaktif. Diperlukan sumber berlisensi, candle final, dan verifikasi hosted."),
                "last_import": csv_record["imported_at"] if csv_record else None,
            }
            if personal_csv and not can_import:
                result["notice"] = "Sumber CSV privat hanya tersedia untuk pemilik."
                return result
            try:
                universe, now = data_source()
            except HTTPException as exc:
                result["notice"] = exc.detail
                return result
            days = eligible_sessions(universe, now)
            result.update(source=universe.source, mode=universe.mode, updated_at=universe.updated_at,
                          revision=universe.revision, symbols=len(universe.symbols), scan_notice=capacity_notice(universe),
                          expected_session=days[0] if days else None, gaps=universe.gaps)
            if personal_csv:
                result.update(provider.coverage())
            if store:
                try:
                    last = store.job(account_scope(universe.scope, actor))
                    result["manual"] = job_view(last, last["outcomes"]) if last else None
                    result["eod"] = eod_report(universe, days, details=True)
                except psycopg.Error:
                    raise HTTPException(503, "Riwayat operasi pemindaian belum dapat dibaca.") from None
            return result

        @router.put("/admin/eod")
        def change_eod(body: EodControl, actor=Depends(admin)):
            with operations.connection() as conn:
                operations.require_admin(conn, actor)
                if not body.paused and not eod_enabled:
                    raise HTTPException(409, "Auto EOD belum memenuhi syarat runtime.")
                previous = conn.execute("select paused from eod_control for update").fetchone()
                row = conn.execute("update eod_control set paused=%s,updated_at=now() returning paused,updated_at",
                                   (body.paused,)).fetchone()
                if previous["paused"] != row["paused"]:
                    audit(conn, actor, "scan.eod_control", "Auto EOD", before=previous, after=row)
            return {"enabled": eod_allowed(), **row}

        @router.post("/admin/csv", status_code=201)
        async def upload_csv(request: Request, actor=Depends(admin)):
            with operations.connection() as conn:
                operations.require_admin(conn, actor)
            if not isinstance(provider, ImportedCsvProvider):
                raise HTTPException(409, "Aktifkan sumber CSV privat di server untuk mengimpor data.")
            if actor != operations.owner_id:
                raise HTTPException(403, "Impor CSV hanya tersedia untuk pemilik terverifikasi.")
            contents = await bounded_json(request, MAX_BUNDLE)
            if contents.get("permission_confirmed") is not True or not isinstance(contents.get("bundle"), dict):
                raise HTTPException(422, "Konfirmasi hak penggunaan dan metadata CSV diperlukan.")
            try:
                raw = json.dumps(contents["bundle"], ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()
            except (ValueError, UnicodeError, RecursionError):
                raise HTTPException(422, "Format data belum valid.") from None
            return await to_thread.run_sync(import_bundle, provider, raw, actor, limit)

    return router
