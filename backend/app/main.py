"""Single HTTP listener for the compiled prototype and the versioned B1 API."""
import os
import re
import secrets
from datetime import datetime, timedelta, timezone
from pathlib import Path

from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.responses import FileResponse, PlainTextResponse
from fastapi.staticfiles import StaticFiles
from .b3.access import configure_uat, enabled
from .b4.accounts import Accounts
from .b7.database import Operations
from .b7.http import build_router
from .b3.http import create_router
from .idx.http import market_router
from .b3.store import PostgresStore
from .market_data.models import normalize
from .market_data.provider import configured_provider, universe, UNIVERSE_REVISION, InvalidSnapshot, Unavailable
from .versions import API_SCHEMA, ENGINE, ALGORITHM_CONFIG

DIST = Path(__file__).resolve().parents[2] / "dist"
SPA = re.compile(r"/(?:login|signup|forgot-password|reset-password|app|home|screener|corporate-actions|watchlist|account|membership(?:/checkout)?|headquarter|stocks/[a-z0-9_-]+)?/?", re.I)


def create_app(dist: Path = DIST, *, auth_transport=None, payment_transport=None) -> FastAPI:
    if not (dist / "index.html").is_file():
        raise RuntimeError("Build the React frontend with npm run build before startup")
    app = FastAPI(title="DESCHART", version=API_SCHEMA, docs_url=None, redoc_url=None, openapi_url=None)
    provider = configured_provider()
    symbols = frozenset(universe())
    assets = StaticFiles(directory=dist)

    @app.get("/healthz", response_class=PlainTextResponse)
    def healthz():
        return "ok"

    @app.get("/api/health")
    def health():
        return {"status": "ok"}

    release_sha = os.getenv("RENDER_GIT_COMMIT", "")
    if not re.fullmatch(r"[0-9a-f]{40}", release_sha):
        release_sha = None

    @app.get("/api/version")
    def version():
        result = {"api_schema": API_SCHEMA, "engine": ENGINE, "algorithm_config": ALGORITHM_CONFIG,
                  "engine_status": "legacy_unvalidated", "application_release": "B7"}
        if release_sha:
            result["git_sha"] = release_sha
        return result

    @app.get("/api/market-data/status")
    def status():
        return {"provider": "operator_file" if provider else "disabled", "market": "IDX",
                "universe_count": len(symbols), "universe_revision": UNIVERSE_REVISION,
                "universe_source": "Zio-Quant/data/daftar_saham.txt", "commercial_approval": "unverified"}

    @app.get("/api/market-data/history/{ticker}")
    def history(ticker: str, authorization: str | None = Header(default=None)):
        token = os.getenv("DESCHART_DIAGNOSTIC_TOKEN")
        if not provider or not token:
            raise HTTPException(404)
        if not secrets.compare_digest((authorization or "").encode(), ("Bearer " + token).encode()):
            raise HTTPException(401)
        try:
            symbol = normalize(ticker)
            if symbol not in symbols:
                raise HTTPException(404)
            snapshot = provider.history(symbol)
        except ValueError:
            raise HTTPException(422, "Invalid symbol") from None
        except Unavailable:
            raise HTTPException(404, "History unavailable") from None
        except InvalidSnapshot:
            raise HTTPException(502, "Invalid provider data") from None
        return {"snapshot_id": snapshot.snapshot_id, "snapshot": snapshot,
                "quality": snapshot.quality(datetime.now(timezone.utc), 55, timedelta(days=7))}

    accounts = operations = None
    if enabled("DESCHART_B4_ENABLED"):
        accounts = Accounts(auth_transport)
        dsn = os.getenv("DESCHART_B3_DATABASE_URL") or os.getenv("DESCHART_DATABASE_URL")
        operations = Operations(dsn, accounts.owner_id) if dsn else None
        app.include_router(accounts.router())
        app.include_router(build_router(accounts, operations, payment_transport=payment_transport))

        market_path = os.getenv("DESCHART_IDX_DATABASE")
        if market_path:
            if not dsn:
                raise RuntimeError("Market-wide scans require the existing Owner RSI configuration")
            app.include_router(market_router(market_path, accounts, PostgresStore(dsn).current_rsi_settings))

        @app.middleware("http")
        async def private_api(request, call_next):
            response = await call_next(request)
            if request.url.path.startswith(("/api/b3/", "/api/b4/", "/api/b7/", "/api/idx/")):
                response.headers["Cache-Control"] = "no-store"
            return response

    app.include_router(create_router(uat=configure_uat(app, account_auth=accounts is not None), accounts=accounts, operations=operations))

    @app.api_route("/{path:path}", methods=["GET", "HEAD"], include_in_schema=False)
    async def frontend(path: str, request: Request):
        if path == "api" or path.startswith("api/"):
            raise HTTPException(404)
        if SPA.fullmatch("/" + path):
            return FileResponse(dist / "index.html")
        return await assets.get_response(assets.get_path(request.scope), request.scope)

    return app
