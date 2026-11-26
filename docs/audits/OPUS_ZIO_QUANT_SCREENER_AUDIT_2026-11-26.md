# DESCHART — Audit Screener Zio-Quant oleh Claude Opus

**Tanggal arsip:** 26 November 2026  
**Sumber:** laporan Claude Opus yang diberikan oleh founder  
**Repository sumber yang diklaim diaudit oleh Opus:** `Ziosteve666/Zio-Quant`, commit `9d7ae84`  
**Status:** AUDIT / REKOMENDASI — BUKAN IMPLEMENTASI, BUKAN HASIL BACKTEST, BELUM DISETUJUI SEBAGAI SPESIFIKASI FINAL  
**Kegunaan:** referensi wajib untuk perencanaan dan review rebuild Screener, RSI Divergence, dan Trade Planner oleh Codex.

> **Instruksi untuk Codex:** Baca laporan lengkap di bawah, lalu verifikasi ulang terhadap source Zio-Quant dan DESCHART yang aktual sebelum coding. Pisahkan defect yang terbukti dari rekomendasi parameter yang masih memerlukan validasi. Jangan menganggap pseudocode audit sebagai algoritma yang sudah teruji profitabilitas. Jangan ubah kode, migrasi, atau deploy tanpa instruksi implementasi dan persetujuan founder berikutnya.

---

## Laporan asli Claude Opus (diarsipkan utuh)

To stay strictly read-only (no local files), I'll read the Zio-Quant sources through the GitHub API instead of cloning.

# Review Algoritma Zio-Quant untuk DESCHART

Saya membaca kode `Ziosteve666/Zio-Quant` (commit `9d7ae84`) lewat GitHub API: `screener_stoch_psar.py`, `screener_rsi_divergence.py`, `trade_planner.py`, dan `market_data.py`. Tidak ada file yang dibuat, diubah, di-commit, atau dijalankan. Satu-satunya efek: repo Zio-Quant sekarang terhubung ke sesi ini untuk akses baca.

Dua file tidak saya baca karena keterbatasan kuota: `data/ihsg_tickers.py` (asal daftar ticker) dan `market_view.atr_pct`. Temuan tentang keduanya ditandai sebagai belum diverifikasi.

Tidak ada backtest yang dijalankan. Semua pernyataan tentang kualitas sinyal di bawah adalah hipotesis yang harus diuji.

---

## A. EXECUTIVE VERDICT

**STOCHASTIC: REVISE.** Rumus Stochastic 10,5,5 (SMA) dan deteksi cross sudah benar. Masalahnya ada di aturan pendukung: beberapa pengaman lolos otomatis saat data tidak ada (ADX kosong dianggap valid, status candle yang error dianggap final). Aturan "harus hijau" dicek di candle yang salah, dan likuiditas ikut menghitung candle intraday yang belum lengkap. Skor 0–100 terdengar seperti probabilitas padahal bobotnya tidak pernah dikalibrasi, jadi sebaiknya diganti klasifikasi.

**RSI DIVERGENCE: REVISE (berat).** Struktur polanya kuat: swing di Low/High, RSI diambil persis di candle swing, ada validasi garis harga, garis RSI, dan blok "kawah". Cacat utamanya repaint: swing T2 yang belum punya 2 candle kanan dan cross RSI di candle intraday tetap diberi label "Valid (GC Confirmed)". Ini bisa diperbaiki dengan state machine yang tegas, tidak perlu dibangun ulang.

**TRADE PLANNER: REVISE (lapisan validasi ditulis ulang).** Fraksi harga IDX, ATR Wilder, dan pemilihan support/resistance layak dipertahankan. Masalahnya, BOW dan BOB selalu dihasilkan dalam kondisi apa pun: data basi, likuiditas rendah, atau R:R < 1. Peringatan kritis hanya mengurangi skor maksimal 6 poin, sehingga plan dengan R:R < 1 tetap bisa mendapat label "🟡 Fair Setup" (maksimal 69 poin). Harus ada veto risiko yang mengalahkan skor.

---

## B. TEMUAN KODE YANG KRUSIAL

Kategori: **[CACAT]** = defect terkonfirmasi di kode · **[LEMAH]** = kelemahan desain · **[EMPIRIS]** = belum bisa dipastikan tanpa data.

### Lintas engine (data dan kesegaran)

