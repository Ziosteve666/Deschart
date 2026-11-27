"""EOD integration fixtures simulate a provider; these are never market data."""
import json
from datetime import datetime, timedelta
from pathlib import Path
from threading import Event, Thread

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from app.b3.analysis import Analysis
from app.b3.http import create_router
from app.b3.market import OperatorProvider, ProviderFailure, configured_provider
from app.engines.calendar import previous_trading_day
from app.market_data.models import JAKARTA
from app.market_data.eod import PublishedEodProvider
from tools.publish_idx_eod import publish

AT = datetime(2026, 11, 27, 19, tzinfo=JAKARTA)
APPROVAL = "fixture-test-approval"
SETTINGS = {"rsi": {"period": 10}, "stochastic": {}, "planner": {}, "rsi_owner_revision": 1}


def final_dates(session, count):
    days = [session]
    for _ in range(count - 1):
        days.append(previous_trading_day(days[-1]))
    return sorted(days)


def contract(path, *, symbols=("A001", "A002"), at=AT, unavailable=()):
    folder = path / "in"
    folder.mkdir(exist_ok=True)
    manifest = path / "universe.json"
    payload = {
        "mode": "licensed", "permission": "operator_verified_redistribution",
        "source": "EOD contract test", "revision": "constituents.1", "updated_at": at.isoformat(),
        "symbols": list(symbols), "unavailable": list(unavailable),
        "feed": {
            "dataset": "contract-test", "approval_ref": APPROVAL, "usage": ["derived", "display", "storage"],
            "requests_per_minute": 120, "requests_per_day": 5000, "scan_symbols": list(symbols[:2]),
            "calendar": {"revision": "calendar.1", "source": "calendar test", "starts": "2026-01-01",
                         "ends": "2026-12-31", "closures": [], "final_not_before": "16:30:00"},
        },
    }
    manifest.write_text(json.dumps(payload))
    return OperatorProvider(manifest, folder, None, None, approval=APPROVAL)


def envelope(provider, symbol, *, at=AT, count=80, turnover=True):
    session = at.date()
    universe = provider.universe
    result = {
        "snapshot": {"ticker": symbol, "source": universe.source, "as_of": at.isoformat(),
                     "adjustment": "raw", "candles": []},
        "revision": "bars.1", "published_at": at.isoformat(),
        "audit": {"dataset": universe.feed.dataset, "universe_revision": universe.revision,
                  "calendar_revision": universe.feed.calendar.revision, "volume_unit": "shares",
                  "turnover_unit": "IDR", "segment": "regular", "currency": "IDR",
                  "adjustment_revision": "raw.1"},
    }
    for i, day in enumerate(final_dates(session, count)):
        close = 125 if i < count - 1 else 126
        result["snapshot"]["candles"].append({
            "date": day.isoformat(), "open": close, "high": 200 + min(i, 69), "low": 100, "close": close,
            "volume": 20_000_000, "traded_value_idr": close * 20_000_000 if turnover else None,
            "finality": "final",
        })
    file = provider.directory / "sessions" / str(session) / f"{symbol}.json"
    file.parent.mkdir(parents=True, exist_ok=True)
    file.write_text(json.dumps(result))
    return file, result


def test_persist_reopen_idempotent_refresh_and_reject_rollback(tmp_path):
    source = contract(tmp_path, symbols=("A001",))
    file, data = envelope(source, "A001")
    output = tmp_path / "active.sqlite"
    first = publish(source, output, Analysis(SETTINGS), at=AT)
    assert first.changed and first.coverage.validated == 1
    assert first.coverage.session == AT.date()
    reopened = PublishedEodProvider(output, APPROVAL)
    assert reopened.history("a001.jk").snapshot.candles[-1].close == 126
    assert not publish(source, output, Analysis(SETTINGS), at=AT + timedelta(minutes=1)).changed

    newer = AT + timedelta(days=3)
    source = contract(tmp_path, symbols=("A001",), at=newer)
    envelope(source, "A001", at=newer)
    assert publish(source, output, Analysis(SETTINGS), at=newer).changed
    assert reopened.history("A001").snapshot.candles[-1].date == newer.date()
    with pytest.raises(ProviderFailure, match="session_incomplete"):
        reopened.history("A001", session=AT.date())
    old_source = contract(tmp_path, symbols=("A001",))
    with pytest.raises(ValueError, match="older"):
        publish(old_source, output, Analysis(SETTINGS), at=AT + timedelta(minutes=1))
    assert reopened.release().coverage.session == newer.date()

    # A source edit cannot change the bytes already published.
    data["snapshot"]["candles"][-1]["close"] = 144
    file.write_text(json.dumps(data))
    assert reopened.history("A001").snapshot.candles[-1].close == 126


