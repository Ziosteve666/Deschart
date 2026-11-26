import pytest

from app.engines.b2 import rsi
from app.engines.b2.indicators import wilder_rsi
from .data import prefix, sample


def waves(break_support=False):
    closes = [150] * 55 + [160, 130, 145, 158, 165, 154, 149, 144, 152, 160,
                            162, 163, 159, 150, 115 if break_support else 124, 150, 165]
    lows = [v - 1 for v in closes]
    highs = [v + 1 for v in closes]
    lows[62], highs[64] = 120, 180
    return sample(closes, lows=lows, highs=highs)


def test_wilder_seed_boundaries_and_recurrence():
    assert wilder_rsi([1] * 15, 14) == [None] * 14 + [50]
    assert wilder_rsi(list(range(15)), 14)[-1] == 100
    assert wilder_rsi(list(reversed(range(15))), 14)[-1] == 0
    # Three deltas +2,-1,+3 seed gain=5/3 loss=1/3. Next loss of 2 gives 10/18.
    assert wilder_rsi([10, 12, 11, 14, 12], 3) == pytest.approx([None]*3 + [100*5/6, 100*10/18])


def test_replay_and_intraday_confirmation_boundary():
    s = waves()
    for end, state in [(61, None), (62, "DEVELOPING"), (63, "DEVELOPING"), (64, "CONFIRMED")]:
        snap = prefix(s, end + 1)
        result = rsi.analyze(snap, snap.as_of)
        matches = [e for e in result.items if e.kind == "REGULAR_BULLISH"]
        if state is None:
            assert result.status == "NO_SIGNAL"
            continue
        event, = matches
        assert event.state == state
        assert event.first_pivot == s.candles[56].date and event.second_pivot == s.candles[62].date
        expected = s.candles[64].date if state == "CONFIRMED" else None
        assert event.pivot_confirmed_at == event.detected_at == expected
    partial = prefix(s, 65, provisional=True)
    event = rsi.analyze(partial, partial.as_of).items[0]
    assert (event.state, event.pivot_confirmed_at, event.detected_at) == ("DEVELOPING", None, None)


def test_opposing_signals_expiry_and_persistent_invalidation():
    s = waves()
    snap = prefix(s, 69)
    events = rsi.analyze(snap, snap.as_of).items
    assert [(e.kind, e.state) for e in events] == [
        ("REGULAR_BULLISH", "CONFIRMED"), ("REGULAR_BEARISH", "CONFIRMED")]
    assert rsi.analyze(s, s.as_of).items[0].state == "EXPIRED"
    broken = waves(True)
    event = rsi.analyze(broken, broken.as_of).items[0]
    assert (event.state, event.state_date) == ("INVALIDATED", broken.candles[69].date)


def test_hidden_bullish_and_provisional_oscillator_trigger():
    closes = [150] * 55 + [180, 170, 182, 190, 195, 182, 175, 164, 166, 167, 185, 190]
    lows = [c - 1 for c in closes]
    lows[56], lows[62] = 125, 135
    s = sample(closes, lows=lows)
    snap = prefix(s, 66, provisional=True)
    event, = [e for e in rsi.analyze(snap, snap.as_of).items if e.kind == "HIDDEN_BULLISH"]
    assert event.pivot_confirmed_at == s.candles[64].date and event.detected_at is None
    event, = [e for e in rsi.analyze(s, s.as_of).items if e.kind == "HIDDEN_BULLISH"]
    assert event.state == "CONFIRMED" and event.detected_at == s.candles[65].date


def test_calculation_failure_is_distinct(monkeypatch):
    def fail(*args):
        raise ArithmeticError("synthetic failure")
    s = waves()
    monkeypatch.setattr(rsi, "wilder_rsi", fail)
    assert rsi.analyze(s, s.as_of).status == "CALCULATION_ERROR"
    assert rsi.analyze(None, s.as_of).status == "DATA_UNAVAILABLE"