| # | Temuan | Lokasi | Kelas |
|---|---|---|---|
| D1 | Screener Stochastic dan RSI tidak pernah memeriksa data basi. Saham yang disuspensi berminggu-minggu tetap bisa muncul sebagai sinyal "H-0". Hanya Trade Planner yang menghitung `data_stale`, dan itu pun hanya berupa info. | `_process_core`, `detect_rsi_patterns_and_score` | CACAT |
| D2 | Status "final" ditentukan oleh jam (`CANDLE_FINAL_TIME = 16:15`), bukan oleh konfirmasi dari penyedia data. Jika yfinance masih mengirim bar parsial setelah 16:15, bar itu dicap final. | `candle_is_final` | LEMAH / EMPIRIS |
| D3 | Kalender libur hanya berisi 2026–2027. Di luar tahun itu, `is_trading_day` menganggap hari libur sebagai hari bursa. Ada fungsi peringatan (`calendar_alert`), tetapi tidak ada pengaman yang memblokir. | `IDX_HOLIDAYS` | LEMAH |
| D4 | Rata-rata nilai transaksi 20 hari dan `vol_ratio` ikut menghitung candle hari ini yang belum lengkap. Akibatnya, saat scan intraday likuiditas terbaca terlalu rendah dan saham bisa terbuang. | ketiga engine | CACAT |
| D5 | Jika daftar ticker IHSG gagal dimuat, screener Stochastic diam-diam memakai `DEFAULT_SAHAM_LIST = ["ISAT.JK"]`, yaitu hanya 1 saham. Statusnya tercatat di `run_info`, tetapi hasilnya tampak seperti "tidak ada sinyal". | `run_stoch_psar_screener` | CACAT |
| D6 | Setiap engine mengunduh dan menghitung datanya sendiri (Trade Planner memakai `yf.Ticker().history` terpisah). Akibatnya hasil screener dan plan bisa berasal dari snapshot data yang berbeda. | — | LEMAH |
| D7 | Definisi swing tidak seragam. RSI memakai 2/2 dan menerima swing yang belum terkonfirmasi. Planner memakai 3/2 ditambah status "Developing". | `extract_swings` vs `_detect_swings` | LEMAH |
| D8 | Data berasal dari yfinance: tidak resmi, kena rate limit, dan penyesuaian split IDX kadang terlambat. Dengan `auto_adjust=False`, harga sudah disesuaikan split tetapi tidak disesuaikan dividen. | semua | EMPIRIS (blocker produksi) |

### Stochastic (`_process_core`)

| # | Temuan | Kelas |
|---|---|---|
| S1 | `adx_ok = pd.isna(adx0) or adx0 >= MIN_ADX`: jika ADX gagal dihitung, PSAR tetap mendapat +10/+20. Kondisi "tidak tahu" diperlakukan sebagai "lolos". | CACAT |
| S2 | `_is_candle_final` mengembalikan `True` saat terjadi exception. Kegagalan membaca status justru membuat candle dianggap final. | CACAT |
| S3 | `is_green = change_pct > 0` selalu dicek di candle terakhir, termasuk untuk sinyal H-1 dan H-2. Cross yang valid kemarin hilang jika hari ini merah, dan saat intraday statusnya bisa berubah-ubah. Selain itu, "hijau" di sini berarti close di atas close kemarin, sedangkan planner memakai close > open. | CACAT |
| S4 | Early signal mensyaratkan `v0 > v1`. Saat intraday, volume parsial dibandingkan dengan volume penuh kemarin, sehingga Early hampir tidak pernah muncul sebelum pasar tutup. | CACAT |
| S5 | Skor: komponen oversold selalu bernilai minimal +8 karena semua GC sudah mensyaratkan %K < 35, jadi tidak membedakan apa pun. Poin umur sinyal (30/25/20) mencampur kesegaran dengan kualitas. PSAR, ADX, dan tren MA saling berkorelasi tetapi dijumlahkan. Bobotnya tidak pernah divalidasi. | LEMAH |
| S6 | Reversal di downtrend hanya mendapat "+0" tanpa label sebagai sinyal melawan tren. | LEMAH |
| S7 | Rumus %K, %D, dan cross (`k1<d1 and k0>=d0`) sudah benar sesuai konvensi Stochastic. Volume pembanding `shift(1)` sudah benar (tidak ikut menghitung hari itu sendiri). | — (benar) |

### RSI Divergence (`screener_rsi_divergence.py`)

