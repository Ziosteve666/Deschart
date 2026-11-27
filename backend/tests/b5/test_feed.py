from datetime import date, datetime
from email.message import Message
from urllib.error import HTTPError

import pytest

from app.b3.market import FixtureProvider, ProviderFailure, configured_provider
from app.market_data.models import JAKARTA


@pytest.fixture
def feed(tmp_path, monkeypatch):
    import json

    fixture = FixtureProvider()
    snapshot = fixture.history("UATA").model_dump(mode="json")
    snapshot["snapshot"].update(ticker="TEST", source="B5 contract test")
    snapshot["audit"] = {
        "dataset": "contract-test", "universe_revision": "u1", "calendar_revision": "cal1",
        "volume_unit": "shares", "turnover_unit": "IDR", "segment": "regular",
        "adjustment_revision": "raw1",
    }
    universe = fixture.universe.model_dump(mode="json")
    universe.update(
        mode="licensed", permission="operator_verified_redistribution", symbols=["TEST"],
        unavailable=[], source="B5 contract test", revision="u1",
        feed={
            "dataset": "contract-test", "approval_ref": "local-test-only",
            "usage": ["display", "storage", "derived"],
            "requests_per_minute": 12, "requests_per_day": 50,
            "calendar": {
                "revision": "cal1", "source": "deterministic calendar",
                "starts": "2026-01-01", "ends": "2026-12-31", "closures": ["2026-11-27"],
            },
            "corporate_actions": True,
        },
    )
    (tmp_path / "universe.json").write_text(json.dumps(universe))
    (tmp_path / "TEST.json").write_text(json.dumps(snapshot))
    monkeypatch.setenv("DESCHART_B3_PROVIDER", "licensed")
    monkeypatch.setenv("DESCHART_B3_UNIVERSE", str(tmp_path / "universe.json"))
    monkeypatch.setenv("DESCHART_B3_DATA_DIR", str(tmp_path))
    monkeypatch.setenv("DESCHART_B5_DATA_APPROVAL", "local-test-only")
    return tmp_path, snapshot, universe


def test_runtime_requires_explicit_approval(feed, monkeypatch):
    monkeypatch.delenv("DESCHART_B5_DATA_APPROVAL")
    with pytest.raises(ValueError, match="approval"):
        configured_provider()


def test_runtime_validates_units_revision_and_calendar(feed):
    import json

    path, snapshot, _ = feed
    adapter = configured_provider()
    assert adapter.history("test.jk").audit.volume_unit == "shares"
    assert adapter.universe.feed.calendar.expected(datetime(2026, 11, 27, 19, tzinfo=JAKARTA)) == date(2026, 11, 26)
    snapshot["audit"]["volume_unit"] = "lots"
    (path / "TEST.json").write_text(json.dumps(snapshot))
    with pytest.raises(ProviderFailure, match="invalid_snapshot"):
        configured_provider().history("TEST")


def test_adjusted_prices_require_provenance(feed):
    import json

    path, snapshot, _ = feed
    snapshot["snapshot"]["adjustment"] = "split"
    (path / "TEST.json").write_text(json.dumps(snapshot))
    with pytest.raises(ProviderFailure, match="invalid_snapshot"):
        configured_provider().history("TEST")
    snapshot["audit"]["adjustment_method"] = "Documented test split method"
    (path / "TEST.json").write_text(json.dumps(snapshot))
    assert configured_provider().history("TEST").snapshot.adjustment == "split"


def test_corporate_actions_require_source_revision_and_confirmed_status(feed):
    import json

    path, _, _ = feed
    adapter = configured_provider()
    with pytest.raises(ProviderFailure, match="corporate_actions_unavailable"):
        adapter.corporate_actions()
    record = {
        "source": "B5 contract test", "dataset": "contract-test", "universe_revision": "u1",
        "revision": "ca1", "published_at": "2026-11-26T17:00:00+07:00",
        "events": [{
            "id": "ca-1", "ticker": "TEST", "kind": "dividend", "status": "confirmed",
            "announced_at": "2026-11-26T16:00:00+07:00", "effective_date": "2026-12-01",
            "source_ref": "test notice 1", "cash_idr_per_share": "50.25",
        }],
    }
    (path / "corporate-actions.json").write_text(json.dumps(record))
    assert adapter.corporate_actions().events[0].ticker == "TEST"
    record["universe_revision"] = "u0"
    (path / "corporate-actions.json").write_text(json.dumps(record))
    with pytest.raises(ProviderFailure, match="corporate_actions_unavailable"):
        configured_provider().corporate_actions()


def test_upstream_daily_quota_and_circuit_share_request_budget(feed, monkeypatch):
    import json

    path, snapshot, universe = feed
    universe["feed"]["requests_per_day"] = 2
    (path / "universe.json").write_text(json.dumps(universe))
    monkeypatch.delenv("DESCHART_B3_DATA_DIR")
    monkeypatch.setenv("DESCHART_B3_FEED_URL", "https://feed.example.test")
    monkeypatch.setenv("DESCHART_B3_FEED_TOKEN", "mock-token")
    provider = configured_provider()
    seen = []

    def fail(request, timeout):
        seen.append(request.full_url)
        raise HTTPError(request.full_url, 503, "test", Message(), None)

    monkeypatch.setattr(provider._opener, "open", fail)
    with pytest.raises(ProviderFailure, match="provider_unavailable"):
        provider.history("TEST")
    with pytest.raises(ProviderFailure, match="provider_rate_limited"):
        provider.history("TEST")
    assert len(seen) == 2


