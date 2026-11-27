"""Controlled responses only. No market data is used in this suite."""
import json
from datetime import datetime, time

import pytest

from app.b3.analysis import Analysis
from app.b7.market import UploadedBundle
from app.engines.calendar import previous_trading_day
from app.market_data.models import JAKARTA
from tools import fetch_yahoo_private as yahoo

AT = datetime(2026, 11, 27, 20, tzinfo=JAKARTA)
SESSION = AT.date()


def chart(ticker, *, session=SESSION, count=90):
    dates = [session]
    for _ in range(count - 1):
        dates.append(previous_trading_day(dates[-1]))
    return {
        "meta": {"symbol": f"{ticker}.JK", "currency": "IDR", "exchangeTimezoneName": "Asia/Jakarta",
                 "exchangeName": "JKT", "instrumentType": "EQUITY", "dataGranularity": "1d"},
        "timestamp": [int(datetime.combine(day, time(9), JAKARTA).timestamp()) for day in reversed(dates)],
        "indicators": {"quote": [{"open": [100.25] * count, "high": [110] * count, "low": [90] * count,
                                  "close": [102.5] * count, "volume": [10000] * count}],
                       "adjclose": [{"adjclose": [22] * count}]},
    }


def test_no_permission_stops_before_loading_yfinance(tmp_path, monkeypatch, capsys):
    monkeypatch.delenv("DESCHART_YAHOO_ACCESS_APPROVAL", raising=False)
    monkeypatch.delenv("RENDER", raising=False)
    monkeypatch.setattr(yahoo, "yfinance_fetcher", lambda: pytest.fail("Dependency or provider accessed"))
    output = tmp_path / "private.json"
    assert yahoo.main(["--output", str(output)]) == 2
    result = json.loads(capsys.readouterr().out)
    assert result["status"] == "blocked"
    assert result["reason"] == "provider_permission_missing"
    assert result["requested"] == ["BBCA", "BBRI", "BMRI", "TLKM", "ASII"]
    assert not output.exists()


def test_bundle_works_with_existing_private_analytics(tmp_path):
    output = tmp_path / "private.json"

    def fetch(ticker, start, end):
        assert start < SESSION and end > SESSION
        return chart(ticker), AT

    report = yahoo.acquire(("BBCA", "BBRI"), output, fetch, now=lambda: AT)
    assert report["status"] == "complete"
    assert report["validated"] == report["current"] == 2
    assert report["tickers"]["BBCA"]["fetched_at"] == AT.isoformat()
    assert report["tickers"]["BBCA"]["last_candle"] == SESSION.isoformat()
    assert output.stat().st_mode & 0o777 == 0o600

    provider = UploadedBundle(output.read_bytes())
    assert provider.universe.mode == "personal_csv"
    data = provider.history("bbca.jk")
    view = Analysis().run(data, AT)
    assert len(view["series"]) == 90
    assert view["series"][-1]["close"] == 102.5
    assert view["series"][-1]["traded_value_idr"] is None
    assert view["series"][-1]["rsi"] is not None and view["series"][-1]["k"] is not None
    assert view["contracts"]["stochastic"]["reasons"] == ["missing_traded_value"]
    assert view["contracts"]["rsi"]["reasons"] == ["missing_traded_value"]
    assert not any("entry" in item for item in view["views"]["planner"]["scenarios"])


@pytest.mark.parametrize("defect,expected", [
    ("stale", "stale"), ("volume", "invalid_snapshot"), ("duplicate", "invalid_snapshot"),
    ("gap", "session_gap"), ("currency", "market_metadata_invalid"),
    ("timezone", "market_metadata_invalid"), ("short", "short_history"),
])
def test_validation_reports_reason_and_leaves_no_candidate(tmp_path, defect, expected):
    output = tmp_path / "private.json"

    def fetch(ticker, start, end):
        data = chart(ticker, count=30 if defect == "short" else 90,
                     session=previous_trading_day(SESSION) if defect == "stale" else SESSION)
        columns = data["indicators"]["quote"][0]
        if defect == "volume":
            columns["volume"][-1] = None
        elif defect == "duplicate":
            data["timestamp"][-2] = data["timestamp"][-1]
        elif defect == "gap":
            data["timestamp"].pop(-2)
            for col in columns.values():
                col.pop(-2)
        elif defect == "currency":
            data["meta"]["currency"] = "USD"
        elif defect == "timezone":
            data["meta"]["exchangeTimezoneName"] = "UTC"
        return data, AT

    report = yahoo.acquire(("BBCA",), output, fetch, now=lambda: AT)
    assert report["status"] == "incomplete"
    assert report["tickers"]["BBCA"]["status"] == expected
    if defect == "stale":
        assert report["tickers"]["BBCA"]["last_candle"] == previous_trading_day(SESSION).isoformat()
    assert not output.exists()