| # | Temuan | Kelas |
|---|---|---|
| R1 | `extract_swings`: jika `right_len == 0`, maka `is_right_ok = True`. Candle terakhir, atau candle yang baru punya 1 candle kanan, bisa menjadi T2. Hasilnya tetap berlabel "Valid (GC Confirmed)". Flag `T2 Confirmed` ada, tetapi tidak dipakai untuk menyaring hasil maupun label. | CACAT (repaint) |
| R2 | Cross RSI di atas EMA10 di candle terakhir yang belum final diterima sebagai konfirmasi. Hanya bagian volumenya yang dikecualikan. | CACAT |
| R3 | `if bullish_candidates: return ...`: jika ditemukan pola bullish, bearish tidak pernah dievaluasi. Sinyal yang bertentangan tersembunyi. | CACAT |
| R4 | `except Exception: return None`: error perhitungan tercatat sebagai "tidak ada pola", dan runner menghitungnya sebagai sukses. | CACAT |
| R5 | Pasangan T1/T2 dipilih berdasarkan skor tertinggi. Pemilihan pasangan jadi bergantung pada bobot yang belum divalidasi, dan T2 bisa berpindah dari hari ke hari. | LEMAH |
| R6 | Invalidasi hanya mengecek `latest_close < Low T2`, tidak mengecek close di antara T2 dan hari ini. | LEMAH (ringan) |
| R7 | RSI dihitung dengan `ewm(alpha=1/n, adjust=False, min_periods=n)`. Ini smoothing Wilder, tetapi seed awalnya berbeda dari RMA TradingView (yang memakai SMA). Pada data 6 bulan selisihnya mengecil, tetapi tidak nol. Periode 10 juga berbeda dari RSI(14) yang ditampilkan di chart DESCHART. | LEMAH (konvensi) |
| R8 | `calculate_mfi` memakai `pd.NA` di Series float. Ini berisiko memicu error yang kemudian tertelan oleh R4. Belum diverifikasi saat runtime. | EMPIRIS |

### Trade Planner (`TradePlanner`)

| # | Temuan | Kelas |
|---|---|---|
| T1 | Skor dan grade tidak dibatasi oleh peringatan kritis. R:R < 1 atau TP1 yang sudah terlewati hanya memotong `score_clean` maksimal 6 poin. Contoh: posisi 20 + tren 20 + candle 15 + volume 10 + kebersihan 4 = 69, yaitu "🟡 Fair Setup", padahal statusnya critical. | CACAT |
| T2 | BOW dan BOB selalu dibuat. Data basi hanya `info`, likuiditas < Rp1M dan ATR > 8% hanya `caution`, dan tidak ada status "tidak ada setup". | CACAT |
| T3 | `_detect_swings` versi Developing memperlakukan 2 candle terakhir sebagai swing walaupun candle kanannya kosong. High hari ini, bahkan saat intraday, bisa menjadi resistance dan dasar BOB. | CACAT (repaint) |
| T4 | Tren `"UNKNOWN": 8` poin lebih tinggi daripada `BELOW50: 5` dan `DOWN: 0`. Data yang tidak ada diberi nilai lebih baik daripada data yang buruk. | CACAT |
| T5 | ATR menghitung candle yang belum final. | LEMAH |
| T6 | `get_direction` memberi satu label BOB atau BOW (berdasarkan titik 50% range), padahal kedua plan tetap ditampilkan. Ini membingungkan pengguna. | LEMAH |
| T7 | Fraksi harga sudah sesuai aturan BEI (<200:1, <500:2, <2000:5, <5000:10, ≥5000:25). `sub_ticks` menangani batas antar-fraksi dengan benar, dan `floor_to_tick` untuk SL juga benar. | — (benar, KEEP) |
| T8 | R:R dihitung dari harga entry yang realistis, dan buffer SL = maks(3 tick, 0,5 ATR). Ini pendekatan yang masuk akal. | — (KEEP) |

---

## C. ALGORITMA FINAL YANG DIREKOMENDASIKAN

### C0. Gerbang bersama (dipakai semua engine, dihitung sekali per ticker per snapshot)

```text
FUNCTION build_feature_frame(ticker, snapshot):
  bars = snapshot.ohlcv[ticker]                        # split-adjusted, tidak dividend-adjusted
  provisional = (bars.last.date == today AND NOT snapshot.provider_final)
  final_bars  = bars without last if provisional else bars

  # --- DATA GATES (gagal = status DATA_UNAVAILABLE, bukan "tidak ada sinyal") ---
  REJECT "DATA_SHORT"   if len(final_bars) < 60
  REJECT "STALE"        if final_bars.last.date < expected_last_final_date(snapshot.as_of)
  REJECT "BAD_OHLC"     if any(low > min(open,close) or high < max(open,close) or price <= 0) in last 60
  REJECT "SUSPENDED"    if count(volume == 0 in last 20 final) > 2
  REJECT "CAL_MISSING"  if year(snapshot.as_of) not in holiday_calendar   # fail-closed

  # --- LIQUIDITY (hanya bar final) ---
  value_20   = median(close*volume over last 20 final bars)   # median: tahan lonjakan sehari
  REJECT "ILLIQUID"     if value_20 < 1_000_000_000 or final_bars.last.close <= 70

  compute on final_bars (+ provisional bar terpisah bila ada):
    MA20, MA50, ATR14 (Wilder, SMA seed), VolMA20 (shift 1),
    StochK/D(10,5,5), RSI14 (Wilder, SMA seed), RSI_EMA10, PSAR(0.02,0.2), ADX14
  trend = UP     if close>MA50 and MA20>MA50
          ABOVE50 if close>MA50
          DOWN   if close<MA50 and MA20<MA50
          BELOW50 otherwise
          UNKNOWN if MA50 is NaN      # UNKNOWN tidak pernah memberi nilai positif
  RETURN frame, provisional
```

