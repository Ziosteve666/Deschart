from pathlib import Path

import httpx
from fastapi.testclient import TestClient

from app.main import create_app


def test_b4_verifies_bearer_with_supabase_and_disables_caching(monkeypatch, tmp_path: Path):
    (tmp_path / "index.html").write_text("<html></html>")
    monkeypatch.setenv("DESCHART_B4_ENABLED", "1")
    monkeypatch.setenv("DESCHART_SUPABASE_URL", "https://example.supabase.co")
    monkeypatch.setenv("DESCHART_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_testing")

    def auth_server(request):
        assert request.url == "https://example.supabase.co/auth/v1/user"
        assert request.headers["apikey"] == "sb_publishable_testing"
        if request.headers["authorization"] == "Bearer valid":
            return httpx.Response(200, json={"id": "65399b7c-804e-4420-a744-609c16a1c418"})
        return httpx.Response(401)

    with TestClient(create_app(tmp_path, auth_transport=httpx.MockTransport(auth_server))) as client:
        assert client.get("/api/b4/session").status_code == 401
        assert client.get("/api/b4/session", headers={"Authorization": "Bearer forged"}).status_code == 401
        response = client.get("/api/b4/session", headers={"Authorization": "Bearer valid"})
        assert response.json() == {"user_id": "65399b7c-804e-4420-a744-609c16a1c418"}
        assert response.headers["cache-control"] == "no-store"


def test_membership_uses_database_expiry_and_suspension(monkeypatch, tmp_path: Path):
    (tmp_path / "index.html").write_text("<html></html>")
    monkeypatch.setenv("DESCHART_B4_ENABLED", "1")
    monkeypatch.setenv("DESCHART_SUPABASE_URL", "https://example.supabase.co")
    monkeypatch.setenv("DESCHART_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_testing")
    user_id = "65399b7c-804e-4420-a744-609c16a1c418"
    rows = []

    def supabase(request):
        if request.url.path == "/auth/v1/user":
            return httpx.Response(200, json={"id": user_id})
        assert request.url.path == "/rest/v1/b4_memberships"
        assert request.url.params["user_id"] == f"eq.{user_id}"
        return httpx.Response(200, json=rows)

    with TestClient(create_app(tmp_path, auth_transport=httpx.MockTransport(supabase))) as client:
        def membership():
            response = client.get("/api/b4/membership", headers={"Authorization": "Bearer verified"})
            assert response.status_code == 200
            return response.json()

        assert membership()["state"] == "FREE"
        rows.append({"user_id": user_id, "account_status": "ACTIVE", "is_admin": False,
                     "trial_started_at": "2024-01-01T00:00:00Z", "trial_ends_at": "2024-01-04T00:00:00Z"})
        assert membership()["state"] == "TRIAL_EXPIRED"
        rows[0].update(vip_started_at="2024-01-01T00:00:00Z", vip_ends_at="2099-01-01T00:00:00Z")
        assert membership()["state"] == "VIP_ACTIVE"
        rows[0].update(account_status="SUSPENDED", is_admin=True)
        assert membership()["state"] == "SUSPENDED"
        assert membership()["is_admin"] is False
