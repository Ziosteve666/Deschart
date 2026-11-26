"""Real PostgreSQL tests. Use a disposable DB with the DESCHART migrations."""
from datetime import timedelta
import os
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.b3.analysis import Analysis
from app.b3.http import create_router
from app.b3.jobs import Coordinator
from app.b3.market import FixtureProvider
from app.b3.store import PostgresStore

MANUAL = {"Authorization": "Bearer " + "m" * 32}
EOD = {"Authorization": "Bearer " + "e" * 32}


@pytest.fixture
def runtime(monkeypatch):
    dsn = os.getenv("DESCHART_B3_TEST_DSN")
    if not dsn:
        pytest.skip("A disposable migrated PostgreSQL with verified TLS is required")
    monkeypatch.setenv("DESCHART_B3_SCAN_TOKEN", "m" * 32)
    monkeypatch.setenv("DESCHART_B3_EOD_TOKEN", "e" * 32)
    provider = FixtureProvider()
    provider.universe = provider.universe.model_copy(update={"source": "Test " + uuid4().hex})
    store = PostgresStore(dsn)
    svc = Coordinator(provider, store, 5, eod_enabled=True)
    app = FastAPI()
    app.include_router(create_router(provider, store, limit=5, test_fixture_eod=True))
    return provider, store, svc, app


def test_manual_http_and_durable_previous_results(runtime):
    provider, store, svc, app = runtime
    client = TestClient(app)
    assert client.get("/api/b3/scans/latest").json() is None
    assert client.post("/api/b3/scans").status_code == 401
    assert client.post("/api/b3/eod/trigger", headers=MANUAL).status_code == 401
    start = client.post("/api/b3/scans", headers=MANUAL)
    assert start.status_code == 202
    ident = start.json()["id"]
    status = client.get(f"/api/b3/scans/{ident}").json()
    assert status["status"] == "partial"
    assert status["counts"] == {"success": 3, "failed": 0, "skipped": 1, "unavailable": 1}
    assert client.post("/api/b3/scans", headers=MANUAL).status_code == 409

    results = client.get("/api/b3/screener").json()
    rows = {row["ticker"]: row for row in results["rows"]}
    assert rows["UATA"]["stochastic"]["confirmed"][0]["title"] == "Golden Cross"
    assert rows["UATB"]["stochastic"]["early_watch"][0]["title"] == "Early Watch"
    assert rows["UATC"]["stochastic"]["risk_warnings"][0]["title"] == "Death Cross"
    route = f'/api/b3/stocks/UATA?analysis_id={rows["UATA"]["analysis_id"]}'
    profile = client.get(route).json()
    assert profile["archived"] and profile["mode"] == "fixture"
    assert profile["provenance"]["snapshot_id"] == provider.history("UATA").snapshot_id
    assert profile["series"][-1]["k"] == profile["contracts"]["stochastic"]["items"][0]["k"]
    assert profile["markers"] == [{"date": profile["series"][-1]["date"], "label": "Golden Cross"}]
    assert client.get(route.replace("/UATA", "/UATB")).status_code == 404

    # Previous results survive a different job entering the queue.
    next_job = svc.enqueue("eod", provider.clock.date())
    assert client.get("/api/b3/screener").json()["job"]["id"] == ident
    assert client.get(f"/api/b3/eod/jobs/{next_job['id']}", headers=MANUAL).status_code == 401
    assert client.get(f"/api/b3/eod/jobs/{ident}", headers=EOD).status_code == 404
    assert client.get(f"/api/b3/eod/jobs/{next_job['id']}", headers=EOD).json()["kind"] == "eod"
    svc.work(svc.scope)
    assert store.job(svc.scope, next_job["id"])["status"] == "partial"
    assert client.get("/api/b3/eod").json()["last_completed_session"] is None


def test_concurrent_requests_and_restart_resume(runtime, monkeypatch):
    provider, store, svc, app = runtime
    day = provider.clock.date()
    with ThreadPoolExecutor(max_workers=6) as threads:
        jobs = list(threads.map(lambda _: svc.enqueue("manual", day), range(6)))
    assert len({job["id"] for job in jobs}) == 1
    with store.worker() as worker:
        job = store.pending(worker, svc.scope)
        data = provider.history("UATA")
        store.save(worker, job, "UATA", "success", None, Analysis().run(data, provider.clock), data)
        with store.worker() as concurrent:
            assert concurrent is None
    original = provider.history

    def remaining(ticker):
        assert ticker != "UATA"
        return original(ticker)

    monkeypatch.setattr(provider, "history", remaining)
    with TestClient(app) as client:
        assert client.get("/healthz").status_code == 404  # router mounted inside a bare test app
    assert store.job(svc.scope, job["id"])["status"] == "partial"
    assert len(store.job(svc.scope, job["id"])["outcomes"]) == 5