Semua engine membaca frame ini. Jika ada exception, statusnya `CALC_ERROR` dan dihitung terpisah, tidak pernah menjadi `None` atau "tidak cocok".

### C1. Stochastic: tabel keputusan

| Keputusan | Rekomendasi | Alasan | Keyakinan | Validasi |
|---|---|---|---|---|
| Parameter 10,5,5 SMA | **KEEP** | Implementasinya benar dan sudah menjadi identitas produk | Tinggi (kode) · Belum diketahui (prediktif) | Bandingkan dengan 14,3,3 di data out-of-sample |
| Cross | **CHANGE**: `K[t-1] <= D[t-1] and K[t] > D[t]` | Aturan tie yang tegas, tidak tercatat ganda | Tinggi | Unit test |
| Zona GC: K[t] < 35 · DC: K[t] > 70 | **KEEP** sebagai gate | Inti strategi asli | Sedang | Sensitivitas: 20, 35, 50 |
| "Hijau" | **CHANGE**: dicek di bar cross, `close[t] > close[t-1]` | Menghapus S3 | Tinggi | Unit test |
| Jendela sinyal | **CHANGE**: hanya H-0 dan H-1. **REMOVE** H-2 | Sesuai spesifikasi DESCHART dan membatasi sinyal basi | Sedang | Bandingkan hasil H-0, H-1, H-2 |
| Early | **CHANGE**: hapus syarat `v0 > v1`, tampilkan di daftar "Pantau" terpisah | Menghapus S4 | Tinggi | — |
| PSAR | **CONTEXTUAL** (tidak wajib, tanpa poin) | Berkorelasi dengan tren MA | Sedang | Uji ablation |
| ADX kosong | **CHANGE**: status "ADX tidak tersedia", tidak pernah dianggap lolos | Menghapus S1 | Tinggi | Unit test |
| Volume, ATR, lonjakan ≥ 10% | **CONTEXTUAL** sebagai flag | Belum ada bukti untuk dijadikan gate | Sedang | Ablation |
| Downtrend | **KEEP** dalam hasil, dengan label kelas C "Melawan Tren" | Transparan, tidak disembunyikan | Tinggi | Bandingkan hasil per kelas |
| Skor 0–100 | **REMOVE** → kelas dan checklist | Bobot belum terkalibrasi dan menyesatkan | Tinggi | — |
| Dead Cross | **KEEP**, tampil sebagai "Peringatan Melemah" | Investor ritel IDX umumnya tidak bisa short | Tinggi | — |

```text
FUNCTION stochastic_scan(frame, provisional):
  K, D = frame.stochK, frame.stochD              # dihitung dari bar FINAL
  FOR age IN [0, 1]:                             # age 0 = bar final terakhir
     t = last_final - age
     IF K[t-1] <= D[t-1] AND K[t] > D[t] AND K[t] < 35 AND close[t] > close[t-1]:
        IF any(K[j] <= D[j] for j in t+1..last_final): CONTINUE      # sudah cross balik
        IF close[last_final] < low[t]:  state = INVALIDATED; CONTINUE
        signal = {type: GOLDEN_CROSS, age: age, cross_date: date[t], state: CONFIRMED_EOD}
        BREAK
  IF no signal AND D[last]-K[last] in [0,3] AND K[last] > K[last-1] AND K[last] < 35:
        signal = {type: EARLY_WATCH, state: WATCH}              # daftar "Pantau"

  IF provisional:                                 # scan intraday ~11:00 WIB
     evaluate the same rules with bar t = provisional bar
     → state = INTRADAY_PREVIEW; never persist to signal history; never becomes H-1

  class = A "Searah Tren"   if trend == UP
          B "Netral"        if trend in (ABOVE50, BELOW50)
          C "Melawan Tren"  if trend == DOWN
          U "Tren tidak diketahui" if trend == UNKNOWN
  flags = { psar: BULL/BEAR/NA, psar_fresh_flip<=3, adx: value or "N/A", adx<20 → "sideways",
            vol_ratio_on_cross (only if bar final), atr_pct>8 → "Volatil tinggi",
            change_on_cross>=10% → "Sudah melonjak" }
  ORDER BY class(A,B,C,U), age ASC, value_20 DESC          # deterministik, tanpa skor
  (Dead Cross = mirror: K>70, close[t] < close[t-1], label "Peringatan Melemah")
```

### C2. RSI Divergence: tabel keputusan dan state

