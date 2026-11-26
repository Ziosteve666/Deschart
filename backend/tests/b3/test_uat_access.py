from fastapi.testclient import TestClient
import pytest

from app.main import create_app


@pytest.fixture
def gate(monkeypatch):
    for key, value in {
        "RENDER": "true",
        "DESCHART_B3_PROVIDER": "fixture",
        "DESCHART_B3_UAT": "1",
        "DESCHART_B3_UAT_PASSWORD": "u" * 32,
        "DESCHART_B3_SCAN_TOKEN": "m" * 32,
        "DESCHART_B3_EOD_TOKEN": "e" * 32,
        "DESCHART_B3_DATABASE_URL": "host=localhost port=1",
    }.items():
        monkeypatch.setenv(key, value)
    monkeypatch.delenv("DESCHART_PROVIDER", raising=False)
    monkeypatch.delenv("DESCHART_B3_EOD_ENABLED", raising=False)
    return ("uat", "u" * 32)


def test_uat_checks_app_assets_api_and_scan_separately(gate):
    client = TestClient(create_app())
    for path in ("/", "/login", "/assets/missing.js", "/api/b3/status", "/api/b3/stocks/UATA"):
        response = client.get(path)
        assert response.status_code == 401
        assert response.headers["www-authenticate"].startswith("Basic ")
        assert "no-store" in response.headers["cache-control"]
    assert client.get("/healthz").status_code == 200
    assert client.get("/", auth=("uat", "bad")).status_code == 401
    assert client.get("/", auth=gate).status_code == 200
    assert "no-store" in client.get("/api/b3/status", auth=gate).headers["cache-control"]
    assert client.get("/api/b3/status", auth=gate).json()["mode"] == "fixture"
    assert client.post("/api/b3/scans", headers={"X-Deschart-Scan-Token": "m" * 32}).status_code == 401
    assert client.post("/api/b3/scans", auth=gate).status_code == 401
    response = client.post("/api/b3/scans", auth=gate, headers={"X-Deschart-Scan-Token": "m" * 32})
    assert response.status_code == 503
    assert "Penyimpanan" in response.json()["detail"]
    assert client.post("/api/b3/eod/trigger", auth=gate).status_code == 404


@pytest.mark.parametrize(("name", "value", "message"), [
    ("DESCHART_B3_UAT", "0", "requires DESCHART_B3_UAT"),
    ("DESCHART_B3_UAT_PASSWORD", "short", "DESCHART_B3_UAT_PASSWORD"),
    ("DESCHART_B3_SCAN_TOKEN", "u" * 32, "must be distinct"),
    ("DESCHART_B3_EOD_ENABLED", "1", "requires a licensed provider"),
    ("DESCHART_B3_PROVIDER", "disabled", "requires fixture"),
    ("DESCHART_B3_DATABASE_URL", "", "requires DESCHART_B3_DATABASE_URL"),
    ("DESCHART_B3_SCAN_LIMIT", "24", "at most 5"),
])
def test_uat_rejects_unsafe_settings(gate, monkeypatch, name, value, message):
    monkeypatch.setenv(name, value)
    monkeypatch.delenv("DESCHART_DATABASE_URL", raising=False)
    with pytest.raises((ValueError, RuntimeError), match=message):
        create_app()


def test_eod_defaults_off_without_accepting_fixture_token(monkeypatch):
    monkeypatch.setenv("DESCHART_B3_PROVIDER", "fixture")
    monkeypatch.setenv("DESCHART_B3_EOD_TOKEN", "e" * 32)
    monkeypatch.delenv("DESCHART_B3_EOD_ENABLED", raising=False)
    client = TestClient(create_app())
    assert client.post("/api/b3/eod/trigger", headers={"Authorization": "Bearer " + "e" * 32}).status_code == 404


def test_uat_startup_stops_before_serving_when_database_is_unavailable(gate):
    with pytest.raises(RuntimeError, match="Database probe failed"):
        with TestClient(create_app()):
            pytest.fail("UAT opened before verifying the database")
