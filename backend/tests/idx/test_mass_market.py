"""Control-path tests with synthetic prices. Real historical acceptance is a separate browser run."""

import json
from datetime import date
from types import SimpleNamespace

import pytest
from app.b3.market import ProviderFailure
from app.engines.b2.common import DailyBar
from app.idx import store
from test_eod import APPROVAL, AT, contract, envelope, final_dates
from tools.idx_market import Licensed, ingest


def test_real_feed_contract_incremental_retries_and_revision_pinning(tmp_path, monkeypatch):
    # Freeze the session calculation rather than requiring any live source.
    monkeypatch.setattr(store, "expected", lambda calendar: AT.date().isoformat())
    monkeypatch.setattr("tools.idx_market.expected", store.expected)
    monkeypatch.setenv("DESCHART_B5_DATA_APPROVAL", APPROVAL)
    path = tmp_path / "market.sqlite"
    provider = contract(tmp_path)
    file, original = envelope(provider, "A001", turnover=False)

    def feed():
        return Licensed(path, provider.manifest, provider.directory, False)

    run = ingest(path, feed())
    job = store.queue(path, 10)
    assert not store.step(path)
    with store.connect(path) as db:
        first = dict(
            db.execute("select * from coverage where import_id=? and ticker='A001'", (run,)).fetchone()
        )
        assert {r["traded_value_idr"] for r in store.observations(db, first["history"])} == {None}
        assert [
            (r["ticker"], r["freshness"]) for r in db.execute("select * from results order by ticker")
        ] == [("A001", "current"), ("A002", "unavailable")]
        assert (
            db.execute("select reason from coverage where ticker='A002'").fetchone()[0] == "missing_snapshot"
        )

    envelope(provider, "A002")
    file.unlink()
    resumed = ingest(path, feed())
    with store.connect(path) as db:
        assert (
            db.execute(
                "select count(*) from coverage where import_id=? and reason is null", (resumed,)
            ).fetchone()[0]
            == 2
        )
    # Same-session revision supplies just the tail. Older bars survive, old job is immutable.
    original["snapshot"]["candles"] = original["snapshot"]["candles"][-1:]
    original["snapshot"]["candles"][0]["close"] = 150
    file.write_text(json.dumps(original))
    corrected = ingest(path, feed(), refresh=True)
    with store.connect(path) as db:
        row = db.execute(
            "select * from coverage where ticker='A001' and import_id=?", (corrected,)
        ).fetchone()
        old = store.observations(db, first["history"])
        new = store.observations(db, row["history"])
        assert len(old) == len(new) == 80 and old[:-1] == new[:-1]
        assert old[-1]["close"] == 126 and new[-1]["close"] == 150
        assert db.execute("select import_id from scans where id=?", (job,)).fetchone()[0] == run
    file.write_text("{}")
    bad = ingest(path, feed(), refresh=True)
    with store.connect(path) as db:
        latest = db.execute("select * from coverage where ticker='A001' and import_id=?", (bad,)).fetchone()
        assert latest["history"] == row["history"] and latest["reason"] == "invalid_snapshot"
        assert store.freshness(latest, AT.date().isoformat(), historical=False) == "unverified"


def test_interrupted_ingest_and_scan_resume_without_publishing_partial_universe(tmp_path, monkeypatch):
    monkeypatch.setattr(store, "expected", lambda calendar: AT.date().isoformat())
    path = tmp_path / "market.sqlite"
    tickers = [f"T{i:03d}" for i in range(122)]
    calls = []

    def fetch(ticker):
        calls.append(ticker)
        if ticker == "T065":
            raise InterruptedError("simulated process exit")
        raise ProviderFailure("missing_snapshot")

    source = SimpleNamespace(
        source=store.ARCHIVE,
        calendar=None,
        symbols=tickers,
        identity="historical:pholenk",
        revision="test",
        signature="test",
        incremental=False,
        fetch=fetch,
        verify=lambda: None,
    )
    with pytest.raises(InterruptedError):
        ingest(path, source)
    with store.connect(path) as db:
        assert db.execute("select active from dataset").fetchone()[0] is None
    source.fetch = lambda ticker: (calls.append(ticker) or [], "raw", 0, ("test", None, None))
    run = ingest(path, source)
    assert len(calls) == len(set(calls)) + 1
    assert ingest(path, source) == run
    job = store.queue(path, 10, first_scan_id=10000)
    assert job == 10000
    assert store.step(path)
    assert store.queue(path, 10, first_scan_id=20000) == job
    with pytest.raises(ValueError, match="lain"):
        store.queue(path, 14)
    with store.connect(path) as db:
        assert db.execute("select processed from scans").fetchone()[0] == store.BATCH
    while store.step(path):
        pass
    with store.connect(path) as db:
        record = db.execute("select * from scans").fetchone()
        assert record["processed"] == 122 and record["status"] == "complete"
        retrieved = [
            r["ticker"] for offset in range(0, 122, 50) for r in store.page(db, record, offset, 50)["rows"]
        ]
        assert retrieved == tickers
        db.execute("update coverage set last_session='2026-05-29' where ticker='T121'")
        db.execute("update coverage set last_session='2026-05-28' where ticker='T120'")
        sorted_page = store.page(db, record, 0, 2, prefix="T", state="unavailable", sort="latest")
        assert sorted_page["total"] == 122
        assert [r["ticker"] for r in sorted_page["rows"]] == ["T121", "T120"]
        assert store.page(db, record, 2, 1, sort="latest")["rows"][0]["ticker"] == "T000"