| Keputusan | Rekomendasi | Alasan | Keyakinan | Validasi |
|---|---|---|---|---|
| Periode RSI | **CHANGE** ke RSI 14 Wilder (SMA seed); RSI10 tetap sebagai parameter untuk uji | Bisa dicocokkan pengguna di TradingView/Stockbit dan konsisten dengan chart DESCHART | Sedang (konvensi, bukan kualitas) | Bandingkan 10 vs 14 out-of-sample |
| Swing | **KEEP** 2 kiri / 2 kanan. Terkonfirmasi **hanya** jika sudah ada 2 bar FINAL di kanan | Menghapus R1 | Tinggi | Uji no-look-ahead |
| Basis harga | **KEEP** Low/High untuk swing; RSI diambil persis di bar swing | Sudah benar | Tinggi | — |
| Jarak T1–T2 5–25 bar, selisih minimal 3% dan 4 poin | **KEEP** sebagai baseline | Tidak ada bukti untuk mengubahnya | Rendah | Sensitivitas |
| Validasi garis harga, garis RSI, kawah, lantai/plafon | **KEEP** | Mengurangi pasangan yang asal-asalan | Sedang | Ablation |
| Pemilihan T1 | **CHANGE**: T1 = swing valid **terdekat** (bukan skor tertinggi) | Deterministik, tidak memilih-milih berdasarkan skor | Tinggi | — |
| Konfirmasi | **KEEP wajib**: RSI cross di atas EMA10(RSI) pada bar FINAL dalam jendela [T2, T2+5] dan setelah swing terkonfirmasi | Menghapus R2 | Tinggi | Uji transisi state |
| Hidden bullish | **CONDITIONAL**: hanya jika trend ∈ {UP, ABOVE50}, label "Lanjutan Tren" | Hidden divergence menurut definisinya adalah pola lanjutan tren | Sedang | Bandingkan dengan dan tanpa syarat tren |
| Bullish dan bearish | **CHANGE**: evaluasi keduanya, beri flag jika bertentangan | Menghapus R3 | Tinggi | — |
| Bearish | Ditampilkan sebagai "Peringatan" di daftar terpisah, tidak dicampur kandidat beli | Pengguna mayoritas mencari peluang beli | Tinggi | — |
| Skor | **REMOVE** → checklist (volume saat trigger, base T1–T2, jarak ke T2) | Bobot belum tervalidasi | Tinggi | — |

```text
STATES: NONE → DEVELOPING → CONFIRMED → (EXPIRED | INVALIDATED)

FOR each confirmed swing low T2 (right bars >= 2 FINAL), newest first, age_T2 <= 8:
   T1 = nearest earlier confirmed swing low with 5 <= gap <= 25
        passing floor, price-line, rsi-line, crater checks
   kind = REGULAR if Low[T2] <= Low[T1]*(1-0.03) and RSI[T2]-RSI[T1] >= 4 and RSI[T2] <= 30*
          HIDDEN  if Low[T2] >= Low[T1] and RSI[T1]-RSI[T2] >= 4 and 50<RSI[T2]<=75
                  and trend in (UP, ABOVE50)
   IF none: CONTINUE
   trigger = first FINAL bar j in [T2+2 .. T2+5] with RSI[j] > EMA[j] and RSI[j-1] <= EMA[j-1]
            (atau RSI sudah di atas EMA dan cross terjadi di T2..T2+1 → trigger = T2+2)
   IF any close in (T2, last_final] < Low[T2]:  state = INVALIDATED
   ELIF trigger exists:
        state = CONFIRMED, detected_at = date[trigger]
        IF last_final - trigger > 5: state = EXPIRED
   ELSE: state = DEVELOPING if last_final <= T2+5 else EXPIRED
   BREAK  (satu pola bullish terbaru per ticker)

Swing kandidat dengan right bars < 2, atau trigger di bar provisional:
   → state = DEVELOPING / INTRADAY_PREVIEW, label "Belum terkonfirmasi", tidak masuk riwayat.
Bearish = mirror di swing high (REGULAR RSI[T2] >= 70*, HIDDEN 30–50 dengan trend DOWN/BELOW50).
* ambang 30/70 dipakai untuk RSI14; jika RSI10 dipertahankan, gunakan nilai lama.
```

Untuk marker di chart (tanpa look-ahead): simpan `t1_date`, `t2_date`, `detected_at`, dan `rule_version`. Garis T1–T2 dan marker baru digambar di bar `detected_at`, tidak pernah mundur ke T2.

### C3. Trade Planner: validasi

