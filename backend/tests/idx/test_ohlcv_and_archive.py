from datetime import timedelta
import gzip
import json

import pytest

from app.b3.analysis import Analysis
from app.b3.market import FixtureProvider
from app.engines.b2 import rsi, stochastic
from app.engines.calendar import previous_trading_day

FIXTURE = FixtureProvider()
AT = FIXTURE.clock


def test_price_series_remains_available_when_signal_engine_reports_unavailable(monkeypatch):
    data = FIXTURE.history("UATA")
    unavailable = stochastic.analyze(None, AT).model_copy(update={"reasons": ("invalid_snapshot",)})
    monkeypatch.setattr(stochastic, "analyze", lambda *args, **kwargs: unavailable)
    view = Analysis().run(data, AT)
    assert view["provenance"]["ohlcv"]["status"] == "current"
    assert view["series"][-1]["k"] is not None
    assert view["series"][-1]["rsi"] is not None
    assert view["series"][-1]["ma50"] is not None
    assert view["contracts"]["stochastic"]["status"] == "DATA_UNAVAILABLE"


def test_missing_turnover_keeps_prices_but_never_confirms_liquidity():
    data = FIXTURE.history("UATA")
    bars = tuple(bar.model_copy(update={"traded_value_idr": None}) for bar in data.snapshot.candles)
    data = data.model_copy(update={"snapshot": data.snapshot.model_copy(update={"candles": bars})})
    view = Analysis().run(data, AT)
    assert view["provenance"]["ohlcv"]["status"] == "current"
    assert view["series"] and view["series"][-1]["traded_value_idr"] is None
    assert all(view["contracts"][name]["reasons"] == ["missing_traded_value"] for name in ("stochastic", "rsi"))
    assert not view["markers"]
    historical = Analysis().run(data, AT + timedelta(days=1), historical_prices=True)
    assert historical["provenance"]["ohlcv"]["status"] == "historical"
    assert historical["provenance"]["ohlcv"]["expected_session"] > historical["provenance"]["session"]
    assert historical["provenance"]["historical_prices"] and historical["series"]


def test_ohlcv_keeps_gap_validation_when_signal_contract_is_available(monkeypatch):
    data = FIXTURE.history("UATA")
    valid = rsi.analyze(data.snapshot, AT)
    monkeypatch.setattr(rsi, "analyze", lambda *a, **kw: valid)
    bars = data.snapshot.candles[:-2] + data.snapshot.candles[-1:]
    data = data.model_copy(update={"snapshot": data.snapshot.model_copy(update={"candles": bars})})
    view = Analysis().run(data, AT, historical_prices=True)
    assert view["provenance"]["ohlcv"] == {
        "status": "unavailable", "reason": "session_gap", "expected_session": AT.date().isoformat(),
    }
    assert view["series"] == []


def archive(tmp_path, *, zero_volume=False, stale_metadata=False):
    market = tmp_path / "market_data.csv.gz"
    final = previous_trading_day(AT.date())
    dates = [final]
    for _ in range(84):
        dates.append(previous_trading_day(dates[-1]))
    with gzip.open(market, "wt") as file:
        file.write("Ticker,Date,Open,High,Low,Close,Volume\n")
        for day in sorted(dates):
            for ticker in ("BBCA.JK", "BBRI.JK"):
                volume = 0 if zero_volume and day == final and ticker == "BBRI.JK" else 10000
                file.write(f"{ticker},{day},100,120,90,110,{volume}\n")
    metadata = tmp_path / "market_data_meta.json"
    metadata.write_text(json.dumps({
        "version": 2, "updated_at_wib": AT.strftime("%Y-%m-%d %H:%M"),
        "last_candle_date": (AT.date() if stale_metadata else final).isoformat(),
    }))
    return market, metadata, final


def test_zio_archive_reuses_private_bundle_and_reports_stale(tmp_path):
    from app.b6.csv_source import PersonalCsvProvider
    from tools.import_zio_private import import_archive

    market, metadata, final = archive(tmp_path)
    output = tmp_path / "private.json"
    report = import_archive(market, metadata, output, ("BBCA", "BBRI.JK"), at=AT)
    assert report["status"] == "historical"
    assert report["expected_session"] == AT.date().isoformat()
    assert report["last_candle"] == final.isoformat()
    assert report["tickers"]["BBRI"]["candles"] == 85
    provider = PersonalCsvProvider(output)
    assert provider.universe.mode == "personal_csv"
    candle = provider.history("bbca").snapshot.candles[-1]
    assert candle.date == final and candle.traded_value_idr is None


@pytest.mark.parametrize("problem,reason", [
    ("zero", "ambiguous_volume"), ("metadata", "archive_session_mismatch"),
])
def test_zio_archive_checks_zero_volume_and_source_metadata(tmp_path, problem, reason):
    from tools.import_zio_private import ArchiveError, import_archive

    market, metadata, _ = archive(tmp_path, zero_volume=problem == "zero", stale_metadata=problem == "metadata")
    output = tmp_path / "private.json"
    with pytest.raises(ArchiveError, match=reason):
        import_archive(market, metadata, output, ("BBCA", "BBRI"), at=AT)
    assert not output.exists()
