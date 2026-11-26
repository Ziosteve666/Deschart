"""Internal legacy calculations from Zio-Quant 9d7ae84."""
import re
import pandas as pd
import ta
from .calendar import candle_is_final, now_wib
from .indicators import atr_pct
from .trade_planner import HIGH_VOL_ATR_PCT
MIN_BARS = 55                     # minimal candle agar MA50 bisa dihitung
MIN_PRICE = 70                    # filter harga
MIN_VALUE_RP = 1_000_000_000      # filter likuiditas (Rp 1 miliar)
BIG_MOVE_PCT = 10.0               # lonjakan/penurunan harian yg dianggap "kejar harga"
MIN_ADX = 20.0                    # di bawah ini PSAR dianggap tidak valid (sideways)
FLIP_LOOKBACK = 3                 # PSAR flip dianggap "baru" kalau <= 3 candle
 

def _fmt_ticker(ticker):
    formatted = str(ticker).strip().upper()
    if not formatted.endswith(".JK"):
        formatted = f"{formatted}.JK"
    return formatted


def _clean_df(df):
    """Rapikan DataFrame OHLCV (kolom datar, buang baris kosong)."""
    if df is None or len(df) == 0:
        return None
    df = df.copy()
    if isinstance(df.columns, pd.MultiIndex):
        df.columns = df.columns.get_level_values(0)
    for col in ("Open", "High", "Low", "Close", "Volume"):
        if col not in df.columns:
            return None
    df = df.dropna(subset=["Open", "High", "Low", "Close"])
    df["Volume"] = df["Volume"].fillna(0)
    return df if not df.empty else None

def _is_candle_final(df, now=None):
    """False kalau candle terakhir = hari ini (hari bursa) dan pasar belum tutup (WIB)."""
    try:
        return candle_is_final(pd.Timestamp(df.index[-1]).date(), now or now_wib())
    except Exception:
        return True


def _tags_from_notes(notes):
    """Catatan sinyal -> label pendek untuk kartu (tanpa angka poin, tanpa info volume)."""
    tags = []
    for n in notes[1:]:
        if n.startswith(("Vol ", "Volume ", "Candle hari ini", "Watchlist")):
            continue
        t = re.sub(r"\s*\((?:\+|-)?\d+\)$", "", n).strip()
        t = re.sub(r"PSAR diabaikan \(ADX.*\)", "PSAR diabaikan (ADX rendah)", t)
        tags.append(t)
    return tags