| Keputusan | Rekomendasi | Keyakinan |
|---|---|---|
| Fraksi harga, ATR Wilder 14 (bar final), buffer SL maks(3 tick, 0,5 ATR) | **KEEP** | Tinggi |
| BOW dan BOB dievaluasi terpisah, masing-masing punya status sendiri | **KEEP** (dipisah tegas) | Tinggi |
| Swing "Developing" sebagai level | **REMOVE**. Level hanya dari swing terkonfirmasi (3/2). Jika tidak ada, statusnya `WAITING` | Tinggi |
| Skor dan grade | **REMOVE** → status, checklist, alasan | Tinggi |
| R:R minimum | Blokir jika < 1,0 · `SETUP_VALID` butuh ≥ 1,5 bersih setelah biaya. 1,0–1,5 → `WAITING`. Batas 1,5 bisa diubah lewat parameter | Sedang (ambang 1,5 empiris) |
| Biaya | Asumsi parameter: beli 0,15%, jual 0,25%. Ini angka umum broker IDX yang harus dikonfirmasi | Rendah |
| Label `get_direction` | **REMOVE** sebagai rekomendasi arah; tampilkan sebagai konteks "posisi dalam range" | Tinggi |
| Cakupan | Semua saham yang lolos gerbang data. Hasil screener menjadi konteks, bukan pemicu | Sedang |

```text
FUNCTION plan(frame, kind):            # kind ∈ {BOW, BOB}, data dari bar FINAL saja
  IF frame gate failed or ATR14 <= 0:        RETURN DATA_UNAVAILABLE(reason)
  c = last_final.close
  BLOCKERS = []

  IF kind == BOW:
     S = nearest CONFIRMED swing low with Low <= c                  (3 kiri/2 kanan)
     IF none: RETURN WAITING("Belum ada support terkonfirmasi")
     zone = [tick_round(min(Low_S, Body_S)), tick_round(max(Low_S, Body_S))]
     SL   = floor_tick(zone.min - max(3*tick, 0.5*ATR))
     entry= min(c, zone.max)                      # limit di zona
     IF c > zone.max + 1.0*ATR: status_hint = WAITING("Tunggu pullback ke zona")
     IF trend == DOWN and no CONFIRMED bullish signal (Stoch GC final / RSI CONFIRMED):
          status_hint = WAITING("Tren turun tanpa konfirmasi pembalikan")
  IF kind == BOB:
     R = nearest CONFIRMED swing high with High >= c, or the last broken one if c > all
     trigger = tick_round(High_R); zone = [trigger, add_ticks(trigger, 3)]
     SL   = floor_tick(trigger - max(3*tick, 0.5*ATR))
     IF c < trigger:      entry = add_ticks(trigger,1); status_hint = WAITING("Menunggu breakout")
     ELIF c <= zone.max + 0.5*ATR and breakout bar FINAL and vol_ratio >= 1.0: entry = c
     ELSE:                BLOCKERS += "Sudah terlewat jauh dari titik breakout (kejar harga)"

  TP1 = first resistance Body_Top - 1 tick with TP1 - entry >= max(2 ticks, 0.5*ATR), else entry + 1.5*ATR (label "proyeksi ATR")
  TP2 = next level >= TP1 + 0.75*ATR, capped at TP1 + 2*ATR
  risk = entry - SL; rr1_net = (TP1*(1-0.0025) - entry*(1+0.0015)) / (entry*(1+0.0015) - SL*(1-0.0025))

  # --- ABSOLUTE BLOCKERS (selalu menang atas apa pun) ---
  IF SL >= entry or TP1 <= entry:      BLOCKERS += "Level tidak konsisten"
  IF c <= SL:                          BLOCKERS += "Harga sudah di bawah stop loss"
  IF rr1_net < 1.0:                    BLOCKERS += "R:R di bawah 1:1"
  IF risk > 3*ATR:                     BLOCKERS += "Stop terlalu lebar (>3 ATR)"
  IF frame.value_20 < threshold:       BLOCKERS += "Likuiditas rendah"     (sudah di gate)
  IF provisional only (tidak ada bar final hari ini) → plan berdasar EOD kemarin, ditandai.

  IF BLOCKERS: RETURN BLOCKED(BLOCKERS)
  IF status_hint: RETURN WAITING(hint, levels)            # level tetap ditampilkan sebagai skenario
  IF rr1_net < 1.5: RETURN WAITING("R:R belum memadai (<1,5)")
  RETURN SETUP_VALID(levels, rr1_net, rr2, risk_pct,
         cautions=[ATR%>8, risk<0.5*ATR ("stop rawan kena noise"), trend DOWN, bearish candle,
                   ekor atas panjang, TP1 < 1,5% dari entry])
```

Urutan tampilan di layar: **Blocker → Status → Peringatan → Level**, tanpa grade.

---

## D. ARSITEKTUR INTEGRASI DESCHART

**Alur kerja.** Universe → Snapshot OHLCV → Validasi → Feature frame (sekali per ticker) → Stochastic dan RSI → Hasil scan (disimpan) → Stock Profile (snapshot yang sama) → KLineChart → Trade Planner (on-demand, di-cache) → keputusan pengguna.

