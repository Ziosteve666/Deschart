import json
import re

from fastapi.testclient import TestClient
from app.main import create_app
from test_market import BAR, SAMPLE


def test_spa_and_api():
    client = TestClient(create_app())
    shell = client.get("/")
    assert shell.status_code == 200 and "<title>DESCHART" in shell.text
    for route in ("/login", "/stocks/BBCA", "/headquarter", "/membership/checkout"):
        assert client.get(route).content == shell.content
    for asset in re.findall(r'(?:src|href)="(/assets/[^"]+)"', shell.text):
        response = client.get(asset)
        assert response.is_success and response.content != shell.content
    for route in ("/assets/missing.js", "/api/missing", "/api", "/unknown"):
        assert client.get(route).status_code == 404
    assert client.get("/api/version").json()["engine_status"] == "legacy_unvalidated"
    assert client.get("/api/health").json() == {"status": "ok"}
    assert client.get("/healthz").text == "ok"
    assert client.get("/api/market-data/status").json()["universe_count"] == 921


def test_controlled_retrieval(monkeypatch, tmp_path):
    monkeypatch.setenv("DESCHART_PROVIDER", "file")
    monkeypatch.setenv("DESCHART_HISTORY_DIR", str(tmp_path))
    monkeypatch.setenv("DESCHART_DIAGNOSTIC_TOKEN", "test-only")
    client = TestClient(create_app())
    route = "/api/market-data/history/BBCA"
    headers = {"Authorization": "Bearer test-only"}
    assert client.get(route).status_code == 401
    assert client.get(route, headers=headers).status_code == 404
    path = tmp_path / "BBCA.json"
    path.write_text("invalid")
    assert client.get(route, headers=headers).status_code == 502
    path.write_text(json.dumps(dict(SAMPLE, ticker="BBCA", candles=[BAR])))
    result = client.get(route, headers=headers).json()
    assert result["snapshot"]["source"] == "synthetic-test-only"
    assert "unconfirmed_bars" in result["quality"]
