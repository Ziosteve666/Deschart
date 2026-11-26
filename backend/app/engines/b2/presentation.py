"""Indonesian investor copy and display groups for future B3 consumers."""
from datetime import date
from typing import Literal

from app.market_data.models import Record
from . import rsi, stochastic, trade_planner
from .common import Result

MESSAGES = {
    "acquired_after_evaluation": "Data ini baru tersedia setelah waktu penilaian.",
    "timezone_required": "Waktu penilaian belum jelas.",
    "unknown_adjustment": "Penyesuaian harga saham belum diketahui.",
    "calendar_unavailable": "Kalender bursa untuk tanggal ini belum tersedia.",
    "non_session_bar": "Ada harga yang tercatat di luar hari bursa.",
    "session_gap": "Ada hari bursa yang datanya belum lengkap.",
    "premature_finality": "Sesi belum selesai pada saat data diterima.",
    "unverified_finality": "Status penutupan perdagangan belum dapat dipastikan.",
    "stale": "Data belum mencakup penutupan bursa terbaru.",
    "stale_provisional": "Data sementara berasal dari sesi sebelumnya.",
    "insufficient_history": "Riwayat perdagangan belum cukup.",
    "insufficient_indicator_history": "Riwayat harga belum cukup untuk menghitung indikator.",
    "insufficient_liquidity_history": "Riwayat nilai transaksi belum cukup.",
    "missing_traded_value": "Nilai transaksi harian belum tersedia.",
    "inconsistent_traded_value": "Nilai transaksi tidak sesuai dengan harga dan volume.",
    "insufficient_liquidity": "Median nilai transaksi harian belum mencapai batas likuiditas.",
    "insufficient_cross_session_liquidity": "Likuiditas pada saat persilangan belum memenuhi syarat.",
    "no_final_session_volume": "Tidak ada volume perdagangan pada sesi terakhir.",
    "missing_snapshot": "Data saham belum tersedia.",
    "missing_data": "Data perdagangan belum lengkap.",
    "invalid_snapshot": "Ada data harga, volume, atau tanggal yang tidak sesuai.",
    "calculation_failed": "Hasil belum tersedia karena perhitungan terganggu.",
    "invalid_rsi_config": "Periode RSI belum dapat digunakan.",
    "undefined_stochastic": "Rentang harga belum cukup untuk menghitung Stochastic.",
    "raw_execution_prices_required": "Harga transaksi asli diperlukan untuk menghitung rencana.",
    "session_rule_coverage": "Aturan perdagangan untuk sesi ini belum terverifikasi.",
    "missing_exchange_tick": "Fraksi harga untuk saham dan sesi ini belum tersedia.",
    "inconsistent_exchange_tick": "Fraksi harga tidak cocok dengan aturan bursa.",
    "invalid_session_reference": "Acuan harga bursa belum dapat digunakan.",
    "session_reference_mismatch": "Acuan bursa berbeda saham atau tanggal.",
    "reference_time_mismatch": "Waktu acuan harga tidak sesuai dengan sesi yang dinilai.",
    "reference_price_requires_reconciliation": "Harga acuan bursa berbeda dari penutupan terakhir.",
    "non_integer_raw_close": "Harga penutupan perlu diperiksa kembali.",
    "invalid_atr": "Rentang pergerakan harga belum dapat dihitung.",
    "missing_confirmed_base": "Level harga acuan belum terkonfirmasi.",
    "missing_confirmed_target": "Resistance untuk target belum terkonfirmasi.",
    "stop_outside_policy": "Jarak Stop Loss melampaui batas risiko.",
    "target_already_reached": "Harga sudah mencapai atau melewati target pertama.",
    "net_reward_below_veto": "Potensi hasil setelah biaya terlalu kecil dibanding risikonya.",
    "insufficient_net_reward": "Risk/Reward setelah biaya belum mencapai batas kelayakan.",
    "await_pullback": "Tunggu harga mendekati Support.",
    "await_breakout": "Tunggu penutupan harga menembus Resistance.",
    "verify_session_reference": "Tunggu kepastian harga acuan dari bursa.",
    "session_in_progress": "Sesi masih berjalan. Level memakai penutupan sebelumnya.",
    "conditional_entry": "Syarat harga dan Risk/Reward terpenuhi pada harga masuk yang tertera.",
}