@pytest.mark.parametrize("defect,code", [
    ("stale", "session_incomplete"), ("future", "invalid_snapshot"),
    ("ticker", "invalid_snapshot"), ("volume", "invalid_snapshot"),
    ("range", "invalid_snapshot"), ("currency", "invalid_snapshot"),
    ("missing_currency", "invalid_snapshot"), ("duplicate", "invalid_snapshot"),
    ("gap", "session_gap"), ("turnover", "inconsistent_traded_value"),
    ("early", "invalid_snapshot"), ("missing", "missing_snapshot"),
])
def test_invalid_or_stale_refresh_keeps_last_verified_release(tmp_path, defect, code):
    source = contract(tmp_path, symbols=("A001",))
    envelope(source, "A001")
    output = tmp_path / "active.sqlite"
    first = publish(source, output, Analysis(SETTINGS), at=AT)
    later = AT + timedelta(days=3)
    source = contract(tmp_path, symbols=("A001", "A002"), at=later)
    envelope(source, "A001", at=later)
    file, data = envelope(source, "A002", at=later)
    bars = data["snapshot"]["candles"]
    if defect == "stale":
        bars.pop()
    elif defect == "future":
        data["snapshot"]["as_of"] = (later + timedelta(minutes=1)).isoformat()
    elif defect == "ticker":
        data["snapshot"]["ticker"] = "A001"
    elif defect == "volume":
        bars[-1]["volume"] = 1.5
    elif defect == "range":
        bars[-1]["high"] = 2
    elif defect == "currency":
        data["audit"]["currency"] = "USD"
    elif defect == "missing_currency":
        del data["audit"]["currency"]
    elif defect == "duplicate":
        bars.insert(-1, bars[-1])
    elif defect == "gap":
        bars.pop(-2)
    elif defect == "turnover":
        bars[-1]["traded_value_idr"] = 12
    elif defect == "early":
        data["published_at"] = later.replace(hour=16, minute=16).isoformat()
    file.write_text(json.dumps(data))
    if defect == "missing":
        file.unlink()
    with pytest.raises(ValueError, match=code):
        publish(source, output, Analysis(SETTINGS), at=later)
    assert PublishedEodProvider(output, APPROVAL).release().coverage == first.coverage
    assert list(tmp_path.glob(".idx-stage-*")) == []


def test_suspension_and_missing_turnover_are_not_signals(tmp_path):
    source = contract(tmp_path, symbols=("A001", "A002", "A003"), unavailable=("A004",))
    envelope(source, "A001", turnover=False)
    file, _ = envelope(source, "A002")
    file.write_text(json.dumps({"status": "suspended", "ticker": "A002", "session": AT.date().isoformat(),
                                "dataset": "contract-test", "universe_revision": "constituents.1",
                                "calendar_revision": "calendar.1", "published_at": AT.isoformat()}))
    envelope(source, "A003", count=10)
    output = tmp_path / "active.sqlite"
    result = publish(source, output, Analysis(SETTINGS), at=AT)
    assert (result.coverage.validated, result.coverage.suspended, result.coverage.unavailable) == (2, 1, 1)
    assert result.coverage.missing_turnover == 1 and result.coverage.short_history == 1
    assert len(result.coverage.release) == 64
    reader = PublishedEodProvider(output, APPROVAL)
    _, rows, _ = reader.page(offset=0, limit=10, ticker="", expected_release=result.coverage.release, at=AT)
    assert [row["reason"] for row in rows] == [
        "missing_traded_value", "suspended", "insufficient_history", "coverage_unavailable",
    ]
    assert all(not (row.get("stochastic") or {}).get("confirmed") for row in rows)
    assert all(not (row.get("rsi") or {}).get("confirmed") for row in rows)
    assert reader.history("A001").snapshot.candles[-1].traded_value_idr is None
    with pytest.raises(ProviderFailure, match="suspended"):
        reader.history("A002")


def test_calendar_and_approval_fail_closed(tmp_path):
    source = contract(tmp_path, symbols=("A001",))
    envelope(source, "A001")
    output = tmp_path / "active.sqlite"
    with pytest.raises(ValueError, match="session_incomplete|calendar"):
        publish(source, output, Analysis(SETTINGS), at=AT.replace(hour=16))
    publish(source, output, Analysis(SETTINGS), at=AT)
    with pytest.raises(ProviderFailure, match="universe_unavailable"):
        PublishedEodProvider(output, "wrong").universe
    with pytest.raises(ProviderFailure, match="universe_unavailable"):
        PublishedEodProvider(tmp_path / "nonexistent.sqlite", APPROVAL).universe


