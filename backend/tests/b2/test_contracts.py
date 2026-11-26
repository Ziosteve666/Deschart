import json
from datetime import timedelta
from pathlib import Path

import pytest
from pydantic import ValidationError

from app.engines.b2 import rsi, stochastic, trade_planner as planner
from app.engines.b2.indicators import wilder_rsi
from app.engines.b2.presentation import present
from .data import prefix, sample
from .test_planner import market, reference, run
from .test_rsi import waves

EXPECTED = json.loads(Path(__file__).with_name("expected.json").read_text())


def test_independent_arithmetic_fixtures():
    # Given constant range 100..200, one +1 close changes slow K by 1/5 and D by 1/25.
    s = sample([125] * 57 + [126])
    signal, = stochastic.analyze(s, s.as_of).items
    for key, value in EXPECTED["stochastic"].items():
        actual = getattr(signal, key)
        assert actual == (pytest.approx(value) if isinstance(value, float) else value)
    example = EXPECTED["rsi10_seed"]
    values = wilder_rsi(example["closes"])
    assert values[:10] == [None] * example["first_index"]
    assert values[10:] == pytest.approx([example["seed"], example["next"]])
    for scenario, key in [(run(market())[0], "bow"), (run(market(1085))[1], "bob")]:
        assert scenario.model_dump(include=set(EXPECTED[key])) == EXPECTED[key]


def test_validated_owner_config(monkeypatch):
    s = waves()
    monkeypatch.delenv("DESCHART_RSI_CONFIG", raising=False)
    default = rsi.analyze(s, s.as_of)
    assert default.items[0].rsi_period == 10
    monkeypatch.setenv("DESCHART_RSI_CONFIG", '{"schema_version":"rsi-owner.v1","period":14}')
    changed = rsi.analyze(s, s.as_of)
    assert changed.config_id != default.config_id and changed.items[0].rsi_period == 14
    assert rsi.analyze(s, s.as_of).model_dump_json() == changed.model_dump_json()
    for bad in ["", "{}", '{"schema_version":"rsi-owner.v2","period":10}',
                '{"schema_version":"rsi-owner.v1","period":10,"min_gap":0}']:
        monkeypatch.setenv("DESCHART_RSI_CONFIG", bad)
        assert present(rsi.analyze(s, s.as_of)).notice == "Periode RSI belum dapat digunakan."
    for period in [True, 1, 257, 10.5, "10"]:
        with pytest.raises(ValidationError):
            rsi.OwnerConfig(schema_version="rsi-owner.v1", period=period)
    with pytest.raises(ValidationError):
        rsi.Settings(right=1)


@pytest.mark.parametrize("case,reason", [
    ("order", "invalid_snapshot"), ("gap", "session_gap"), ("unknown", "unverified_finality"),
    ("old", "stale"), ("missing_turnover", "missing_traded_value"), ("bad_value", "inconsistent_traded_value"),
    ("future", "acquired_after_evaluation"), ("early_final", "premature_finality"),
])
def test_shared_gate(case, reason):
    s = market()
    data = s.model_dump(mode="json")
    bars = data["candles"]
    now = s.as_of
    if case == "order":
        bars[-2], bars[-1] = bars[-1], bars[-2]
    elif case == "gap":
        bars.pop(-3)
    elif case == "unknown":
        bars[-1]["finality"] = "unknown"
    elif case == "old":
        now += timedelta(days=5)
        data["as_of"] = now
    elif case == "missing_turnover":
        del bars[-3]["traded_value_idr"]
    elif case == "bad_value":
        bars[-1]["traded_value_idr"] = 1
    elif case == "future":
        now -= timedelta(hours=1)
    elif case == "early_final":
        data["as_of"] = now.replace(hour=10)
    for analyze in (rsi.analyze, stochastic.analyze, planner.analyze):
        out = analyze(data, now)
        assert out.reasons == (reason,)
        view = present(out)
        assert view.notice and reason not in view.model_dump_json()
        assert not view.confirmed and not view.risk_warnings
        assert all(c.entry is None for c in view.scenarios)