def test_transient_failure_retries_once_but_rate_limit_halts_batch(tmp_path):
    calls, waits = [], []

    def fetch(ticker, _start, _end):
        calls.append(ticker)
        if ticker == "BBCA" and len(calls) == 1:
            raise yahoo.AcquisitionError("temporary_network_failure", retry=True)
        if ticker == "BBRI":
            raise yahoo.AcquisitionError("rate_limited", halt=True, retry_after="120")
        return chart(ticker), AT

    output = tmp_path / "private.json"
    report = yahoo.acquire(("BBCA", "BBRI", "BMRI"), output, fetch, now=lambda: AT, pause=waits.append)
    assert calls == ["BBCA", "BBCA", "BBRI"]
    assert len(waits) == 1
    assert report["status"] == "incomplete"
    assert report["tickers"]["BBRI"]["retry_after"] == "120"
    assert report["tickers"]["BMRI"]["status"] == "not_attempted"
    assert not output.exists()


@pytest.mark.parametrize("code,reason", [(401, "provider_denied"), (403, "provider_denied"), (429, "rate_limited"),
                                        (302, "provider_redirect")])
def test_transport_stops_before_yfinance_can_fall_back(code, reason):
    network = yahoo.RequestGuard()
    requests = []

    class Response:
        status_code = code
        headers = {"Retry-After": "120"}
        def close(self):
            pass

    def request(method, url, **kwargs):
        requests.append((method, url))
        assert not kwargs["allow_redirects"]
        return Response()

    yahoo_url = "https://query2.finance.yahoo.com/v8/finance/chart/BBCA.JK"
    with pytest.raises(yahoo.AcquisitionError, match=reason):
        network.request(request, "GET", yahoo_url, timeout=30)
    with pytest.raises(yahoo.AcquisitionError, match=reason):
        network.request(request, "GET", yahoo_url)
    assert requests == [("GET", yahoo_url)]


def test_transport_does_not_visit_consent_or_change_hosts_after_redirect():
    guard = yahoo.RequestGuard()

    def send(*args, **kwargs):
        pytest.fail("Consent fallback must never reach the network")

    with pytest.raises(yahoo.AcquisitionError, match="unapproved_request"):
        guard.request(send, "POST", "https://consent.yahoo.com/v2/collectConsent")
    assert guard.requests == 0


def test_bundle_creation_never_overwrites_existing_file(tmp_path):
    output = tmp_path / "private.json"
    output.write_text("previous private record")
    report = yahoo.acquire(("BBCA",), output, lambda ticker, *_: (chart(ticker), AT), now=lambda: AT)
    assert report["status"] == "incomplete" and report["reason"] == "private_output_unavailable"
    assert output.read_text() == "previous private record"
    assert list(tmp_path.iterdir()) == [output]