class Card(Record):
    title: str
    status: str
    detail: str
    signal_date: date | None = None
    trend: str | None = None
    entry: int | None = None
    stop: int | None = None
    target: int | None = None
    target2: int | None = None
    gross_rr: float | None = None
    net_rr: float | None = None


class View(Record):
    version: Literal["investor.id.v1"] = "investor.id.v1"
    ticker: str | None
    session: date | None
    notice: str | None = None
    confirmed: tuple[Card, ...] = ()
    watch: tuple[Card, ...] = ()
    risk_warnings: tuple[Card, ...] = ()
    developing: tuple[Card, ...] = ()
    developing_risk_warnings: tuple[Card, ...] = ()
    history: tuple[Card, ...] = ()
    scenarios: tuple[Card, ...] = ()


def message(reasons):
    return " ".join(MESSAGES.get(r, "Data perlu diperiksa kembali.") for r in reasons)


def present(result: Result) -> View:
    groups = {}
    notice = message(result.reasons) or None
    if result.status == "NO_SIGNAL":
        notice = "Belum ada sinyal pada sesi ini."
    for item in result.items:
        if isinstance(item, trade_planner.Scenario):
            status = {"SETUP_VALID": "Syarat terpenuhi", "WAITING": "Menunggu",
                      "BLOCKED": "Risiko terlalu tinggi", "DATA_UNAVAILABLE": "Data belum memadai"}[item.status]
            if item.reasons and "liquidity" in item.reasons[0]:
                status = "Likuiditas belum memadai"
            card = Card(title=item.kind, status=status, detail=message(item.reasons), signal_date=item.session,
                        entry=item.entry, stop=item.stop, target=item.target, target2=item.target2,
                        gross_rr=item.gross_rr, net_rr=item.net_rr)
            group = "scenarios"
        else:
            if isinstance(item, stochastic.Signal):
                bearish = item.kind == "DEATH_CROSS"
                title = "Death Cross" if bearish else "Golden Cross"
                detail = f"Persilangan terjadi pada H-{item.age_sessions}."
                when = item.cross_date
            elif isinstance(item, rsi.Signal):
                bearish = item.kind.endswith("BEARISH")
                direction = "bearish" if bearish else "bullish"
                pattern = "Hidden Divergence" if item.kind.startswith("HIDDEN") else "Divergence"
                title = f"{pattern} {direction} · RSI {item.rsi_period}"
                detail = "Waspadai potensi pelemahan harga." if bearish else "Pola harga dan RSI mengarah ke penguatan."
                when = item.detected_at or item.state_date
            else:
                raise TypeError("Unsupported B2 result item")
            group = "risk_warnings" if bearish else "confirmed"
            status = "Terkonfirmasi"
            if item.state == "DEVELOPING":
                group = "developing_risk_warnings" if bearish else "developing"
                status = "Belum terkonfirmasi"
            elif item.state in ("EXPIRED", "INVALIDATED"):
                group = "history"
                status = "Masa sinyal berakhir" if item.state == "EXPIRED" else "Sinyal gugur"
                when = item.state_date
                detail = "Masa berlaku pola sudah lewat." if item.state == "EXPIRED" else "Penutupan harga menembus batas pola."
            elif not bearish and item.trend in ("UNKNOWN", "COUNTERTREND"):
                group = "watch"
            context = {"TREND_FOLLOWING": "Searah tren turun" if bearish else "Searah tren naik",
                       "COUNTERTREND": "Melawan tren naik" if bearish else "Melawan tren turun",
                       "NEUTRAL": "Tren netral", "UNKNOWN": "Tren belum dapat dinilai"}[item.trend]
            card = Card(title=title, status=status, detail=detail, trend=context, signal_date=when)
        groups.setdefault(group, []).append(card)
    return View(ticker=result.ticker, session=result.evaluation_session, notice=notice, **groups)
