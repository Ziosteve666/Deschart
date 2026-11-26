from datetime import timedelta

import pytest
from app.engines.b2 import stochastic
from .data import prefix, sample


@pytest.mark.parametrize("base,delta,kind", [(125, 1, "GOLDEN_CROSS"), (180, -1, "DEATH_CROSS")])
def test_cross_from_tie_and_historical_color(base, delta, kind):
    s = sample([base] * 57 + [base + delta, base + delta * .5, base + delta])
    for count, expected_age in [(57, None), (58, 0), (59, 1), (60, None)]:
        snap = prefix(s, count)
        result = stochastic.analyze(snap, snap.as_of)
        if expected_age is None:
            assert result.status == "NO_SIGNAL"
        else:
            event, = result.items
            assert (event.kind, event.age_sessions, event.cross_date) == (kind, expected_age, s.candles[57].date)
            assert event.state == "CONFIRMED_EOD"
            assert event.k == pytest.approx(base - 100 + delta / 5)
            assert event.d == pytest.approx(base - 100 + delta / 25)
            assert event.adx is None and event.trend == "UNKNOWN"
    assert stochastic.analyze(s, prefix(s, 58).as_of).status == "INVALID_INPUT"


def test_preview_cannot_replace_eod_and_partial_volume_excluded():
    s = sample([125] * 57 + [126, 125.5])
    intraday = prefix(s, 58, True)
    event, = stochastic.analyze(intraday, intraday.as_of).items
    assert event.state == "DEVELOPING" and event.median_prior_turnover == 2.5e9
    next_day = prefix(s, 59, True)
    eod, = stochastic.analyze(next_day, next_day.as_of).items
    assert eod.state == "CONFIRMED_EOD" and eod.cross_date == intraday.candles[-1].date


def test_quality_and_insufficient_history():
    s = sample([125] * 57 + [126])
    assert stochastic.analyze(s, s.as_of + timedelta(days=8)).reasons == ("stale",)
    assert stochastic.analyze(s, s.as_of, stochastic.Settings(min_median_turnover=4e9)).status == "BLOCKED"
    short = prefix(s, 20)
    assert stochastic.analyze(short, short.as_of).reasons == ("insufficient_history",)
    data = s.model_dump()
    data["candles"][-1]["finality"] = "unknown"
    assert stochastic.analyze(data, s.as_of).reasons == ("unverified_finality",)
