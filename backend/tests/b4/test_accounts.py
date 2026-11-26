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