def test_licensed_catch_up_persists_only_final_and_resumes(tmp_path, feed, monkeypatch):
    import json
    import os
    from uuid import uuid4

    from app.b3.jobs import Coordinator
    from app.b3.store import PostgresStore

    dsn = os.getenv("DESCHART_B3_TEST_DSN")
    if not dsn:
        pytest.skip("A disposable migrated PostgreSQL with verified TLS is required")

    _, snapshot, universe = feed
    source = "Synthetic B5 catch-up " + uuid4().hex
    universe["source"] = snapshot["snapshot"]["source"] = source
    (tmp_path / "universe.json").write_text(json.dumps(universe))
    provider = configured_provider()
    now = datetime(2026, 11, 30, 17, tzinfo=JAKARTA)
    monkeypatch.setattr(Coordinator, "now", lambda _: now)
    store = PostgresStore(dsn)
    coordinator = Coordinator(provider, store, 1, eod_enabled=True)
    target = date(2026, 11, 26)
    first = coordinator.enqueue("eod", target)
    coordinator.work(coordinator.scope)
    failed = store.job(coordinator.scope, first["id"])
    assert failed["status"] == "incomplete"
    assert store.published(coordinator.scope) == (None, [])
    assert coordinator.enqueue("eod", target)["attempt"] == 1
    archive = tmp_path / "sessions" / target.isoformat()
    archive.mkdir(parents=True)
    (archive / "TEST.json").write_text(json.dumps(snapshot))
    with store.connection() as conn:
        conn.execute("update deschart_market.b3_job set finished_at=now()-interval '90 seconds' where id=%s",
                     (first["id"],))
    retry = coordinator.enqueue("eod", target)
    assert retry["id"] == first["id"] and retry["attempt"] == 2
    coordinator.work(coordinator.scope)
    job, results = store.published(coordinator.scope)
    assert job["status"] == "complete"
    archive = store.profile(coordinator.scope, "TEST", results[0]["analysis_id"])
    assert archive["provenance"]["evaluation_session"] == str(target)
    assert archive["provenance"]["evaluated_at"] == now.isoformat()
    assert coordinator.enqueue("eod", target)["attempt"] == 2


def test_configured_scan_scope_is_explicit_and_keeps_the_full_lookup(feed):
    import json

    from app.b3.jobs import Coordinator
    from app.b3.store import JobConflict

    path, _, universe = feed
    universe["symbols"] = ["AAAB", "AAAC", "TEST"]
    universe["feed"]["scan_symbols"] = ["TEST", "AAAC"]
    (path / "universe.json").write_text(json.dumps(universe))
    provider = configured_provider()
    assert provider.universe.symbols == ("AAAB", "AAAC", "TEST")
    assert provider.universe.scan_symbols == ("TEST", "AAAC")
    store = type("Store", (), {"enqueue": lambda self, *args, **kwargs: args[4]})()
    with pytest.raises(JobConflict, match="scan_capacity"):
        Coordinator(provider, store, 1).enqueue("manual", date(2026, 11, 26))
    assert Coordinator(provider, store, 2).enqueue("manual", date(2026, 11, 26)) == ("TEST", "AAAC")


def test_manifest_read_does_not_wait_for_provider_network(feed, monkeypatch):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Event

    monkeypatch.delenv("DESCHART_B3_DATA_DIR")
    monkeypatch.setenv("DESCHART_B3_FEED_URL", "https://feed.example.test")
    monkeypatch.setenv("DESCHART_B3_FEED_TOKEN", "mock-token")
    provider = configured_provider()
    requested, release = Event(), Event()

    def slow_request(*args):
        requested.set()
        release.wait(5)
        raise ProviderFailure("provider_unavailable")

    monkeypatch.setattr(provider, "_download", slow_request)
    with ThreadPoolExecutor(max_workers=2) as pool:
        history = pool.submit(provider.history, "TEST")
        try:
            assert requested.wait(2)
            status = pool.submit(lambda: provider.universe.revision)
            assert status.result(timeout=1) == "u1"
        finally:
            release.set()
        with pytest.raises(ProviderFailure, match="provider_unavailable"):
            history.result(timeout=2)


def test_session_suspension_requires_matching_date_and_provenance(feed):
    import json

    path, _, _ = feed
    day = date(2026, 11, 26)
    directory = path / "sessions" / day.isoformat()
    directory.mkdir(parents=True)
    entry = directory / "TEST.json"
    entry.write_text('{"status":"suspended"}')
    with pytest.raises(ProviderFailure, match="invalid_snapshot"):
        configured_provider().history("TEST", session=day)
    certified_notice = {
        "status": "suspended", "ticker": "TEST", "session": "2026-11-26",
        "dataset": "contract-test", "universe_revision": "u1", "calendar_revision": "cal1",
        "published_at": "2026-11-26T17:00:00+07:00",
    }
    entry.write_text(json.dumps(certified_notice))
    with pytest.raises(ProviderFailure, match="^suspended$"):
        configured_provider().history("TEST", session=day)
    certified_notice["session"] = "2026-11-25"
    entry.write_text(json.dumps(certified_notice))
    with pytest.raises(ProviderFailure, match="invalid_snapshot"):
        configured_provider().history("TEST", session=day)
