from app.engines.b2 import presentation, rsi, stochastic, trade_planner
from .data import prefix, sample
from .test_planner import market, reference
from .test_rsi import waves


def test_early_watch_only_while_converging_below_the_cross():
    s = sample([130] * 57 + [120] * 5 + [124, 130, 136])
    snap = prefix(s, 63)
    result = stochastic.analyze(snap, snap.as_of, early_watch=True)
    item, = result.items
    assert item.kind == "EARLY_WATCH" and item.cross_date is None
    assert item.d >= item.k and item.state == "WATCH"
    assert not presentation.present(result, b3=True).confirmed
    assert presentation.present(result, b3=True).early_watch[0].title == "Early Watch"
    assert stochastic.analyze(snap, snap.as_of).status == "NO_SIGNAL"
    preview = prefix(s, 63, True)
    assert not stochastic.analyze(preview, preview.as_of, early_watch=True).items


def test_hidden_bullish_without_uptrend_stays_in_watch():
    s = waves()
    result = rsi.analyze(s, s.as_of)
    event = result.items[0].model_copy(update={
        "kind": "HIDDEN_BULLISH", "state": "CONFIRMED", "trend": "NEUTRAL",
    })
    result = result.model_copy(update={"items": (event,)})
    view = presentation.present(result, b3=True)
    assert not view.confirmed and view.watch[0].confirmation_date == event.detected_at
    uptrend = result.model_copy(update={"items": (event.model_copy(update={"trend": "TREND_FOLLOWING"}),)})
    assert presentation.present(uptrend, b3=True, bullish_trend="TREND_FOLLOWING").confirmed
    reversed_trend = presentation.present(uptrend, b3=True, bullish_trend="COUNTERTREND")
    assert not reversed_trend.confirmed and reversed_trend.watch[0].trend == "Tren turun"


def test_planner_rejects_unverified_tick_outside_edition_and_reports_volume():
    s = market(1085)
    result = trade_planner.analyze(s, s.as_of, reference(s), b3=True)
    bob = result.items[1]
    assert bob.breakout_volume_ratio == 1 and bob.entry_zone == (1085, 1085)
    assert result.engine_version == "trade-planner.b3.1"
    assert bob.status == "SETUP_VALID"
