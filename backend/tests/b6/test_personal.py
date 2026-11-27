import json
from datetime import datetime
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

from app.b3.analysis import Analysis
from app.b3.http import create_router
from app.b3.market import ProviderFailure, configured_provider
from app.engines.calendar import previous_trading_day
from app.main import create_app
from app.market_data.models import JAKARTA

OWNER = "65399b7c-804e-4420-a744-609c16a1c418"
MEMBER = "56612f1f-4209-4ecd-b5fa-421a99ce2f9f"
AT = datetime(2026, 11, 26, 19, tzinfo=JAKARTA)
HEAD = "Date,Open,High,Low,Close,Adj Close,Volume"


@pytest.fixture
def bundle(tmp_path, monkeypatch):
    days = [AT.date()]
    for _ in range(79):
        days.append(previous_trading_day(days[-1]))
    csv = HEAD + "\n" + "".join(f"{day},120,140,100,125,110,20000000\n" for day in days)
    payload = {
        "source": "yahoo_csv", "currency": "IDR", "volume_unit": "shares",
        "timezone": "Asia/Jakarta", "adjustment": "split", "acquired_at": AT.isoformat(),
        "final_through": AT.date().isoformat(), "symbols": {"BBCA.JK": csv},
    }
    path = tmp_path / "personal.json"
    path.write_text(json.dumps(payload))
    monkeypatch.setenv("DESCHART_B3_PROVIDER", "personal_csv")
    monkeypatch.setenv("DESCHART_B6_CSV_BUNDLE", str(path))
    return path, payload


def test_csv_import_separates_adjusted_close_from_ohlcv(bundle):
    provider = configured_provider()
    data = provider.history(" bbca.jk ")
    assert data.snapshot.ticker == "BBCA"
    assert data.snapshot.adjustment == "split"
    assert data.snapshot.candles[-1].close == 125
    assert data.snapshot.candles[-1].volume == 20_000_000
    assert data.snapshot.candles[-1].traded_value_idr is None
    assert data.published_at is None
    assert data.reference is None
    assert data.matches(provider.universe, "BBCA")
    result = Analysis().run(data, AT)
    assert result["series"] and result["provenance"]["published_at"] is None
    assert result["contracts"]["stochastic"]["reasons"] == ["missing_traded_value"]
    assert result["contracts"]["rsi"]["reasons"] == ["missing_traded_value"]
    assert not any("entry" in row for row in result["views"]["planner"]["scenarios"])
    with pytest.raises(ProviderFailure, match="unsupported"):
        provider.history("TLKM.JK")
    with pytest.raises(ProviderFailure, match="corporate_actions_unavailable"):
        provider.corporate_actions()


@pytest.mark.parametrize("wrong", [
    {"currency": "USD"}, {"volume_unit": "lots"}, {"timezone": "UTC"}, {"adjustment": "raw"},
    {"final_through": "2026-11-29"}, {"acquired_at": "2026-11-26T12:00:00+07:00"},
])
def test_rejects_unverified_metadata(bundle, wrong):
    path, payload = bundle
    path.write_text(json.dumps(payload | wrong))
    with pytest.raises(ProviderFailure, match="universe_unavailable"):
        configured_provider().universe


@pytest.mark.parametrize("bad", [
    "2026-11-26,120,140,100,125,110,100\n",  # duplicate
    "2026-11-27,120,140,100,125,110,100\n",  # beyond attested final session
    "2026-11-21,120,140,100,125,110,100\n",  # weekend
    "2026-11-26,120,140,100,,110,100\n",  # incomplete
])
def test_rejects_incomplete_and_duplicate_csv(bundle, bad):
    path, payload = bundle
    payload["symbols"]["BBCA.JK"] += bad
    path.write_text(json.dumps(payload))
    with pytest.raises(ProviderFailure, match="invalid_snapshot"):
        configured_provider().history("BBCA")


def test_owner_is_verified_and_personal_feed_is_private(bundle, monkeypatch, tmp_path: Path):
    (tmp_path / "index.html").write_text("<html></html>")
    monkeypatch.setenv("DESCHART_B4_ENABLED", "1")
    monkeypatch.setenv("DESCHART_SUPABASE_URL", "https://example.supabase.co")
    monkeypatch.setenv("DESCHART_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_testing")
    monkeypatch.setenv("DESCHART_B6_OWNER_ID", OWNER)

    def supabase(request):
        name = request.headers["authorization"].split()[-1]
        identity = MEMBER if name == "member" else OWNER
        if request.url.path == "/auth/v1/user":
            return httpx.Response(200, json={"id": identity, "email_confirmed_at":
                                             None if name == "unverified" else AT.isoformat()})
        return httpx.Response(200, json=[{"user_id": identity, "is_admin": identity == OWNER}])

    with TestClient(create_app(tmp_path, auth_transport=httpx.MockTransport(supabase))) as client:
        def get(path, token):
            return client.get(path, headers={"Authorization": f"Bearer {token}"})

        assert client.get("/api/b3/tickers").status_code == 401
        assert get("/api/b4/membership", "owner").json()["state"] == "OWNER_ACTIVE"
        assert get("/api/b4/membership", "unverified").json()["is_admin"] is False
        assert get("/api/b3/tickers", "unverified").status_code == 403
        assert get("/api/b3/tickers", "member").status_code == 403
        assert get("/api/b3/tickers?query=bbca.jk", "owner").json()["symbols"] == ["BBCA"]
        assert client.post("/api/b3/eod/trigger").status_code == 404