def test_eod_provisional_is_incomplete_and_retry_is_idempotent(runtime, monkeypatch):
    provider, store, svc, app = runtime
    provider.universe = provider.universe.model_copy(update={"symbols": ("UATA",), "unavailable": ()})
    original = provider.history
    final = original("UATA")
    provisional = final.snapshot.candles[-1].model_copy(update={"finality": "provisional"})
    record = final.model_copy(update={"snapshot": final.snapshot.model_copy(
        update={"candles": (*final.snapshot.candles[:-1], provisional)})})
    monkeypatch.setattr(provider, "history", lambda _: record)
    client = TestClient(app)
    current = provider.clock.date().isoformat()
    assert current in client.get("/api/b3/eod").json()["missed_sessions"]
    future = provider.clock.date() + timedelta(days=1)
    assert client.post(f"/api/b3/eod/trigger?session={future}", headers=EOD).status_code == 409
    done = client.post("/api/b3/eod/trigger", headers=EOD).json()
    ident = done["id"]
    incomplete = client.get(f"/api/b3/scans/{ident}").json()
    assert incomplete["status"] == "incomplete"
    assert incomplete["counts"]["unavailable"] == 1
    assert current not in client.get("/api/b3/eod").json()["missed_sessions"]
    assert client.get("/api/b3/screener").json()["job"] is None
    assert client.get("/api/b3/eod").json()["last_completed_session"] is None
    assert client.post("/api/b3/eod/trigger", headers=EOD).json()["id"] == ident
    with store.connection() as conn:
        conn.execute("update deschart_market.b3_job set finished_at=now()-interval '2 minutes' where id=%s", (ident,))
    monkeypatch.setattr(provider, "history", original)
    resubmitted = client.post("/api/b3/eod/trigger", headers=EOD).json()
    assert resubmitted["id"] == ident and resubmitted["attempt"] == 2
    assert client.get(f"/api/b3/scans/{ident}").json()["status"] == "complete"
    assert client.get("/api/b3/eod").json()["last_completed_session"] == str(provider.clock.date())
    repeat = client.post("/api/b3/eod/trigger", headers=EOD).json()
    assert repeat["id"] == ident and repeat["attempt"] == 2


def test_retry_only_failed_or_unavailable_tickers(runtime, monkeypatch):
    provider, store, svc, app = runtime
    original = provider.history
    client = TestClient(app)
    ident = client.post("/api/b3/scans", headers=MANUAL).json()["id"]
    assert client.post(f"/api/b3/scans/{ident}/retry", headers=MANUAL).status_code == 409
    with store.connection() as conn:
        conn.execute("update deschart_market.b3_job set finished_at=now()-interval '2 minutes' where id=%s", (ident,))
    seen = []

    def available(ticker):
        seen.append(ticker)
        data = original("UATA")
        return data.model_copy(update={"snapshot": data.snapshot.model_copy(update={"ticker": ticker})})

    monkeypatch.setattr(provider, "history", available)
    assert client.post(f"/api/b3/scans/{ident}/retry", headers=MANUAL).json()["attempt"] == 2
    assert seen == ["UATE"]
    assert client.get(f"/api/b3/scans/{ident}").json()["status"] == "complete"


def test_disabled_eod_does_not_resume_or_create_jobs(runtime):
    provider, store, enabled, _ = runtime
    queued = enabled.enqueue("eod", provider.clock.date())
    try:
        off = FastAPI()
        off.include_router(create_router(provider, store, limit=5))
        with TestClient(off) as client:
            status = client.get("/api/b3/eod").json()
            assert status["enabled"] is False and status["missed_sessions"] == []
            assert client.post("/api/b3/eod/trigger", headers=EOD).status_code == 404
            assert client.post("/api/b3/scans", headers=MANUAL).status_code == 409
        entry = store.job(enabled.scope, queued["id"])
        assert entry["status"] == "queued" and entry["started_at"] is None and not entry["outcomes"]
    finally:
        enabled.work(enabled.scope)
