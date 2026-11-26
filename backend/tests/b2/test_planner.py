from datetime import date, timedelta

import pytest

from app.engines.b2 import trade_planner as plan
from app.engines.b2.indicators import atr
from .data import prefix, sample


def market(close=1005, target=1160):
    closes = [1030] * 65 + [close]
    lows, highs = [1010] * 66, [1050] * 66
    lows[50], highs[54], highs[60] = 1000, target, 1080
    lows[-1], highs[-1] = min(1010, close), max(1050, close)
    return sample(closes, lows=lows, highs=highs)


def reference(s):
    return plan.SessionReference(ticker="TEST", session=date(2026, 11, 27), board="main",
                                 previous_price=int(s.candles[-1].close), as_of=s.as_of)


def run(s, **config):
    return plan.analyze(s, s.as_of, reference(s), plan.Settings(**config)).items


def test_bow_and_bob_conditional_entries():
    s = market()
    bow, bob = run(s)
    assert (bow.status, bow.entry, bow.target) == ("SETUP_VALID", 1005, 1080)
    assert bow.target2 == 1160 and bob.target2 is None
    assert (bow.base.pivot_date, bow.base.confirmed_at) == (s.candles[50].date, s.candles[52].date)
    assert bob.reasons == ("await_breakout",)
    breakout = market(1085)
    bow, bob = run(breakout)
    assert (bob.status, bob.entry, bob.target) == ("SETUP_VALID", 1085, 1160)
    assert bob.stop < bob.base.price < bob.entry < bob.target
    assert bow.reasons == ("target_already_reached",)


def test_pending_or_broken_levels_do_not_become_bases():
    s = market()
    data = s.model_dump()
    for b in data["candles"]:
        b.update(high=1100, low=990)
    data["candles"][-1]["low"] = 980
    out = plan.analyze(data, s.as_of, reference(s))
    assert [e.reasons for e in out.items] == [("missing_confirmed_base",)] * 2
    data = s.model_dump()
    data["candles"][58].update(low=975, close=980)
    # A final close has broken the 1000 support. Only the newer 975 level can be used.
    bow = plan.analyze(data, s.as_of, reference(s)).items[0]
    assert bow.base.price == 975


@pytest.mark.parametrize("price,expected", [(199,1),(200,2),(499,2),(500,5),(1999,5),(2000,10),(4999,10),(5000,25)])
def test_tick_bands(price, expected):
    assert plan.tick_size(price) == expected
    assert plan.on_grid(503, 2, up=True) == 504 and plan.on_grid(503, 2, up=False) == 502


def test_atr_seed_gaps_and_missing_or_invalid_atr(monkeypatch):
    s = sample([100]*14 + [120], lows=[98]*14+[118], highs=[102]*14+[122])
    assert atr(s.candles) == pytest.approx([None]*13 + [4, (13*4+22)/14])
    s = market()
    for bad in (None, 0, -1, float("nan")):
        monkeypatch.setattr(plan, "atr", lambda bars: [bad])
        assert all(e.reasons == ("invalid_atr",) for e in run(s))


def test_net_risk_veto_and_stop_limit():
    s = market(1085)
    bob = run(s, buy_fee=0, sell_fee=0)[1]
    assert bob.status == "SETUP_VALID" and bob.net_rr == bob.gross_rr
    with_cost = run(s)[1]
    expected = (bob.target * .9975 - bob.entry * 1.0015) / (bob.entry * 1.0015 - bob.stop * .9975)
    assert with_cost.net_rr == pytest.approx(expected)
    assert run(s, buy_fee=.03, sell_fee=.03)[1].reasons == ("net_reward_below_veto",)
    assert run(s, max_stop_fraction=.001)[1].reasons == ("stop_outside_policy",)
    assert run(market(1085, target=1100))[1].status == "BLOCKED"
    assert run(s, eligible_rr=10)[1].reasons == ("insufficient_net_reward",)


def test_planner_quality_and_reference():
    s = market()
    assert all(e.status == "DATA_UNAVAILABLE" for e in plan.analyze(s, s.as_of + timedelta(days=8)).items)
    assert plan.analyze(s, s.as_of).items[0].reasons == ("verify_session_reference",)
    assert plan.analyze(s, s.as_of, reference(s).model_copy(update={"previous_price": 200})).reasons == (
        "reference_price_requires_reconciliation",)
    data = s.model_dump()
    del data["candles"][-1]["volume"]
    out = plan.analyze(data, s.as_of, reference(s))
    assert out.status == "DATA_UNAVAILABLE" and all(e.entry is None for e in out.items)
    assert all(e.status == "BLOCKED" for e in run(s, min_median_turnover=1e15))