def test_limits_and_concurrent_refresh_preserve_last_release(tmp_path, monkeypatch):
    source = contract(tmp_path, symbols=("A001", "A002"))
    envelope(source, "A001")
    envelope(source, "A002")
    output = tmp_path / "active.sqlite"
    with pytest.raises(ValueError, match="budget"):
        publish(source, output, Analysis(SETTINGS), at=AT, max_symbols=1)
    first = publish(source, output, Analysis(SETTINGS), at=AT)
    entered, proceed = Event(), Event()
    original = source.history

    def paused(*args, **kwargs):
        entered.set()
        assert proceed.wait(5)
        return original(*args, **kwargs)

    monkeypatch.setattr(source, "history", paused)
    results = []
    thread = Thread(target=lambda: results.append(publish(source, output, Analysis(SETTINGS), at=AT)))
    thread.start()
    try:
        assert entered.wait(5)
        with pytest.raises(ValueError, match="already running"):
            publish(source, output, Analysis(SETTINGS), at=AT)
        assert PublishedEodProvider(output, APPROVAL).release().coverage == first.coverage
    finally:
        proceed.set()
        thread.join(5)
    assert len(results) == 1 and not results[0].changed


def test_full_universe_batch_capacity_and_revision_pinned_pagination(tmp_path):
    universe = tuple(f"A{i:03}" for i in range(921))
    source = contract(tmp_path, symbols=universe)
    for symbol in universe:
        envelope(source, symbol, count=55)
    output = tmp_path / "active.sqlite"
    result = publish(source, output, Analysis(SETTINGS), at=AT)
    assert result.coverage.validated == len(universe)
    assert output.stat().st_size < 32 * 1024 * 1024
    provider = PublishedEodProvider(output, APPROVAL)
    assert len(provider.universe.scan_symbols) == 2
    offsets = range(0, len(universe), 50)
    found = []
    for offset in offsets:
        _, rows, _ = provider.page(offset=offset, limit=50, ticker="", expected_release=result.coverage.release, at=AT)
        found.extend(row["ticker"] for row in rows)
    assert tuple(found) == universe
    _, rows, _ = provider.page(offset=0, limit=50, ticker="A920", expected_release=result.coverage.release, at=AT)
    assert [row["ticker"] for row in rows] == ["A920"]
    _, rows, _ = provider.page(offset=0, limit=50, ticker="", expected_release=None, at=AT + timedelta(days=3))
    assert rows == []
    with pytest.raises(ProviderFailure, match="release_changed"):
        provider.page(offset=50, limit=50, ticker="", expected_release="0" * 64, at=AT)


def test_authenticated_api_uses_release_without_enabling_eod(tmp_path, monkeypatch):
    source = contract(tmp_path, symbols=("A001", "A002"))
    for symbol in source.universe.symbols:
        envelope(source, symbol, turnover=symbol == "A001")
    output = tmp_path / "active.sqlite"
    publish(source, output, Analysis(SETTINGS), at=AT)

    class Accounts:
        def research(self, authorization):
            if authorization != "Bearer paid":
                raise HTTPException(403)

    class Store:
        def active_account_scope(self):
            return None

        def current_rsi_settings(self):
            return {"version": 1, "period": 10}

    class Clock(datetime):
        @classmethod
        def now(cls, tz):
            return AT.astimezone(tz)

    monkeypatch.setattr("app.b3.http.datetime", Clock)
    monkeypatch.setenv("DESCHART_B3_PROVIDER", "published_eod")
    monkeypatch.setenv("DESCHART_B5_DATA_APPROVAL", APPROVAL)
    monkeypatch.setenv("DESCHART_B3_EOD_SNAPSHOT", str(output))
    assert isinstance(configured_provider(), PublishedEodProvider)
    app = FastAPI()
    app.include_router(create_router(store=Store(), accounts=Accounts(), limit=2))
    with TestClient(app) as client:
        assert client.get("/api/b3/screener").status_code == 403
        headers = {"Authorization": "Bearer paid"}
        status = client.get("/api/b3/status", headers=headers).json()
        assert status["eod_snapshot"]["session"] == AT.date().isoformat()
        assert status["eod_snapshot"]["freshness"] == "current"
        assert status["scan_limit"] == status["scan_count"] == 2
        response = client.get("/api/b3/screener?limit=1", headers=headers)
        assert response.status_code == 200, response.text
        body = response.json()
        assert body["pagination"]["next_offset"] == 1 and body["current"]
        report = client.get("/api/b3/stocks/A001", headers=headers).json()
        assert len(report["series"]) == 80
        assert report["series"][-1]["ma50"] is not None
        assert report["series"][-1]["rsi"] is not None
        assert report["provenance"]["snapshot_id"] == body["rows"][0]["provenance"]["snapshot_id"]
        assert "planner" in report["contracts"]
        assert client.get("/api/b3/stocks/UATA", headers=headers).status_code == 404
        assert client.get("/api/b3/screener?limit=51", headers=headers).status_code == 422
        assert client.post("/api/b3/eod/trigger").status_code == 404

    monkeypatch.setenv("DESCHART_B3_EOD_ENABLED", "1")
    with pytest.raises(ValueError, match="published"):
        create_router(store=Store(), accounts=Accounts())


