import json
from datetime import datetime, timedelta, timezone
import pytest
from app.market_data.provider import FileProvider, InvalidSnapshot, Unavailable, universe

BAR = dict(date="2026-06-12", open=10, high=13, low=9, close=12, volume=20)
SAMPLE = dict(ticker="TEST", source="synthetic-test-only", as_of="2026-06-12T04:00:00Z")


@pytest.mark.parametrize("bars", [
    [], [BAR, BAR], [BAR, dict(BAR, date="2026-06-11")],
    [dict(BAR, high=8)], [dict(BAR, close=0)], [dict(BAR, volume=-1)],
    [dict(BAR, close=float("nan"))], [{}], [dict(BAR, date="2026-06-13")],
])
def test_invalid(tmp_path, bars):
    (tmp_path / "TEST.json").write_text(json.dumps(dict(SAMPLE, candles=bars)))
    with pytest.raises(InvalidSnapshot):
        FileProvider(tmp_path).history("TEST")


def test_file_provider(tmp_path):
    provider = FileProvider(tmp_path)
    with pytest.raises(Unavailable):
        provider.history("TEST")
    with pytest.raises(ValueError):
        provider.history("../TEST")
    (tmp_path / "TEST.json").write_text(json.dumps(dict(SAMPLE, candles=[BAR])))
    data = provider.history("test.jk")
    assert data.snapshot_id == provider.history("TEST").snapshot_id
    assert data.quality(datetime(2026, 7, 1, tzinfo=timezone.utc), 20, timedelta(days=3)) == [
        "stale", "insufficient_history", "unconfirmed_bars"]
    assert "BBCA" in universe() and len(universe()) == 921


def test_engine_adapter_preserves_session_and_precision():
    from app.engines.input_frame import daily_frame
    from app.market_data.models import Snapshot
    sample = Snapshot(**SAMPLE, candles=[dict(BAR, close=12.123456789)])
    frame = daily_frame(sample)
    assert frame.index.name == "Date" and frame.index[0].date() == sample.candles[0].date
    assert frame.iloc[0].to_dict() == dict(Open=10, High=13, Low=9, Close=12.123456789, Volume=20)