def test_b7_persists_yahoo_bundle_and_keeps_scan_owner_only(tmp_path, monkeypatch):
    import os
    from uuid import uuid4

    import httpx
    import psycopg
    from fastapi.testclient import TestClient

    from app.b3 import http, jobs
    from app.main import create_app
    from tools.provision_owner import provision

    dsn = os.getenv("DESCHART_B3_TEST_DSN")
    admin_dsn = os.getenv("DESCHART_B6_TEST_ADMIN_DSN")
    if not dsn or not admin_dsn:
        pytest.skip("Requires a disposable PostgreSQL with the B7 schema and TLS")

    class ScanClock(datetime):
        @classmethod
        def now(cls, tz=None):
            return AT.astimezone(tz) if tz else AT.replace(tzinfo=None)

    owner, member = uuid4(), uuid4()
    owner_email = f"owner-{owner}@example.invalid"
    with psycopg.connect(admin_dsn) as conn:
        conn.execute("insert into auth.users (id,email,email_confirmed_at) values (%s,%s,now())", (owner, owner_email))
        provision(conn, owner, owner_email)

    def supabase(request):
        subject = request.headers["Authorization"].removeprefix("Bearer ")
        user = owner if subject == "fixture-owner" else member
        if request.url.path == "/auth/v1/user":
            return httpx.Response(200, json={"id": str(user), "email_confirmed_at": AT.isoformat()})
        assert request.url.path == "/rest/v1/b4_memberships"
        return httpx.Response(200, json=[{"user_id": str(user), "is_admin": user == owner}])

    (tmp_path / "index.html").write_text("<html></html>")
    monkeypatch.setattr(http, "datetime", ScanClock)
    monkeypatch.setattr(jobs, "datetime", ScanClock)
    monkeypatch.setenv("DESCHART_B4_ENABLED", "1")
    monkeypatch.setenv("DESCHART_B3_UAT", "0")
    monkeypatch.setenv("DESCHART_B3_EOD_ENABLED", "0")
    monkeypatch.setenv("DESCHART_B3_PROVIDER", "personal_csv")
    monkeypatch.setenv("DESCHART_B3_DATABASE_URL", dsn)
    monkeypatch.setenv("DESCHART_B6_OWNER_ID", str(owner))
    monkeypatch.setenv("DESCHART_SUPABASE_URL", "https://example.supabase.co")
    monkeypatch.setenv("DESCHART_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test")
    monkeypatch.delenv("DESCHART_B6_CSV_BUNDLE", raising=False)
    output = tmp_path / "private.json"
    assert yahoo.acquire(("BBCA", "ASII"), output, lambda ticker, *_: (chart(ticker), AT),
                         now=lambda: AT)["status"] == "complete"
    payload = {"permission_confirmed": True, "bundle": json.loads(output.read_bytes())}
    owner_headers = {"Authorization": "Bearer fixture-owner"}
    member_headers = {"Authorization": "Bearer fixture-member"}

    def app():
        return create_app(tmp_path, auth_transport=httpx.MockTransport(supabase))

    with TestClient(app()) as client:
        assert client.post("/api/b3/admin/csv", headers=member_headers, json=payload).status_code == 403
        response = client.post("/api/b3/admin/csv", headers=owner_headers, json=payload)
        assert response.status_code == 201, response.text
        revision = response.json()["revision"]
        assert client.get("/api/b3/stocks/BBCA").status_code == 401
        assert client.get("/api/b3/stocks/BBCA", headers=member_headers).status_code == 403
        assert client.get("/api/b3/tickers?query=bbca.jk", headers=owner_headers).json()["symbols"] == ["BBCA"]
        profile = client.get("/api/b3/stocks/BBCA", headers=owner_headers).json()
        assert profile["series"][-1]["close"] == 102.5 and profile["provenance"]["revision"] == revision
        started = client.post("/api/b3/scans", headers=owner_headers)
        assert started.status_code == 202, started.text
        job = client.get(f"/api/b3/scans/{started.json()['id']}", headers=owner_headers).json()
        assert job["status"] == "incomplete" and job["counts"]["unavailable"] == 2
        assert all("Nilai transaksi" in item["notice"] for item in job["outcomes"])
        assert client.get("/api/b3/screener", headers=owner_headers).json()["rows"] == []
        assert client.get("/api/b3/screener", headers=member_headers).status_code == 403
        assert client.post("/api/b3/eod/trigger").status_code == 404

    with TestClient(app()) as restarted:
        assert restarted.get("/api/b3/stocks/BBCA", headers=owner_headers).json()["provenance"]["revision"] == revision


def test_pinned_yfinance_uses_guarded_session_without_live_requests(monkeypatch):
    pytest.importorskip("yfinance")
    import requests
    from urllib.parse import urlsplit

    calls = []

    def send(transport, request, **options):
        path = urlsplit(request.url).path
        calls.append(path)
        assert options["verify"]
        assert request.headers["User-Agent"] == "DESCHART-Private-UAT/1.0"
        response = requests.Response()
        response.url = request.url
        response.status_code = 200
        response._content_consumed = True
        if path == "/":
            transport.cookies.set("A3", "controlled-local-cookie", domain=".yahoo.com",
                                  expires=int(datetime.now(JAKARTA).timestamp()) + 3600)
            response.status_code = 404
            response._content = b""
        elif path.endswith("/getcrumb"):
            response._content = b"controlled-local-crumb"
        elif path.endswith("/BBCA.JK"):
            body = chart("BBCA")
            body["meta"].update(validRanges=["1d"], priceHint=2, regularMarketPrice=102.5)
            response._content = json.dumps({"chart": {"result": [body], "error": None}}).encode()
        elif path.endswith("/BBRI.JK"):
            response.status_code = 403
            response._content = b""
        else:
            pytest.fail(f"Unexpected yfinance request path {path}")
        return response

    monkeypatch.setattr(requests.Session, "send", send)
    monkeypatch.setattr(yahoo, "sleep", lambda delay: None)
    with yahoo.yfinance_fetcher() as fetch:
        start, end = SESSION.replace(month=7), SESSION + yahoo.timedelta(days=1)
        payload, at = fetch("BBCA", start, end)
        assert payload["meta"]["symbol"] == "BBCA.JK"
        assert at.tzinfo == JAKARTA
        assert calls.count("/v8/finance/chart/BBCA.JK") == 2
        before = len(calls)
        with pytest.raises(yahoo.AcquisitionError, match="provider_denied"):
            fetch("BBRI", start, end)
        assert calls[before:] == ["/v8/finance/chart/BBRI.JK"]