def test_csv_mode_requires_owner_and_blocks_scheduling(bundle, monkeypatch):
    with pytest.raises(ValueError, match="owner"):
        create_router()
    monkeypatch.setenv("DESCHART_B3_EOD_ENABLED", "1")
    with pytest.raises(ValueError, match="licensed"):
        create_router()


def test_missing_sessions_and_stale_data_are_explicit(bundle):
    path, payload = bundle
    provider = configured_provider()
    assert Analysis().run(provider.history("BBCA"), AT.replace(day=27))["contracts"]["rsi"]["reasons"] == ["stale"]
    csv = payload["symbols"]["BBCA.JK"].splitlines()
    payload["symbols"]["BBCA.JK"] = "\n".join(csv[:2] + csv[3:])
    path.write_text(json.dumps(payload))
    with pytest.raises(ProviderFailure, match="session_gap"):
        provider.history("BBCA")


def test_personal_scans_reuse_same_session_revision_and_settings(bundle):
    import os
    from uuid import uuid4

    from app.b3.jobs import Coordinator
    from app.b3.store import PostgresStore

    dsn = os.getenv("DESCHART_B3_TEST_DSN")
    if not dsn:
        pytest.skip("A disposable migrated PostgreSQL with verified TLS is required")
    provider = configured_provider()
    store = PostgresStore(dsn)
    coordinator = Coordinator(provider, store, 5)
    coordinator.now = lambda: AT
    scope = f"b4-account:{uuid4()}:{provider.universe.scope}"
    job = coordinator.enqueue("manual", AT.date(), scope=scope)
    coordinator.work(scope)
    duplicate = coordinator.enqueue("manual", AT.date(), scope=scope)
    assert duplicate["id"] == job["id"]
    assert duplicate["status"] == "incomplete"
    assert duplicate["outcomes"][0]["ticker"] == "BBCA"
    assert duplicate["outcomes"][0]["reason"] == "missing_traded_value"


def test_owner_provisioning_is_confirmed_specific_and_idempotent():
    import os

    import psycopg

    from tools.provision_owner import provision

    dsn = os.getenv("DESCHART_B6_TEST_ADMIN_DSN")
    if not dsn:
        pytest.skip("A disposable migrated PostgreSQL with an admin connection is required")
    with psycopg.connect(dsn) as connection:
        try:
            connection.execute("insert into auth.users (id,email) values (%s,%s)", (OWNER, "owner@example.invalid"))
            with pytest.raises(ValueError, match="confirmed Supabase user"):
                provision(connection, OWNER, "owner@example.invalid")
            connection.execute("update auth.users set email_confirmed_at=now() where id=%s", (OWNER,))
            with pytest.raises(ValueError, match="confirmed Supabase user"):
                provision(connection, OWNER, "other@example.invalid")
            provision(connection, OWNER, "owner@example.invalid")
            first = connection.execute("select * from public.b4_memberships where user_id=%s", (OWNER,)).fetchone()
            provision(connection, OWNER, "owner@example.invalid")
            assert connection.execute(
                "select * from public.b4_memberships where user_id=%s", (OWNER,),
            ).fetchone() == first
            connection.execute("update public.b4_memberships set account_status='SUSPENDED' where user_id=%s", (OWNER,))
            with pytest.raises(ValueError, match="suspended"):
                provision(connection, OWNER, "owner@example.invalid")
            provision(connection, OWNER, None, revoke=True)
            assert connection.execute(
                "select is_admin from public.b4_memberships where user_id=%s", (OWNER,),
            ).fetchone() == (False,)
        finally:
            connection.rollback()


def test_expired_auth_bearer_maps_to_unauthenticated(monkeypatch, tmp_path):
    (tmp_path / "index.html").write_text("<html></html>")
    monkeypatch.setenv("DESCHART_B4_ENABLED", "1")
    monkeypatch.setenv("DESCHART_SUPABASE_URL", "https://example.supabase.co")
    monkeypatch.setenv("DESCHART_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_testing")

    def supabase(request):
        assert request.url.path == "/auth/v1/user"
        code = "bad_jwt" if request.headers["authorization"] == "Bearer expired" else "user_banned"
        return httpx.Response(403, json={"error_code": code})

    with TestClient(create_app(tmp_path, auth_transport=httpx.MockTransport(supabase))) as client:
        expired = client.get("/api/b4/session", headers={"Authorization": "Bearer expired"})
        banned = client.get("/api/b4/session", headers={"Authorization": "Bearer banned"})
        assert expired.status_code == 401
        assert banned.status_code == 403