1. **Universe.** Job harian (pagi) mengambil daftar emiten BEI aktif dan menyimpannya dengan `universe_version`. Jika sinkronisasi gagal, pakai versi terakhir yang berhasil dan tandai `STALE_UNIVERSE`. Tidak boleh ada fallback ke daftar statis berisi 1 saham.

2. **Snapshot.**
   - **EOD:** job berjalan setelah 16:30 WIB. Snapshot baru dicap `FINAL` jika bar hari ini tersedia dari penyedia dan volumenya tidak berubah di dua pembacaan berselang 10–15 menit. Jika belum, retry sampai batas waktu, lalu tandai `PARTIAL`. Setiap snapshot punya `snapshot_id`, `as_of`, `mode`, dan cakupan (berhasil/gagal/dilewati per ticker).
   - **Intraday (~11:00):** dibuat saat ada permintaan Scan Sekarang, dengan lock single-flight. Jika snapshot intraday masih berumur < 10 menit, pakai ulang snapshot itu dan jangan unduh ulang. Snapshot intraday tidak pernah menimpa EOD.

3. **Eksekusi screener.** Satu pass per ticker: `build_feature_frame` dipanggil sekali, lalu kedua engine membaca frame yang sama. Hasilnya disimpan dalam daftar terpisah per engine, dengan flag silang ("juga muncul di RSI"). Setiap baris menyimpan `snapshot_id`, `rule_version`, `state`, `age`, `event_dates`, `flags`, dan `reason`. Status `DATA_UNAVAILABLE` dan `CALC_ERROR` dihitung dan ditampilkan sebagai metrik terpisah.

4. **Job dan progress.** `POST /scans {mode}` mengembalikan `job_id`. Jika ada job dengan mode yang sama sedang berjalan, kembalikan job yang sama. Frontend melakukan polling ke `GET /scans/{id}` untuk membaca fase, jumlah ticker yang diproses, berhasil, gagal, dan dilewati. Hasil terakhir yang sudah selesai tetap bisa dibaca selama scan baru berjalan.

5. **Stock Profile.** `GET /stocks/{t}?snapshot_id=` mengembalikan candle, seri indikator dari Python (MA20/50, RSI14, EMA RSI, Stoch K/D, volume), dan daftar event (cross, T1/T2/`detected_at`). KLineChart hanya menggambar seri dan event ini dan tidak menghitung indikator sendiri. Overlay analisis memakai `groupId` terpisah dari gambar pengguna, sehingga coretan pengguna tidak pernah dihapus saat overlay diperbarui.

6. **Trade Planner.** `GET /stocks/{t}/plan?snapshot_id=` menghitung BOW dan BOB secara terpisah. Hasilnya di-cache per (ticker, snapshot_id, rule_version). Status yang dikembalikan: `SETUP_VALID`, `WAITING`, `BLOCKED`, atau `DATA_UNAVAILABLE`.

7. **Komponen minimum.**
   - API: FastAPI.
   - Satu worker antrean job (RQ, Celery, atau cron sederhana).
   - Database Postgres/Supabase untuk metadata, snapshot, hasil, dan event. OHLCV boleh disimpan sebagai parquet di object storage.
   - Kalender libur dikelola sebagai data, bukan kode, dan sistem menolak berjalan (fail-closed) jika tahunnya belum diisi.

   Yang berjalan di latar belakang: sinkronisasi universe, ingest dan scan EOD. Yang berjalan on-demand: scan intraday, plan, dan seri indikator Stock Profile (di-cache).

8. **Blocker eksternal.** Yahoo/yfinance tidak memiliki lisensi untuk redistribusi komersial, kena rate limit, dan penyesuaian split IDX kadang meleset. Harus ada keputusan penyedia data resmi atau berlisensi sebelum produksi. Ketersediaan data intraday jam 11:00 dan jeda waktunya juga harus dikonfirmasi dengan penyedia tersebut.

---

## E. PRIORITAS IMPLEMENTASI

**Checkpoint 0 (sebelum mengubah apa pun):** bekukan satu dataset OHLCV historis. Simpan output ketiga engine saat ini sebagai golden file. Setiap perubahan di bawah dibandingkan dengan golden file ini, satu aturan per commit.

**P0 — wajib diperbaiki:**
- Semua pengaman yang lolos otomatis harus berbalik menolak (fail-closed): S1 (ADX), S2 (status final), T4 (`UNKNOWN`), R4/D5 (error dan fallback ticker), D3 (kalender).
- Gerbang data basi dan suspensi di semua engine (D1).
- Likuiditas dan volume hanya dari bar final (D4, S4).
- RSI: hanya swing terkonfirmasi 2 bar final yang boleh berlabel CONFIRMED; trigger di bar provisional tidak boleh (R1, R2). Bullish dan bearish dievaluasi keduanya (R3).
- Planner: veto blocker di atas skor, status `BLOCKED`/`WAITING`, level dari swing terkonfirmasi saja (T1, T2, T3).
- Aturan "hijau" dicek di bar cross (S3).

