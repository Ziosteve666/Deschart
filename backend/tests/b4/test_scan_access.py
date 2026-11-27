"""Exercise private B4 scans against a disposable migrated PostgreSQL."""
import os
from uuid import uuid4

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.b3.http import create_router
from app.b3.market import FixtureProvider
from app.b3.store import PostgresStore
from app.b4.accounts import Accounts


def test_research_and_scan_history_check_entitlement_and_owner(monkeypatch):
    dsn = os.getenv("DESCHART_B3_TEST_DSN")
    if not dsn:
        pytest.skip("A disposable migrated PostgreSQL with verified TLS is required")
    monkeypatch.setenv("DESCHART_SUPABASE_URL", "https://example.supabase.co")
    monkeypatch.setenv("DESCHART_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_testing")
    identities = {name: str(uuid4()) for name in ("first", "second", "free")}
    memberships = {name: identities[name] for name in ("first", "second")}

    def supabase(request):
        token = request.headers["authorization"].split(" ")[1]
        if token not in identities:
            return httpx.Response(401)
        if request.url.path == "/auth/v1/user":
            return httpx.Response(200, json={"id": identities[token]})
        assert request.url.path == "/rest/v1/b4_memberships"
        assert request.url.params["user_id"] == f"eq.{identities[token]}"
        rows = [{"user_id": memberships[token], "account_status": "ACTIVE",
                 "trial_started_at": "2024-01-01T00:00:00Z", "trial_ends_at": "2099-01-01T00:00:00Z"}] if token in memberships else []
        return httpx.Response(200, json=rows)

    def headers(name):
        return {"Authorization": f"Bearer {name}"}

    provider = FixtureProvider()
    provider.universe = provider.universe.model_copy(update={"source": "Test " + uuid4().hex})
    app = FastAPI()
    accounts = Accounts(httpx.MockTransport(supabase))
    app.include_router(accounts.router())
    store = PostgresStore(dsn)
    settings = {"period": 10, "version": 1}
    monkeypatch.setattr(store, "current_rsi_settings", lambda: settings.copy(), raising=False)
    app.include_router(create_router(provider, store, limit=5, accounts=accounts))
    with TestClient(app) as client:
        for path in ("/status", "/tickers?query=UAT", "/stocks/UATA", "/scans/latest", "/screener", "/screener/history", "/watchlist?symbols=UATA", "/corporate-actions", "/eod"):
            assert client.get(f"/api/b3{path}").status_code == 401
            assert client.get(f"/api/b3{path}", headers=headers("free")).status_code == 403
        lookup = client.get("/api/b3/tickers?query=uata.jk", headers=headers("first"))
        assert lookup.json() == {"mode": "fixture", "symbols": ["UATA"]}
        assert client.post("/api/b3/scans", headers=headers("free")).status_code == 403
        assert client.post("/api/b3/scans", headers={"X-Deschart-Scan-Token": "first"}).status_code == 401
        assert client.post("/api/b3/eod/trigger", headers=headers("first")).status_code == 404

        started = client.post("/api/b3/scans", headers=headers("first"))
        assert started.status_code == 202
        job_id = started.json()["id"]
        assert client.get(f"/api/b3/scans/{job_id}", headers=headers("first")).status_code == 200
        assert client.get(f"/api/b3/scans/{job_id}", headers=headers("second")).status_code == 404
        assert client.post(f"/api/b3/scans/{job_id}/retry", headers=headers("second")).status_code == 404
        assert client.get("/api/b3/scans/latest", headers=headers("second")).json() is None
        owned = client.get("/api/b3/screener", headers=headers("first")).json()
        assert owned["job"]["id"] == job_id
        assert client.get("/api/b3/screener", headers=headers("second")).json()["job"] is None
        saved = next(row["analysis_id"] for row in owned["rows"] if row["ticker"] == "UATA")
        assert client.get("/api/b3/screener/history", headers=headers("first")).json()[0]["id"] == job_id
        assert client.get("/api/b3/screener/history", headers=headers("second")).json() == []
        assert client.get(f"/api/b3/screener?job_id={job_id}", headers=headers("second")).status_code == 404
        archive_scan = client.get(f"/api/b3/screener?job_id={job_id}", headers=headers("first")).json()
        assert archive_scan["job"]["id"] == job_id
        assert archive_scan["rows"] == owned["rows"]
        summary = client.get("/api/b3/watchlist?symbols=UATA,BBCA", headers=headers("first")).json()
        assert summary["mode"] == "fixture"
        assert summary["rows"] == [{"ticker": "UATA", "analysis_id": saved, "close": 126.0,
                                    "previous_close": 125.0, "stochastic": "Golden Cross", "rsi": None}]
        assert client.get("/api/b3/watchlist?symbols=UATA", headers=headers("second")).json()["rows"] == []
        assert client.get("/api/b3/corporate-actions", headers=headers("first")).json()["status"] == "unavailable"
        settings.update(period=14, version=2)
        live_profile = client.get("/api/b3/stocks/UATA", headers=headers("first")).json()
        assert live_profile["rsi_period"] == 14
        assert live_profile["settings"]["rsi_owner_revision"] == 2
        archive_response = client.get(f"/api/b3/stocks/UATA?analysis_id={saved}", headers=headers("first"))
        assert archive_response.status_code == 200
        assert archive_response.json()["rsi_period"] == 10
        assert archive_response.json()["settings"]["rsi_owner_revision"] == 1
        assert client.get(f"/api/b3/stocks/UATA?analysis_id={saved}", headers=headers("second")).status_code == 404