def test_https_budget_survives_restart_and_jakarta_midnight(tmp_path):
    from tools.publish_idx_eod import reserve_http_request

    source = contract(tmp_path, symbols=("A001",))
    feed = source.universe.feed.model_copy(update={"requests_per_minute": 1, "requests_per_day": 2})
    ledger = tmp_path / "limits.sqlite"
    night = AT.replace(hour=23, minute=57)
    reserve_http_request(ledger, feed, at=night)
    with pytest.raises(ProviderFailure, match="provider_rate_limited"):
        reserve_http_request(ledger, feed, at=night + timedelta(seconds=25))
    reserve_http_request(ledger, feed, at=night + timedelta(minutes=1))
    with pytest.raises(ProviderFailure, match="provider_rate_limited"):
        reserve_http_request(ledger, feed, at=night + timedelta(minutes=2))
    reserve_http_request(ledger, feed, at=night + timedelta(minutes=3))


def test_same_session_changes_require_new_source_timestamp(tmp_path):
    source = contract(tmp_path, symbols=("A001",))
    envelope(source, "A001")
    path = tmp_path / "active.sqlite"
    publish(source, path, Analysis(SETTINGS), at=AT)
    # A settings-only recompile can use exactly the same candle publication.
    recompiled = publish(source, path, Analysis(SETTINGS | {"rsi_owner_revision": 2}), at=AT)
    assert recompiled.changed
    envelope(source, "A001", count=60)
    source = OperatorProvider(source.manifest, source.directory, None, None, approval=APPROVAL)
    with pytest.raises(ValueError, match="newer manifest"):
        publish(source, path, Analysis(SETTINGS), at=AT)
    assert PublishedEodProvider(path, APPROVAL).release().coverage == recompiled.coverage


def test_published_mode_manual_scan_uses_existing_postgres_job(tmp_path, monkeypatch):
    import os
    from uuid import uuid4

    import psycopg

    from app.b3.jobs import Coordinator
    from app.b3.store import PostgresStore

    dsn = os.getenv("DESCHART_B3_TEST_DSN")
    admin_dsn = os.getenv("DESCHART_B6_TEST_ADMIN_DSN", "")
    if not dsn or not admin_dsn.startswith("host=localhost port=55436 user=postgres dbname=deschart_e2e "):
        pytest.skip("The disposable B3/B7 browser UAT database is required")
    # Earlier UAT cases leave finished manual jobs. Advance their cooldown in this disposable database.
    with psycopg.connect(admin_dsn) as admin:
        admin.execute("""update deschart_market.b3_job set created_at=now()-interval '61 seconds'
                         where kind='manual' and status not in ('queued', 'running')
                         and created_at > now()-interval '60 seconds'""")
    store = PostgresStore(dsn)
    rsi = store.current_rsi_settings()
    settings = SETTINGS | {"rsi": {"period": rsi["period"]}, "rsi_owner_revision": rsi["version"]}
    source = contract(tmp_path)
    for symbol in source.universe.symbols:
        envelope(source, symbol)
    output = tmp_path / "active.sqlite"
    publish(source, output, Analysis(settings), at=AT)
    provider = PublishedEodProvider(output, APPROVAL)

    class Accounts:
        owner = uuid4()
        member = uuid4()

        def research(self, authorization):
            return self.owner if authorization == "Bearer owner" else self.member

    class Clock(datetime):
        @classmethod
        def now(cls, tz):
            return AT.astimezone(tz)

    monkeypatch.setattr("app.b3.http.datetime", Clock)
    monkeypatch.setattr(Coordinator, "now", lambda self: AT)
    app = FastAPI()
    app.include_router(create_router(provider, store, accounts=Accounts(), limit=2))
    with TestClient(app) as client:
        headers = {"Authorization": "Bearer owner"}
        response = client.post("/api/b3/scans", headers=headers)
        assert response.status_code == 202, response.text
        job_id = response.json()["id"]
        job = client.get(f"/api/b3/scans/{job_id}", headers=headers).json()
        assert job["status"] == "complete" and job["processed"] == 2
        assert client.get(f"/api/b3/scans/{job_id}", headers={"Authorization": "Bearer member"}).status_code == 404
        archived = client.get(f"/api/b3/screener?job_id={job_id}", headers=headers).json()
        assert archived["job"]["id"] == job_id and archived["current"]
        assert all(row["analysis_id"] for row in archived["rows"])
