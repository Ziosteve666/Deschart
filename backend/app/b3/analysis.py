"""Build a reproducible stock view from a single provider envelope."""
import os
from datetime import date, datetime

from app.b5.feed import FeedCalendar
from app.engines.b2 import presentation, rsi, stochastic, trade_planner
from app.engines.b2.common import Gate, SessionContext, validate_ohlcv
from app.engines.b2.indicators import adx, sma, trend, wilder_rsi
from app.market_data.models import JAKARTA
from .market import MarketData

VERSION = "b3.v1"
MISSING_MESSAGES = {
    "unsupported": "Saham ini belum tercakup oleh penyedia data.",
    "suspended": "Perdagangan saham ini tercatat sedang dihentikan.",
    "missing_snapshot": "Penyedia belum menerbitkan data saham ini.",
    "coverage_unavailable": "Penyedia belum mempunyai data saham ini.",
    "provider_unavailable": "Penyedia data belum dapat dihubungi.",
    "provider_rate_limited": "Penyedia sedang membatasi permintaan. Coba lagi nanti.",
    "universe_unavailable": "Daftar saham dari penyedia belum tersedia.",
    "session_mismatch": "Data memuat sesi setelah sesi yang dipilih.",
    "corporate_actions_unavailable": "Agenda resmi emiten belum tersedia pada sumber data ini.",
    "release_changed": "Publikasi data telah berubah. Muat ulang sebelum melanjutkan.",
    "session_incomplete": "Penyedia belum mengonfirmasi penutupan sesi ini.",
}


def reason_text(code: str) -> str:
    return MISSING_MESSAGES.get(code) or presentation.message((code,))


def price_series(bars, period, settings):
    """OHLCV indicators for a validated, contiguous series of exchange sessions."""
    closes = [bar.close for bar in bars]
    k, d = stochastic.series(bars, settings)
    values = zip(bars, sma(closes, 20), sma(closes, 50), wilder_rsi(closes, period), k, d, strict=True)
    return [{**bar.model_dump(mode="json"), "ma20": ma20, "ma50": ma50, "rsi": momentum, "k": ks, "d": ds}
            for bar, ma20, ma50, momentum, ks, ds in values]


class Analysis:
    def __init__(self, settings: dict | None = None):
        if settings is None:
            raw = os.getenv("DESCHART_RSI_CONFIG")
            period = rsi.OwnerConfig.model_validate_json(raw).period if raw is not None else 10
            settings = {"rsi": {"period": period}, "stochastic": {}, "planner": {}}
        self.rsi_owner_revision = settings.get("rsi_owner_revision")
        self.rsi = rsi.Settings.model_validate(settings["rsi"])
        self.stochastic = stochastic.Settings.model_validate(settings["stochastic"])
        self.planner = trade_planner.Settings.model_validate(settings["planner"])

    @property
    def config(self) -> dict:
        result = {key: getattr(self, key).model_dump(mode="json") for key in ("rsi", "stochastic", "planner")}
        if self.rsi_owner_revision is not None:
            result["rsi_owner_revision"] = self.rsi_owner_revision
        return result

    def run(self, data: MarketData, at: datetime, *, calendar: FeedCalendar | None = None,
            target_session: date | None = None, historical_prices: bool = False) -> dict:
        snapshot = data.snapshot
        sessions = SessionContext(calendar, target_session)
        stoch = stochastic.analyze(snapshot, at, self.stochastic, early_watch=True, sessions=sessions)
        divergence = rsi.analyze(snapshot, at, self.rsi, sessions=sessions)
        plan = trade_planner.analyze(snapshot, at, data.reference, self.planner, b3=True, sessions=sessions)
        results = {"stochastic": stoch, "rsi": divergence, "planner": plan}
        contracts = {key: value.model_dump(mode="json") for key, value in results.items()}
        tail = snapshot.candles[-1]
        price_status = "provisional" if tail.finality == "provisional" else "current"
        price_reason = None
        try:
            finalized = validate_ohlcv(snapshot, at, min(self.stochastic.max_age_days, self.rsi.max_age_days), sessions)
        except Gate as exc:
            price_reason = exc.reason
            if historical_prices and tail.finality == "final" and exc.reason in ("stale", "session_incomplete"):
                price_status = "historical"
                finalized = snapshot.candles
            else:
                price_status = "unavailable"
                finalized = ()
        expected = None
        if at.utcoffset() is not None:
            local = at.astimezone(JAKARTA)
            if sessions.covers(local.date()):
                expected = sessions.expected(local)
        current_trend = trend(finalized, True, adx(finalized, 14)[-1], 20) if finalized else "UNKNOWN"
        views = {key: presentation.present(value, b3=True, bullish_trend=current_trend)
                 .model_dump(mode="json", exclude_none=True) for key, value in results.items()}
        primary = {stoch.status, divergence.status}
        if "CALCULATION_ERROR" in primary or "INVALID_INPUT" in primary:
            status = "failed"
        elif "DATA_UNAVAILABLE" in primary:
            status = "unavailable"
        elif primary == {"BLOCKED"}:
            status = "skipped"
        else:
            status = "success"
        series = (price_series(snapshot.candles, self.rsi.period, self.stochastic)
                  if price_status != "unavailable" else [])
        markers = [
            {"date": event.cross_date.isoformat(),
             "label": "Golden Cross" if event.kind == "GOLDEN_CROSS" else "Death Cross"}
            for event in stoch.items
            if isinstance(event, stochastic.Signal) and event.state == "CONFIRMED_EOD"
        ]
        markers.extend({
            "date": event.detected_at.isoformat(),
            "label": presentation.divergence_title(event),
        } for event in divergence.items if event.detected_at is not None)
        provenance = {"snapshot_id": data.snapshot_id, "source": snapshot.source, "revision": data.revision,
                      "published_at": data.published_at.isoformat() if data.published_at else None,
                      "acquired_at": snapshot.as_of.isoformat(),
                      "session": snapshot.candles[-1].date.isoformat(), "finality": snapshot.candles[-1].finality,
                      "adjustment": snapshot.adjustment, "evaluated_at": at.isoformat()}
        provenance["ohlcv"] = {
            "status": price_status,
            "reason": price_reason,
            "expected_session": expected.isoformat() if expected else None,
        }
        if price_status == "historical":
            provenance["historical_prices"] = True
        if data.audit:
            provenance["audit"] = data.audit.model_dump(mode="json")
        if target_session:
            provenance["evaluation_session"] = target_session.isoformat()
        return {
            "version": VERSION, "ticker": snapshot.ticker, "status": status, "rsi_period": self.rsi.period,
            "provenance": provenance,
            "settings": self.config, "contracts": contracts, "views": views, "series": series, "markers": markers if series else [],
        }
