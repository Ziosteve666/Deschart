from datetime import timedelta

import pytest

from pydantic import ValidationError

from app.b3.market import FixtureProvider, MarketData, ProviderFailure
from app.b3.analysis import Analysis


def test_fixture_is_explicit_and_snapshot_identity_is_stable():
    provider = FixtureProvider()
    data = provider.history("uata.jk")
    assert data.snapshot_id == provider.history("UATA").snapshot_id
    assert provider.universe.mode == "fixture"
    assert len(provider.universe.symbols) > 1
    a = Analysis().run(data, provider.clock)
    assert a["provenance"]["snapshot_id"] == data.snapshot_id
    assert {r["snapshot_id"] for r in a["contracts"].values()} == {data.snapshot_id}
    assert a["series"][-1]["rsi"] is not None
    assert a["rsi_period"] == 10
    with pytest.raises(ProviderFailure, match="unsupported"):
        provider.history("BBCA")


def test_quality_and_finality_hold_analysis():
    provider = FixtureProvider()
    data = provider.history("UATA")
    stale = Analysis().run(data, provider.clock + timedelta(days=8))
    assert stale["status"] == "unavailable" and not stale["markers"]
    bars = list(data.snapshot.candles)
    bars[-1] = bars[-1].model_copy(update={"traded_value_idr": None})
    bad = data.model_copy(update={"snapshot": data.snapshot.model_copy(update={"candles": tuple(bars)})})
    assert Analysis().run(bad, provider.clock)["status"] == "unavailable"


def test_operator_file_validation_cache_and_coverage(tmp_path):
    from app.b3.market import OperatorProvider

    source = FixtureProvider()
    manifest = source.universe.model_copy(update={
        "mode": "licensed", "permission": "operator_verified_redistribution",
    })
    registry = tmp_path / "universe.json"
    registry.write_text(manifest.model_dump_json())
    path = tmp_path / "UATA.json"
    snapshot = source.history("UATA")
    path.write_text(snapshot.model_dump_json())
    provider = OperatorProvider(registry, tmp_path, None, None)
    assert provider.history("uata.jk").snapshot_id == snapshot.snapshot_id
    path.write_text('{"status":"suspended"}')
    assert provider.history("UATA").snapshot_id == snapshot.snapshot_id
    uncached = OperatorProvider(registry, tmp_path, None, None, ttl=0)
    with pytest.raises(ProviderFailure, match="suspended"):
        uncached.history("UATA")
    path.write_text(source.history("UATB").model_dump_json())
    with pytest.raises(ProviderFailure, match="invalid_snapshot"):
        uncached.history("UATA")
    with pytest.raises(ProviderFailure, match="coverage_unavailable"):
        uncached.history("UATE")
    with pytest.raises(ProviderFailure, match="missing_snapshot"):
        uncached.history("UATC")
    registry.write_text('{"invalid":true}')
    with pytest.raises(ProviderFailure, match="universe_unavailable"):
        uncached.history("UATA")


def test_provider_respects_retry_after(tmp_path, monkeypatch):
    from email.message import Message
    from urllib.error import HTTPError

    from app.b3.market import OperatorProvider

    source = FixtureProvider()
    registry = tmp_path / "universe.json"
    registry.write_text(source.universe.model_copy(update={
        "mode": "licensed", "permission": "operator_verified_redistribution",
    }).model_dump_json())
    provider = OperatorProvider(registry, None, "https://feed.example.test", "test-token")
    attempts = []

    def rate_limited(request, timeout):
        attempts.append(request.full_url)
        headers = Message()
        headers["Retry-After"] = "120"
        raise HTTPError(request.full_url, 429, "rate limited", headers, None)

    monkeypatch.setattr(provider._opener, "open", rate_limited)
    for ticker in ("UATA", "UATB"):
        with pytest.raises(ProviderFailure, match="provider_rate_limited"):
            provider.history(ticker)
    assert attempts == ["https://feed.example.test/UATA.json"]

    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    from app.b3.http import create_router

    app = FastAPI()
    app.include_router(create_router(provider))
    response = TestClient(app).get("/api/b3/stocks/UATB")
    assert response.status_code == 429
    assert 30 <= int(response.headers["retry-after"]) <= 120



def test_publication_cannot_declare_today_final_before_session_cutoff():
    provider = FixtureProvider()
    snapshot = provider.history("UATA").snapshot
    with pytest.raises(ValidationError, match="finality predates"):
        MarketData(snapshot=snapshot, revision="test", published_at=provider.clock.replace(hour=12))
