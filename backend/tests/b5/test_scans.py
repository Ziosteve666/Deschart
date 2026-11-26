from datetime import date, datetime, timedelta
from types import SimpleNamespace

import pytest

from app.b3.analysis import Analysis
from app.b3.jobs import Coordinator
from app.b3.market import FixtureProvider
from app.b3.store import JobConflict
from app.b5.feed import FeedCalendar
from app.market_data.models import JAKARTA


def test_full_universe_over_capacity_refuses_to_create_partial_job():
    provider = FixtureProvider()
    store = SimpleNamespace(enqueue=lambda *args, **kwargs: pytest.fail("Unexpected partial job"))
    coordinator = Coordinator(provider, store, 3, full_universe=True)
    with pytest.raises(JobConflict, match="scan_capacity"):
        coordinator.enqueue("manual", provider.clock.date())


def test_verified_closure_and_missed_historical_session_use_same_calendar():
    provider = FixtureProvider()
    data = provider.history("UATA")
    calendar = FeedCalendar(revision="r1", source="local test", starts=date(2026, 1, 1),
                            ends=date(2026, 12, 31), closures=["2026-11-27"])
    closure = datetime(2026, 11, 27, 19, tzinfo=JAKARTA)
    live = Analysis().run(data, closure, calendar=calendar)
    assert live["status"] == "success"
    assert live["contracts"]["planner"]["items"][0]["session"] == "2026-11-30"
    later = closure + timedelta(days=4)
    assert Analysis().run(data, later, calendar=calendar)["status"] == "unavailable"
    archived = Analysis().run(data, later, calendar=calendar, target_session=data.snapshot.candles[-1].date)
    assert archived["status"] == "success"
    assert archived["provenance"]["evaluation_session"] == "2026-11-26"
    assert archived["provenance"]["evaluated_at"] == later.isoformat()


def test_target_session_rejects_future_candles():
    provider = FixtureProvider()
    data = provider.history("UATA")
    target = data.snapshot.candles[-2].date
    view = Analysis().run(data, provider.clock, target_session=target)
    assert view["status"] == "failed"
    assert not view["series"] and not view["markers"]


def test_b4_manual_can_progress_when_eod_is_disabled(monkeypatch):
    import os
    from uuid import uuid4

    from app.b3.store import PostgresStore

    dsn = os.getenv("DESCHART_B3_TEST_DSN")
    if not dsn:
        pytest.skip("A disposable migrated PostgreSQL with verified TLS is required")
    provider = FixtureProvider()
    provider.universe = provider.universe.model_copy(update={"source": "Synthetic pause " + uuid4().hex})
    store = PostgresStore(dsn)
    eod = Coordinator(provider, store, 5, eod_enabled=True)
    manual = Coordinator(provider, store, 5, owner_settings=True)
    target = provider.clock.date()
    pending = eod.enqueue("eod", target)
    scope = f"b4-account:{uuid4()}:{manual.scope}"
    new_job = manual.enqueue("manual", target, scope=scope)
    assert new_job["id"] != pending["id"]
    assert store.job(eod.scope, pending["id"])["status"] == "incomplete"
    manual.work(scope)
    assert store.job(scope, new_job["id"])["status"] == "partial"