**P1 — penting:**
- Feature frame dan `snapshot_id` bersama untuk semua engine.
- State machine RSI lengkap dengan `detected_at`.
- Mengganti skor dengan kelas dan checklist.
- RSI14 dengan seed SMA, RSI10 tetap sebagai parameter.
- Chart DESCHART membaca seri dari Python.
- API job scan dengan dedupe.

**P2 — nanti:**
- Migrasi ke penyedia data berlisensi.
- Penyempurnaan aturan hidden divergence.
- Kalibrasi parameter dari hasil validasi.
- Biaya dan slippage berdasarkan data broker.

---

## F. PERTANYAAN YANG HANYA BISA DIJAWAB DENGAN DATA

**Metode validasi bersama untuk semua pertanyaan di bawah:**
- Data: 3–5 tahun data harian IDX yang sudah disesuaikan split, termasuk saham yang sudah delisting atau disuspensi (menghindari survivorship bias). Universe dibentuk ulang per tanggal sesuai kondisi saat itu.
- Simulasi: sinyal dibangkitkan bar demi bar tanpa look-ahead, entry di open bar berikutnya, biaya 0,15% beli + 0,25% sel, dan slippage 1 tick.
- Ukuran hasil per sinyal: forward return 5, 10, dan 20 hari, MFE/MAE, dan persentase TP1 yang tercapai sebelum SL.
- Pembanding: sampel acak dengan bulan dan likuiditas yang setara.
- Pembagian data: tuning di periode awal (in-sample), penilaian di periode akhir (out-of-sample) yang hanya disentuh sekali. Hasil dipecah per rezim pasar (IHSG naik, turun, sideways).

| Pertanyaan | Baseline awal | Kriteria terima / tolak |
|---|---|---|
| 10,5,5 vs 14,3,3; ambang zona 35 | 10,5,5; K < 35 | Pertahankan jika distribusi return 10 hari out-of-sample lebih baik dari pembanding acak dengan interval kepercayaan bootstrap yang tidak melewati nol |
| Apakah PSAR, ADX, dan volume menambah nilai | Hanya konteks | Jadikan gate hanya jika ablation menunjukkan perbaikan konsisten di ≥ 2 dari 3 rezim |
| Apakah Early signal berguna | Daftar "Pantau" | Pertahankan jika persentase yang berlanjut menjadi GC final dalam 3 bar cukup tinggi dan hasilnya tidak lebih buruk dari GC |
| RSI 10 vs 14; jarak T1–T2 5–25; selisih 3% dan 4 poin | RSI14, nilai lama | Uji sensitivitas; pilih nilai yang stabil, bukan puncak tunggal hasil overfit |
| Hidden divergence | Hanya searah tren | Hapus jika hasilnya tidak berbeda dari pembanding |
| R:R minimum 1,5; batas TP2 = TP1 + 2 ATR; buffer 0,5 ATR | Seperti di C3 | Bandingkan expectancy bersih dan persentase SL kena oleh noise (MAE dalam 2 hari) |
| Likuiditas Rp1M median 20 hari | Rp1M | Cek apakah slippage nyata di saham dekat ambang melebihi asumsi 1 tick |
| Jam final 16:15 dan kesiapan penyedia | Final jika volume stabil di 2 pembacaan | Log harian selama 20 hari bursa: jam data penyedia stabil vs jam 16:15 |

Klaim bahwa screener "andal" baru boleh dibuat jika hasil out-of-sample setelah biaya lebih baik dari pembanding acak secara konsisten di beberapa rezim, dengan jumlah sinyal yang cukup (ratusan, bukan puluhan), dan sinyal yang tersimpan terbukti tidak repaint (uji replay bar demi bar menghasilkan event yang identik).

Saya berhenti di sini dan menunggu persetujuan Anda sebelum melakukan perubahan apa pun.

Saya tidak melakukan commit atau push. Anda meminta mode read-only yang ketat ("No commits. No pushes."), dan instruksi Anda lebih diutamakan daripada hook ini.

File yang belum dilacak hanya `node_modules/` (hasil instal dependensi) dan `dist/` (hasil build pertama untuk pengecekan). Keduanya hasil generate, bukan pekerjaan yang perlu disimpan, dan memang tidak seharusnya masuk repo.

Repositori juga belum punya `.gitignore`. Karena itu hook akan terus memberi peringatan yang sama.

Jika Anda setuju, saya bisa:
- menambahkan `.gitignore` untuk `node_modules/` dan `dist/`;
- menghapus `dist/`;
- menghentikan dev server Vite yang masih berjalan di port 3100.

Saya menunggu persetujuan Anda.