def test_trade_value_threshold_uses_reported_amount_not_last_price():
    s = sample([125] * 57 + [126])
    data = s.model_dump()
    for bar in data["candles"]:
        bar.update(volume=9_000_000, traded_value_idr=999_999_999)
    assert stochastic.analyze(data, s.as_of).status == "BLOCKED"
    for bar in data["candles"]:
        bar["traded_value_idr"] = 1_000_000_000
    assert stochastic.analyze(data, s.as_of).items[0].median_prior_turnover == 1e9


def test_separate_risk_watch_and_intraday_groups():
    s = prefix(waves(), 69)
    view = present(rsi.analyze(s, s.as_of))
    assert [c.title for c in view.risk_warnings] == ["Divergence bearish · RSI 10"]
    assert all("bearish" not in c.title for c in (*view.confirmed, *view.watch))
    s = sample([125]*57 + [126, 125.5, 126])
    for n, age in [(58, 0), (59, 1)]:
        snap = prefix(s, n)
        result = stochastic.analyze(snap, snap.as_of)
        assert result.items[0].age_sessions == age
        assert present(result).watch[0].trend == "Tren belum dapat dinilai"
    preview = prefix(s, 58, True)
    view = present(stochastic.analyze(preview, preview.as_of))
    assert not view.confirmed and view.developing[0].status == "Belum terkonfirmasi"
    # A cross two exchange sessions ago does not reappear during today's session.
    preview = prefix(s, 60, True)
    assert not stochastic.analyze(preview, preview.as_of).items


def test_any_ticker_session_reference_and_intraday_plan():
    s = market().model_copy(update={"ticker": "ABCD"})
    ref = reference(s).model_copy(update={"ticker": "ABCD", "board": "special_monitoring", "exchange_tick": 5})
    assert planner.analyze(s, s.as_of, ref).items[0].status == "SETUP_VALID"
    assert planner.analyze(s, s.as_of, ref.model_copy(update={"exchange_tick": None})).reasons == ("missing_exchange_tick",)
    assert planner.analyze(s, s.as_of, ref.model_copy(update={"as_of": s.as_of + timedelta(seconds=1)})).reasons == ("reference_time_mismatch",)
    bar = s.candles[-1].model_copy(update={"date": ref.session, "finality": "provisional"})
    preview = prefix(s.model_copy(update={"candles": (*s.candles, bar)}), len(s.candles)+1, True)
    scenario = planner.analyze(preview, preview.as_of, ref).items[0]
    assert scenario.reasons == ("session_in_progress",) and scenario.status == "WAITING"


def test_net_rr_boundary_equality():
    # With no fees and Rp30 risk, Rp30 and Rp45 reward are the exact policy boundaries.
    for target, status in [(1110, "BLOCKED"), (1115, "WAITING"), (1125, "WAITING"), (1130, "SETUP_VALID")]:
        bob = run(market(1085, target=target), buy_fee=0, sell_fee=0)[1]
        assert (bob.entry, bob.stop, bob.status) == (1085, 1055, status)


def test_trend_direction_and_missing_strength():
    from app.engines.b2.indicators import trend

    up = sample(list(range(120,180))).candles
    down = sample(list(range(179,119,-1))).candles
    assert trend(up, True, 28, 20) == trend(down, False, 28, 20) == "TREND_FOLLOWING"
    assert trend(up, False, 28, 20) == trend(down, True, 28, 20) == "COUNTERTREND"
    assert trend(up, True, 10, 20) == "NEUTRAL"
    assert trend(up, True, None, 20) == trend(up[:40], True, 28, 20) == "UNKNOWN"


def test_planner_level_timing_and_versioned_serialization():
    s = market()
    for count in (51, 52, 53, 54):
        snap = prefix(s, count)
        cfg = planner.Settings(min_final_bars=30)
        out = planner.analyze(snap, snap.as_of, config=cfg)
        assert out.items[0].base is None if count < 53 else out.items[0].base.confirmed_at == s.candles[52].date
        payload = out.model_dump_json()
        assert type(out).model_validate_json(payload) == out
        assert (out.schema_version, out.engine_version) == ("b2.v1", "trade-planner.b2.2")
    snap = prefix(s, 53, True)
    assert planner.analyze(snap, snap.as_of, config=cfg).items[0].base is None
    assert planner.analyze(s, snap.as_of, config=cfg).reasons == ("acquired_after_evaluation",)
