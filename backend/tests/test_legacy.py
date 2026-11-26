"""Golden outputs generated from supplied frames on Zio-Quant 9d7ae84."""
import json
from pathlib import Path
from datetime import datetime
import numpy as np
import pandas as pd
import pytest

from app.engines import rsi, stochastic, trade_planner
from app.engines.calendar import WIB

NOW = datetime(2026, 6, 12, 12, tzinfo=WIB)
GOLDEN = Path(__file__).with_name("legacy_golden.json")


def frame(seed):
    rng = np.random.default_rng(seed)
    close = 1000 + rng.normal(0, 17, 120).cumsum()
    opening = close + rng.normal(0, 6, 120)
    bars = pd.DataFrame({
        "Open": opening, "High": np.maximum(opening, close) + 6,
        "Low": np.minimum(opening, close) - 6, "Close": close,
        "Volume": rng.integers(4_000_000, 20_000_000, 120),
    }, index=pd.bdate_range(end=NOW.date(), periods=120, name="Date"))
    return bars


def outputs(seed, stoch, divergence, planner):
    bars = frame(seed)
    plan = planner.TradePlanner("TEST.JK")
    plan.fetch_and_prepare_data(bars)
    result = [stoch._process_core("TEST", bars, True, NOW),
              divergence.detect_rsi_patterns_and_score("TEST.JK", bars, NOW),
              plan.generate_trade_plan().to_dict(orient="records")]
    return json.loads(json.dumps(result, default=str))


def test_golden(monkeypatch):
    monkeypatch.setattr(trade_planner, "now_wib", lambda: NOW)
    for seed, expected in json.loads(GOLDEN.read_text()).items():
        assert outputs(int(seed), stochastic, rsi, trade_planner) == expected


def test_edges():
    for bars in [frame(0).iloc[:0], frame(1).iloc[:19]]:
        assert stochastic._process_core("TEST", bars) == (None, None)
        assert rsi.detect_rsi_patterns_and_score("TEST", bars) is None
        with pytest.raises(ValueError):
            trade_planner.TradePlanner().fetch_and_prepare_data(bars)
    bars = frame(3)
    bars.iloc[2, 1] = np.nan
    assert stochastic._clean_df(bars).index.equals(bars.index.delete(2))
    assert rsi.calculate_rsi(bars.Close).first_valid_index() == bars.index[9]