def test_window_math_and_reset_after_missing_session():
    dates = final_dates(date(2026, 11, 27), 61)
    bars = [
        DailyBar(date=day, open=i + 2, high=i + 3, low=i + 1, close=i + 2, volume=1, finality="final")
        for i, day in enumerate(dates)
        if i != 55
    ]
    values = store.technical(bars, 10, None)
    # 10-day range spans 11 points; close is one below the high throughout.
    tail = values[54]
    assert tail["rsi"] == 100
    assert tail["ma50"] == 31.5 and tail["ma20"] == 46.5
    assert tail["k"] == pytest.approx(1000 / 11) and tail["d"] == pytest.approx(1000 / 11)
    assert all(values[-1][key] is None for key in ("rsi", "ma20", "ma50", "k", "d"))


def test_zio_export_private_only_metadata_and_ambiguous_volume(tmp_path):
    import gzip
    from contextlib import closing

    from tools.idx_zio_archive import ZioArchive

    file, meta = tmp_path / "bars.gz", tmp_path / "meta.json"
    with gzip.open(file, "wt") as out:
        out.write(
            "Ticker,Date,Open,High,Low,Close,Volume\n"
            "BBCA.JK,2026-05-25,10,12,8,10,0\nBBCA.JK,2026-05-26,10,12,8,11,100\n"
        )
    payload = {
        "version": 2,
        "updated_at_wib": "2026-05-26 18:00",
        "last_candle_date": "2026-05-26",
        "rows": 2,
        "n_tickers": 1,
    }
    meta.write_text(json.dumps(payload))
    with pytest.raises(ValueError, match="authorization"):
        ZioArchive(file, meta, confirmed=False)
    with closing(ZioArchive(file, meta, confirmed=True)) as source:
        bars, basis, rejected, origin = source.fetch("BBCA")
        assert len(bars) == 1 and bars[0].date == date(2026, 5, 26)
        assert rejected == 1 and basis == "split" and len(origin[0]) == 64
    meta.write_text(json.dumps({**payload, "rows": 3}))
    with pytest.raises(ValueError, match="metadata_mismatch"):
        ZioArchive(file, meta, confirmed=True)


def test_quota_stops_network_and_next_import_retries_missing_without_repeating_success(tmp_path, monkeypatch):
    path = tmp_path / "market.sqlite"
    symbols = ["A001", "A002", "A003", "A004"]
    calls = []
    bar = DailyBar(date=AT.date(), open=50, high=55, low=49, close=52, volume=10, finality="final")

    def fetch(ticker):
        calls.append(ticker)
        if len(calls) == 2:
            raise ProviderFailure("provider_rate_limited")
        return [bar], "raw", 0, ("v1", AT.isoformat(), AT.isoformat())

    source = SimpleNamespace(
        source="test",
        calendar=None,
        symbols=symbols,
        identity="test",
        signature="test",
        revision="test",
        incremental=True,
        fetch=fetch,
        verify=lambda: None,
    )
    first = ingest(path, source)
    assert calls == symbols[:2]
    with store.connect(path) as db:
        assert (
            db.execute(
                "select count(*) from coverage where import_id=? and reason='provider_rate_limited'", (first,)
            ).fetchone()[0]
            == 3
        )
    second = ingest(path, source)
    assert calls == [*symbols[:2], *symbols[1:]]
    assert ingest(path, source) == second


def test_ingestion_refuses_unrelated_existing_sqlite(tmp_path):
    path = tmp_path / "other.sqlite"
    with store.connect(path, create=True) as db:
        db.execute("create table unrelated(id integer)")
    with pytest.raises(ValueError, match="Unrecognized"):
        store.initialize(path, "test")
    with store.connect(path) as db:
        assert [r[0] for r in db.execute("select name from sqlite_schema")] == ["unrelated"]