# =============================================================
# INTI PERHITUNGAN (menerima DataFrame, tidak download sendiri)
# =============================================================
def _process_core(ticker, df, include_early=False, now=None):
    formatted_ticker = _fmt_ticker(ticker)
    df = _clean_df(df)
    if df is None or len(df) < MIN_BARS:
        return None, None

    c0 = float(df["Close"].iloc[-1])
    c1 = float(df["Close"].iloc[-2])
    v0 = float(df["Volume"].iloc[-1])
    v1 = float(df["Volume"].iloc[-2])
    l0 = float(df["Low"].iloc[-1])
    h0 = float(df["High"].iloc[-1])
    val0 = c0 * v0

    # Persentase perubahan harga harian
    change_pct = ((c0 - c1) / c1) * 100 if c1 > 0 else 0.0

    # Filter Likuiditas: rata-rata nilai transaksi 20 hari minimal Rp 1 Miliar & Harga > 70
    avg_val20 = float((df["Close"] * df["Volume"]).rolling(window=20).mean().iloc[-1])
    if c0 <= MIN_PRICE or not (avg_val20 >= MIN_VALUE_RP):
        return None, None

    # Volume MA20 = rata-rata 20 hari SEBELUM hari yang dievaluasi
    vol_ma20 = df["Volume"].rolling(window=20).mean().shift(1)

    def vol_ratio(pos):
        m = vol_ma20.iloc[pos]
        v = df["Volume"].iloc[pos]
        return float(v / m) if (pd.notna(m) and m > 0) else 0.0

    # Indikator Stochastic (Custom 10, 5, 5)
    low_min10 = df["Low"].rolling(window=10).min()
    high_max10 = df["High"].rolling(window=10).max()

    diff = high_max10 - low_min10
    diff = diff.replace(0, float("nan"))  # harga flat -> tidak dihitung

    fast_k = 100 * ((df["Close"] - low_min10) / diff)
    df["stoch_k"] = fast_k.rolling(window=5).mean()
    df["stoch_d"] = df["stoch_k"].rolling(window=5).mean()

    # Indikator PSAR (kalau gagal dihitung -> tidak dapat poin PSAR)
    try:
        psar_ind = ta.trend.PSARIndicator(
            high=df["High"],
            low=df["Low"],
            close=df["Close"],
            step=0.02,
            max_step=0.2,
        )
        df["psar"] = psar_ind.psar()
        psar_ok = True
    except Exception:
        df["psar"] = float("nan")
        psar_ok = False

    psar_bull = (df["psar"] < df["Low"]).astype(bool)
    psar_bear = (df["psar"] > df["High"]).astype(bool)
    flip_bull = psar_bull & ~psar_bull.shift(1, fill_value=True)
    flip_bear = psar_bear & ~psar_bear.shift(1, fill_value=True)
    bull_flip_fresh = bool(flip_bull.iloc[-FLIP_LOOKBACK:].any())
    bear_flip_fresh = bool(flip_bear.iloc[-FLIP_LOOKBACK:].any())

    # ADX: PSAR hanya dipercaya kalau ada tren (bukan sideways)
    try:
        adx0 = float(
            ta.trend.ADXIndicator(
                high=df["High"], low=df["Low"], close=df["Close"], window=14
            ).adx().iloc[-1]
        )
    except Exception:
        adx0 = float("nan")
    adx_ok = pd.isna(adx0) or adx0 >= MIN_ADX

    # Konteks tren (MA20 / MA50)
    m20 = df["Close"].rolling(window=20).mean().iloc[-1]
    m50 = df["Close"].rolling(window=50).mean().iloc[-1]
    have_ma = pd.notna(m20) and pd.notna(m50)
    uptrend = bool(have_ma and c0 > m50 and m20 > m50)
    downtrend = bool(have_ma and c0 < m50 and m20 < m50)
    above_ma50 = bool(have_ma and c0 > m50)
    below_ma50 = bool(have_ma and c0 < m50)

    k0, d0 = df["stoch_k"].iloc[-1], df["stoch_d"].iloc[-1]
    k1, d1 = df["stoch_k"].iloc[-2], df["stoch_d"].iloc[-2]
    k2, d2 = df["stoch_k"].iloc[-3], df["stoch_d"].iloc[-3]
    k3, d3 = df["stoch_k"].iloc[-4], df["stoch_d"].iloc[-4]
    if any(pd.isna(x) for x in (k0, d0, k1, d1, k2, d2, k3, d3)):
        return None, None
    k0, d0, k1, d1, k2, d2, k3, d3 = (
        float(k0), float(d0), float(k1), float(d1),
        float(k2), float(d2), float(k3), float(d3),
    )
    psar0_bull = bool(psar_bull.iloc[-1]) and psar_ok
    psar0_bear = bool(psar_bear.iloc[-1]) and psar_ok

    final = _is_candle_final(df, now)
    tgl = pd.Timestamp(df.index[-1]).strftime("%Y-%m-%d")
    res_gc = None
    res_dc = None

    # =========================================================
    # 1. GOLDEN CROSS (BULLISH) - WAJIB HARI INI HIJAU (change_pct > 0)
    #    Skor maks 100: cross 30 + PSAR 20 + volume 15 + tren 20 + oversold 15
    # =========================================================
    is_green = change_pct > 0

    gc_today = is_green and (k1 < d1) and (k0 >= d0) and (k0 < 35)
    gc_yesterday = is_green and (k2 < d2) and (k1 >= d1) and (k0 >= d0) and (k1 < 35)
    gc_2days_ago = (
        is_green and (k3 < d3) and (k2 >= d2) and (k1 >= d1) and (k0 >= d0) and (k2 < 35)
    )
    is_almost_gc = (
        is_green and (k0 <= d0) and ((d0 - k0) <= 3.0) and (k0 < 35) and (v0 > v1) and (k0 > k1)
    )

    stoch_signal_gc = None
    if gc_today:
        stoch_signal_gc = {"type": "GC Hari Ini (H-0)", "score": 30, "code": "H0", "pos": -1, "k": k0}
    elif gc_yesterday:
        stoch_signal_gc = {"type": "GC Kemarin (H-1)", "score": 25, "code": "H1", "pos": -2, "k": k1}
    elif gc_2days_ago:
        stoch_signal_gc = {"type": "GC 2 Hari Lalu (H-2)", "score": 20, "code": "H2", "pos": -3, "k": k2}
    elif include_early and is_almost_gc:
        stoch_signal_gc = {"type": "Early Signal (Merapat)", "score": 10, "code": "EARLY", "pos": -1, "k": k0}

    if stoch_signal_gc:
        score = stoch_signal_gc["score"]
        notes = [stoch_signal_gc["type"]]

        # PSAR (hanya dipercaya kalau ADX cukup)
        if psar0_bull:
            if not adx_ok:
                notes.append(f"PSAR diabaikan (ADX {adx0:.0f} < {MIN_ADX:.0f}, sideways)")
            elif bull_flip_fresh:
                score += 20
                notes.append(f"PSAR Flip Bullish <={FLIP_LOOKBACK} candle (+20)")
            else:
                score += 10
                notes.append("PSAR Bullish (+10)")

        # Volume di hari cross (dibanding rata-rata 20 hari sebelumnya)
        vr = vol_ratio(stoch_signal_gc["pos"])
        vol_pending = (not final) and stoch_signal_gc["pos"] == -1
        if vol_pending:
            notes.append("Volume hari ini belum final (tidak dihitung)")
        elif vr >= 1.5:
            score += 15
            notes.append(f"Vol {vr:.1f}x MA20 (+15)")
        elif vr >= 1.0:
            score += 8
            notes.append(f"Vol {vr:.1f}x MA20 (+8)")

        # Konteks tren
        if uptrend:
            score += 20
            notes.append("Pullback di Uptrend (+20)")
        elif above_ma50:
            score += 10
            notes.append("Di atas MA50 (+10)")
        elif have_ma:
            notes.append("Reversal di Downtrend (+0)")

        # Kedalaman oversold saat cross
        if stoch_signal_gc["k"] < 20:
            score += 15
            notes.append("Oversold dalam %K<20 (+15)")
        else:
            score += 8
            notes.append("Zona oversold %K<35 (+8)")

        # Penalti kejar harga
        if change_pct >= BIG_MOVE_PCT:
            score -= 15
            notes.append(f"Lonjakan >={BIG_MOVE_PCT:.0f}% (-15)")

        if stoch_signal_gc["code"] == "EARLY":
            notes.append("Watchlist: belum cross")
        if not final:
            notes.append("Candle hari ini belum final")

        score = max(0, min(100, score))

        res_gc = {
            "Ticker": formatted_ticker.replace(".JK", ""),
            "Harga": int(c0),
            "Change (%)": round(change_pct, 2),
            "Value (M)": round(val0 / 1_000_000_000, 2),
            "Stoch %K": round(k0, 1),
            "Stoch %D": round(d0, 1),
            "Score": score,
            "Detail Signal": " | ".join(notes),
            "_Tgl": tgl,
            "_Final": final,
            "_Kode": stoch_signal_gc["code"],
            "Signal": stoch_signal_gc["code"],
            "Vol x MA20": round(vr, 1),
            "Signal Tags": " | ".join(_tags_from_notes(notes)),
            "Candle Final": bool(final),
            "Data As Of": tgl,
            "Avg Value 20D (M)": round(avg_val20 / 1_000_000_000, 2),
        }

    # =========================================================
    # 2. DEAD CROSS (BEARISH) - WAJIB HARI INI MERAH (change_pct < 0)
    #    Cermin GC (skor negatif, maks -100): makin kuat makin negatif
    # =========================================================
    is_red = change_pct < 0

    dc_today = is_red and (k1 > d1) and (k0 <= d0) and (k0 > 70)
    dc_yesterday = is_red and (k2 > d2) and (k1 <= d1) and (k0 <= d0) and (k1 > 70)
    dc_2days_ago = (
        is_red and (k3 > d3) and (k2 <= d2) and (k1 <= d1) and (k0 <= d0) and (k2 > 70)
    )
    is_almost_dc = is_red and (k0 >= d0) and ((k0 - d0) <= 3.0) and (k0 > 70) and (k0 < k1)

    stoch_signal_dc = None
    if dc_today:
        stoch_signal_dc = {"type": "DC Hari Ini (H-0)", "score": -30, "code": "H0", "pos": -1, "k": k0}
    elif dc_yesterday:
        stoch_signal_dc = {"type": "DC Kemarin (H-1)", "score": -25, "code": "H1", "pos": -2, "k": k1}
    elif dc_2days_ago:
        stoch_signal_dc = {"type": "DC 2 Hari Lalu (H-2)", "score": -20, "code": "H2", "pos": -3, "k": k2}
    elif include_early and is_almost_dc:
        stoch_signal_dc = {"type": "Early DC Signal (Merapat)", "score": -10, "code": "EARLY", "pos": -1, "k": k0}

    if stoch_signal_dc:
        score = stoch_signal_dc["score"]
        notes = [stoch_signal_dc["type"]]

        # PSAR (hanya dipercaya kalau ADX cukup)
        if psar0_bear:
            if not adx_ok:
                notes.append(f"PSAR diabaikan (ADX {adx0:.0f} < {MIN_ADX:.0f}, sideways)")
            elif bear_flip_fresh:
                score -= 20
                notes.append(f"PSAR Flip Bearish <={FLIP_LOOKBACK} candle (-20)")
            else:
                score -= 10
                notes.append("PSAR Bearish (-10)")

        # Volume di hari cross
        vr = vol_ratio(stoch_signal_dc["pos"])
        vol_pending = (not final) and stoch_signal_dc["pos"] == -1
        if vol_pending:
            notes.append("Volume hari ini belum final (tidak dihitung)")
        elif vr >= 1.5:
            score -= 15
            notes.append(f"Vol {vr:.1f}x MA20 (-15)")
        elif vr >= 1.0:
            score -= 8
            notes.append(f"Vol {vr:.1f}x MA20 (-8)")

        # Konteks tren
        if downtrend:
            score -= 20
            notes.append("Lanjutan Downtrend (-20)")
        elif below_ma50:
            score -= 10
            notes.append("Di bawah MA50 (-10)")
        elif have_ma:
            notes.append("Koreksi di Uptrend (-0)")

        # Kedalaman overbought saat cross
        if stoch_signal_dc["k"] > 80:
            score -= 15
            notes.append("Overbought dalam %K>80 (-15)")
        else:
            score -= 8
            notes.append("Zona overbought %K>70 (-8)")

        # Penalti sudah turun tajam (kurang layak dikejar)
        if change_pct <= -BIG_MOVE_PCT:
            score += 15
            notes.append(f"Sudah turun >={BIG_MOVE_PCT:.0f}% (+15)")

        if stoch_signal_dc["code"] == "EARLY":
            notes.append("Watchlist: belum cross")
        if not final:
            notes.append("Candle hari ini belum final")

        score = min(0, max(-100, score))

        res_dc = {
            "Ticker": formatted_ticker.replace(".JK", ""),
            "Harga": int(c0),
            "Change (%)": round(change_pct, 2),
            "Value (M)": round(val0 / 1_000_000_000, 2),
            "Stoch %K": round(k0, 1),
            "Stoch %D": round(d0, 1),
            "Score": score,
            "Detail Signal": " | ".join(notes),
            "_Tgl": tgl,
            "_Final": final,
            "_Kode": stoch_signal_dc["code"],
            "Signal": stoch_signal_dc["code"],
            "Vol x MA20": round(vr, 1),
            "Signal Tags": " | ".join(_tags_from_notes(notes)),
            "Candle Final": bool(final),
            "Data As Of": tgl,
            "Avg Value 20D (M)": round(avg_val20 / 1_000_000_000, 2),
        }

    # Saham bergerak liar (ATR harian > HIGH_VOL_ATR_PCT, sama dgn Trade Planner/RSI/Trend Scanner):
    # angka indikator bisa beda jauh dari platform lain. Catatan saja, TIDAK memotong skor.
    if res_gc is not None or res_dc is not None:
        try:
            atr_now = float(atr_pct(df).iloc[-1])
        except Exception:
            atr_now = float("nan")
        vol_flag = {
            "ATR % Now": round(atr_now, 1) if atr_now == atr_now else None,
            "Volatile Tinggi": bool(atr_now == atr_now and atr_now > HIGH_VOL_ATR_PCT),
        }
        if res_gc is not None:
            res_gc.update(vol_flag)
        if res_dc is not None:
            res_dc.update(vol_flag)

    return res_gc, res_dc
