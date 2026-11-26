import type {
  AutoEodDemoState,
  AutoEodScheduleStatus,
  CorporateActionEvent,
  CorporateNotificationItem,
  DividendWatchItem,
  IndicatorSeriesBundle,
  OfficialDividendItem,
  OhlcvCandle,
  RsiDivergenceMatch,
  StochasticScreenerMatch,
  StockSignalDetail,
  StockTradePlanBundle,
  TickerStock,
  TickerUniverseSnapshot,
  TradePlanScenario,
  UserPreferences,
} from '../../types/domain';

export const DEMO_DATA_TIMESTAMP = '2026-11-26T16:15:00+07:00';
export const DEMO_SNAPSHOT_ID = 'demo-eod-20261126-01';
export const DEMO_UNIVERSE_VERSION = 'idx-demo-2026.11.26';

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  compactMode: false,
  showMa20ByDefault: true,
  showMa50ByDefault: true,
  showVolumeByDefault: true,
  showRsiByDefault: true,
  showStochasticByDefault: true,
  defaultPlannerScenario: 'BOW',
  showTradeOverlaysByDefault: true,
  updatedAt: DEMO_DATA_TIMESTAMP,
};

interface RawStockFixture {
  ticker: string;
  companyName: string;
  sector: string;
  latestPrice: number;
  previousClose: number;
  volumeLots: number;
  avgTurnoverIdr: number;
  liquidityLabel: 'Tinggi' | 'Sedang' | 'Rendah';
}

const RAW_STOCKS: RawStockFixture[] = [
  {
    ticker: 'BBCA',
    companyName: 'Bank Central Asia Tbk',
    sector: 'Keuangan · Perbankan',
    latestPrice: 10250,
    previousClose: 10075,
    volumeLots: 842100,
    avgTurnoverIdr: 865_000_000_000,
    liquidityLabel: 'Tinggi',
  },
  {
    ticker: 'BBRI',
    companyName: 'Bank Rakyat Indonesia (Persero) Tbk',
    sector: 'Keuangan · Perbankan',
    latestPrice: 4480,
    previousClose: 4410,
    volumeLots: 1485000,
    avgTurnoverIdr: 720_000_000_000,
    liquidityLabel: 'Tinggi',
  },
  {
    ticker: 'BMRI',
    companyName: 'Bank Mandiri (Persero) Tbk',
    sector: 'Keuangan · Perbankan',
    latestPrice: 6625,
    previousClose: 6550,
    volumeLots: 615400,
    avgTurnoverIdr: 495_000_000_000,
    liquidityLabel: 'Tinggi',
  },
  {
    ticker: 'TLKM',
    companyName: 'Telkom Indonesia (Persero) Tbk',
    sector: 'Infrastruktur · Telekomunikasi',
    latestPrice: 2840,
    previousClose: 2890,
    volumeLots: 912300,
    avgTurnoverIdr: 295_000_000_000,
    liquidityLabel: 'Tinggi',
  },
  {
    ticker: 'ASII',
    companyName: 'Astra International Tbk',
    sector: 'Perindustrian · Otomotif',
    latestPrice: 5125,
    previousClose: 5050,
    volumeLots: 382400,
    avgTurnoverIdr: 215_000_000_000,
    liquidityLabel: 'Tinggi',
  },
  {
    ticker: 'ADRO',
    companyName: 'Alamtri Resources Indonesia Tbk',
    sector: 'Energi · Batu Bara',
    latestPrice: 3680,
    previousClose: 3590,
    volumeLots: 524900,
    avgTurnoverIdr: 205_000_000_000,
    liquidityLabel: 'Tinggi',
  },
  {
    ticker: 'ANTM',
    companyName: 'Aneka Tambang Tbk',
    sector: 'Barang Baku · Logam Mineral',
    latestPrice: 1585,
    previousClose: 1550,
    volumeLots: 678000,
    avgTurnoverIdr: 132_000_000_000,
    liquidityLabel: 'Tinggi',
  },
  {
    ticker: 'ICBP',
    companyName: 'Indofood CBP Sukses Makmur Tbk',
    sector: 'Barang Konsumen Primer',
    latestPrice: 11850,
    previousClose: 11750,
    volumeLots: 94500,
    avgTurnoverIdr: 118_000_000_000,
    liquidityLabel: 'Sedang',
  },
  {
    ticker: 'UNTR',
    companyName: 'United Tractors Tbk',
    sector: 'Perindustrian · Alat Berat',
    latestPrice: 26850,
    previousClose: 27100,
    volumeLots: 42300,
    avgTurnoverIdr: 124_000_000_000,
    liquidityLabel: 'Sedang',
  },
  {
    ticker: 'BRIS',
    companyName: 'Bank Syariah Indonesia Tbk',
    sector: 'Keuangan · Perbankan Syariah',
    latestPrice: 2960,
    previousClose: 2880,
    volumeLots: 418900,
    avgTurnoverIdr: 145_000_000_000,
    liquidityLabel: 'Tinggi',
  },
  {
    ticker: 'AMMN',
    companyName: 'Amman Mineral Internasional Tbk',
    sector: 'Barang Baku · Pertambangan',
    latestPrice: 9425,
    previousClose: 9575,
    volumeLots: 215000,
    avgTurnoverIdr: 235_000_000_000,
    liquidityLabel: 'Tinggi',
  },
  {
    ticker: 'INDF',
    companyName: 'Indofood Sukses Makmur Tbk',
    sector: 'Barang Konsumen Primer',
    latestPrice: 7425,
    previousClose: 7375,
    volumeLots: 112600,
    avgTurnoverIdr: 86_000_000_000,
    liquidityLabel: 'Sedang',
  },
  {
    ticker: 'KLBF',
    companyName: 'Kalbe Farma Tbk',
    sector: 'Kesehatan · Farmasi',
    latestPrice: 1520,
    previousClose: 1505,
    volumeLots: 285000,
    avgTurnoverIdr: 48_000_000_000,
    liquidityLabel: 'Sedang',
  },
  {
    ticker: 'PGAS',
    companyName: 'Perusahaan Gas Negara Tbk',
    sector: 'Energi · Distribusi Gas',
    latestPrice: 1560,
    previousClose: 1540,
    volumeLots: 392000,
    avgTurnoverIdr: 68_000_000_000,
    liquidityLabel: 'Sedang',
  },
  {
    ticker: 'MDKA',
    companyName: 'Merdeka Copper Gold Tbk',
    sector: 'Barang Baku · Logam Mulia',
    latestPrice: 2310,
    previousClose: 2290,
    volumeLots: 344000,
    avgTurnoverIdr: 88_000_000_000,
    liquidityLabel: 'Sedang',
  },
  {
    ticker: 'GOTO',
    companyName: 'GoTo Gojek Tokopedia Tbk',
    sector: 'Teknologi · Ekosistem Digital',
    latestPrice: 68,
    previousClose: 70,
    volumeLots: 18540000,
    avgTurnoverIdr: 135_000_000_000,
    liquidityLabel: 'Tinggi',
  },
];

export const DEMO_STOCKS: TickerStock[] = RAW_STOCKS.map((item) => {
  const dailyChangePct = Number(
    (((item.latestPrice - item.previousClose) / item.previousClose) * 100).toFixed(2)
  );
  return {
    ...item,
    dailyChangePct,
    dataTimestamp: DEMO_DATA_TIMESTAMP,
    candleFinality: 'FINAL_EOD',
    snapshotId: DEMO_SNAPSHOT_ID,
    dataSource: 'Demo Fixture BEI (Simulasi)',
    isDemo: true,
  };
});

export const DEMO_STOCK_MAP: Record<string, TickerStock> = Object.fromEntries(
  DEMO_STOCKS.map((s) => [s.ticker, s])
);

const ADDITIONAL_UNIVERSE_TICKERS = [
  'BBNI', 'UNVR', 'CPIN', 'EXCL', 'ISAT', 'JSMR', 'PTBA', 'ITMG',
  'INKP', 'TKIM', 'SMGR', 'INTP', 'AKRA', 'MEDC', 'ESSA', 'TINS',
  'ACES', 'MAPI', 'AMRT', 'MIKA', 'HEAL', 'SIDO', 'CTRA', 'BSDE',
  'PWON', 'SMRA',
];

export const DEMO_TICKER_UNIVERSE: TickerUniverseSnapshot = {
  universeVersion: DEMO_UNIVERSE_VERSION,
  totalEligibleCount: DEMO_STOCKS.length + ADDITIONAL_UNIVERSE_TICKERS.length,
  tickers: [...DEMO_STOCKS.map((s) => s.ticker), ...ADDITIONAL_UNIVERSE_TICKERS],
  lastSyncedAt: DEMO_DATA_TIMESTAMP,
  sourceLabel: 'Daftar Saham BEI (Simulasi Dinamis — bukan fixed 900)',
  isDemo: true,
};

function seededRandom(seedStr: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i += 1) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h += 0x6d2b79f5;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function snapIdxTick(price: number): number {
  if (price < 200) return Math.max(50, Math.round(price));
  if (price < 500) return Math.round(price / 2) * 2;
  if (price < 2000) return Math.round(price / 5) * 5;
  if (price < 5000) return Math.round(price / 10) * 10;
  return Math.round(price / 25) * 25;
}

const OHLCV_CACHE: Record<string, OhlcvCandle[]> = {};

export function getDeterministicOhlcv(ticker: string): OhlcvCandle[] {
  const upper = ticker.toUpperCase();
  if (OHLCV_CACHE[upper]) return OHLCV_CACHE[upper];

  const stock = DEMO_STOCK_MAP[upper];
  if (!stock) return [];

  const rand = seededRandom(`DESCHART_V3_${upper}`);
  const count = 120;

  // Build trading-day timestamps ending on 2026-11-26 09:00 WIB (epoch ms)
  const endDate = new Date('2026-11-26T09:00:00+07:00');
  const tradingDates: number[] = [];
  const cursor = new Date(endDate);
  while (tradingDates.length < count) {
    const day = cursor.getDay();
    if (day !== 0 && day !== 6) {
      tradingDates.unshift(cursor.getTime());
    }
    cursor.setDate(cursor.getDate() - 1);
  }

  // Generate reverse-anchored random walk so final 2 closes match previousClose & latestPrice
  const closes: number[] = new Array(count).fill(stock.latestPrice);
  closes[count - 1] = stock.latestPrice;
  closes[count - 2] = stock.previousClose;

  for (let i = count - 3; i >= 0; i -= 1) {
    const drift = (rand() - 0.495) * 0.032;
    const rawPrev = closes[i + 1] / (1 + drift);
    closes[i] = snapIdxTick(Math.max(50, rawPrev));
  }

  const baseVolume = stock.volumeLots;
  const candles: OhlcvCandle[] = [];
  for (let i = 0; i < count; i += 1) {
    const close = closes[i];
    const prev = i > 0 ? closes[i - 1] : close;
    const openGap = (rand() - 0.5) * 0.012;
    const open =
      i === count - 1
        ? snapIdxTick(stock.previousClose * (1 + (stock.dailyChangePct >= 0 ? 0.002 : -0.002)))
        : snapIdxTick(Math.max(50, prev * (1 + openGap)));
    const highBase = Math.max(open, close);
    const lowBase = Math.min(open, close);
    const wickUp = 0.004 + rand() * 0.016;
    const wickDown = 0.004 + rand() * 0.016;
    const high = snapIdxTick(highBase * (1 + wickUp));
    const low = snapIdxTick(Math.max(50, lowBase * (1 - wickDown)));
    const volume =
      i === count - 1
        ? baseVolume
        : Math.round(baseVolume * (0.55 + rand() * 1.15));

    candles.push({
      timestamp: tradingDates[i],
      open,
      high: Math.max(high, open, close),
      low: Math.min(low, open, close),
      close,
      volume,
    });
  }

  OHLCV_CACHE[upper] = candles;
  return candles;
}

const INDICATOR_CACHE: Record<string, IndicatorSeriesBundle> = {};

export function getDeterministicIndicators(ticker: string): IndicatorSeriesBundle | null {
  const upper = ticker.toUpperCase();
  if (INDICATOR_CACHE[upper]) return INDICATOR_CACHE[upper];

  const candles = getDeterministicOhlcv(upper);
  if (candles.length === 0) return null;

  const closes = candles.map((c) => c.close);
  const highs = candles.map((c) => c.high);
  const lows = candles.map((c) => c.low);

  const sma = (period: number): Array<number | null> =>
    closes.map((_, idx) => {
      if (idx < period - 1) return null;
      let sum = 0;
      for (let j = idx - period + 1; j <= idx; j += 1) sum += closes[j];
      return Number((sum / period).toFixed(2));
    });

  // Simple deterministic Wilder-like RSI(14) for demo display only
  const rsi14: Array<number | null> = new Array(closes.length).fill(null);
  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i < closes.length; i += 1) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? Math.abs(diff) : 0;
    if (i <= 14) {
      avgGain += gain / 14;
      avgLoss += loss / 14;
      if (i === 14) {
        const rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
        rsi14[i] = Number((100 - 100 / (1 + rs)).toFixed(2));
      }
    } else {
      avgGain = (avgGain * 13 + gain) / 14;
      avgLoss = (avgLoss * 13 + loss) / 14;
      const rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
      rsi14[i] = Number((100 - 100 / (1 + rs)).toFixed(2));
    }
  }

  // Deterministic Stochastic (10,5,5) display series (labeled demo series)
  const rawK: Array<number | null> = closes.map((_, idx) => {
    if (idx < 9) return null;
    let hi = -Infinity;
    let lo = Infinity;
    for (let j = idx - 9; j <= idx; j += 1) {
      if (highs[j] > hi) hi = highs[j];
      if (lows[j] < lo) lo = lows[j];
    }
    if (hi === lo) return 50;
    return ((closes[idx] - lo) / (hi - lo)) * 100;
  });

  const smoothArr = (arr: Array<number | null>, period: number): Array<number | null> =>
    arr.map((_, idx) => {
      if (idx < period - 1) return null;
      let sum = 0;
      let valid = 0;
      for (let j = idx - period + 1; j <= idx; j += 1) {
        const val = arr[j];
        if (val === null) return null;
        sum += val;
        valid += 1;
      }
      return valid === period ? Number((sum / period).toFixed(2)) : null;
    });

  const stochasticK = smoothArr(rawK, 5);
  const stochasticD = smoothArr(stochasticK, 5);

  const bundle: IndicatorSeriesBundle = {
    ticker: upper,
    snapshotId: DEMO_SNAPSHOT_ID,
    candleFinality: 'FINAL_EOD',
    calculatedAt: DEMO_DATA_TIMESTAMP,
    isDemoSeries: true,
    ma20: sma(20),
    ma50: sma(50),
    rsi14,
    stochasticK,
    stochasticD,
  };

  INDICATOR_CACHE[upper] = bundle;
  return bundle;
}

export const DEMO_STOCHASTIC_MATCHES: StochasticScreenerMatch[] = [
  {
    ticker: 'BBCA',
    companyName: DEMO_STOCK_MAP.BBCA.companyName,
    sector: DEMO_STOCK_MAP.BBCA.sector,
    signalType: 'GOLDEN_CROSS',
    signalAgeDays: 0,
    signalAgeLabel: 'H-0',
    stochK: 34.2,
    stochD: 28.6,
    trendContext: 'Di atas MA50 · Konsolidasi Sehat',
    volumeContext: '1,28x rata-rata 20H',
    liquidityLabel: 'Tinggi',
    latestPrice: DEMO_STOCK_MAP.BBCA.latestPrice,
    dailyChangePct: DEMO_STOCK_MAP.BBCA.dailyChangePct,
    dataFreshness: 'EOD 26 Nov 2026',
    candleFinality: 'FINAL_EOD',
    snapshotId: DEMO_SNAPSHOT_ID,
    isDemo: true,
  },
  {
    ticker: 'BRIS',
    companyName: DEMO_STOCK_MAP.BRIS.companyName,
    sector: DEMO_STOCK_MAP.BRIS.sector,
    signalType: 'GOLDEN_CROSS',
    signalAgeDays: 0,
    signalAgeLabel: 'H-0',
    stochK: 41.8,
    stochD: 35.1,
    trendContext: 'Uptrend · Dekat Area Breakout',
    volumeContext: '1,45x rata-rata 20H',
    liquidityLabel: 'Tinggi',
    latestPrice: DEMO_STOCK_MAP.BRIS.latestPrice,
    dailyChangePct: DEMO_STOCK_MAP.BRIS.dailyChangePct,
    dataFreshness: 'EOD 26 Nov 2026',
    candleFinality: 'FINAL_EOD',
    snapshotId: DEMO_SNAPSHOT_ID,
    isDemo: true,
  },
  {
    ticker: 'ADRO',
    companyName: DEMO_STOCK_MAP.ADRO.companyName,
    sector: DEMO_STOCK_MAP.ADRO.sector,
    signalType: 'GOLDEN_CROSS',
    signalAgeDays: 1,
    signalAgeLabel: 'H-1',
    stochK: 46.5,
    stochD: 39.4,
    trendContext: 'Rebound dari Support MA20',
    volumeContext: '1,12x rata-rata 20H',
    liquidityLabel: 'Tinggi',
    latestPrice: DEMO_STOCK_MAP.ADRO.latestPrice,
    dailyChangePct: DEMO_STOCK_MAP.ADRO.dailyChangePct,
    dataFreshness: 'EOD 26 Nov 2026',
    candleFinality: 'FINAL_EOD',
    snapshotId: DEMO_SNAPSHOT_ID,
    isDemo: true,
  },
  {
    ticker: 'BBRI',
    companyName: DEMO_STOCK_MAP.BBRI.companyName,
    sector: DEMO_STOCK_MAP.BBRI.sector,
    signalType: 'EARLY_SIGNAL',
    signalAgeDays: 0,
    signalAgeLabel: 'H-0',
    stochK: 23.4,
    stochD: 24.1,
    trendContext: 'Zona Oversold · Menguji Demand',
    volumeContext: '1,05x rata-rata 20H',
    liquidityLabel: 'Tinggi',
    latestPrice: DEMO_STOCK_MAP.BBRI.latestPrice,
    dailyChangePct: DEMO_STOCK_MAP.BBRI.dailyChangePct,
    dataFreshness: 'EOD 26 Nov 2026',
    candleFinality: 'FINAL_EOD',
    snapshotId: DEMO_SNAPSHOT_ID,
    isDemo: true,
  },
  {
    ticker: 'ANTM',
    companyName: DEMO_STOCK_MAP.ANTM.companyName,
    sector: DEMO_STOCK_MAP.ANTM.sector,
    signalType: 'EARLY_SIGNAL',
    signalAgeDays: 1,
    signalAgeLabel: 'H-1',
    stochK: 27.9,
    stochD: 29.0,
    trendContext: 'Sideways · Akumulasi Awal',
    volumeContext: '0,94x rata-rata 20H',
    liquidityLabel: 'Tinggi',
    latestPrice: DEMO_STOCK_MAP.ANTM.latestPrice,
    dailyChangePct: DEMO_STOCK_MAP.ANTM.dailyChangePct,
    dataFreshness: 'EOD 26 Nov 2026',
    candleFinality: 'FINAL_EOD',
    snapshotId: DEMO_SNAPSHOT_ID,
    isDemo: true,
  },
  {
    ticker: 'ICBP',
    companyName: DEMO_STOCK_MAP.ICBP.companyName,
    sector: DEMO_STOCK_MAP.ICBP.sector,
    signalType: 'EARLY_SIGNAL',
    signalAgeDays: 2,
    signalAgeLabel: 'H-2',
    stochK: 31.0,
    stochD: 32.3,
    trendContext: 'Uptrend Primer · Pullback Ringan',
    volumeContext: '0,88x rata-rata 20H',
    liquidityLabel: 'Sedang',
    latestPrice: DEMO_STOCK_MAP.ICBP.latestPrice,
    dailyChangePct: DEMO_STOCK_MAP.ICBP.dailyChangePct,
    dataFreshness: 'EOD 26 Nov 2026',
    candleFinality: 'FINAL_EOD',
    snapshotId: DEMO_SNAPSHOT_ID,
    isDemo: true,
  },
  {
    ticker: 'TLKM',
    companyName: DEMO_STOCK_MAP.TLKM.companyName,
    sector: DEMO_STOCK_MAP.TLKM.sector,
    signalType: 'DEAD_CROSS',
    signalAgeDays: 0,
    signalAgeLabel: 'H-0',
    stochK: 68.1,
    stochD: 74.3,
    trendContext: 'Di bawah MA50 · Tekanan Jual',
    volumeContext: '1,34x rata-rata 20H',
    liquidityLabel: 'Tinggi',
    latestPrice: DEMO_STOCK_MAP.TLKM.latestPrice,
    dailyChangePct: DEMO_STOCK_MAP.TLKM.dailyChangePct,
    dataFreshness: 'EOD 26 Nov 2026',
    candleFinality: 'FINAL_EOD',
    snapshotId: DEMO_SNAPSHOT_ID,
    isDemo: true,
  },
  {
    ticker: 'GOTO',
    companyName: DEMO_STOCK_MAP.GOTO.companyName,
    sector: DEMO_STOCK_MAP.GOTO.sector,
    signalType: 'DEAD_CROSS',
    signalAgeDays: 1,
    signalAgeLabel: 'H-1',
    stochK: 52.0,
    stochD: 59.8,
    trendContext: 'Lemah · Mendekati Support Minor',
    volumeContext: '0,81x rata-rata 20H',
    liquidityLabel: 'Tinggi',
    latestPrice: DEMO_STOCK_MAP.GOTO.latestPrice,
    dailyChangePct: DEMO_STOCK_MAP.GOTO.dailyChangePct,
    dataFreshness: 'EOD 26 Nov 2026',
    candleFinality: 'FINAL_EOD',
    snapshotId: DEMO_SNAPSHOT_ID,
    isDemo: true,
  },
];

export const DEMO_RSI_DIVERGENCE_MATCHES: RsiDivergenceMatch[] = [
  {
    ticker: 'BBRI',
    companyName: DEMO_STOCK_MAP.BBRI.companyName,
    sector: DEMO_STOCK_MAP.BBRI.sector,
    direction: 'BULLISH',
    kind: 'REGULAR',
    status: 'CONFIRMED',
    t1Date: '2026-11-05',
    t2Date: '2026-11-24',
    signalAgeLabel: 'H-1',
    rsiT1: 31.4,
    rsiT2: 38.9,
    priceT1: 4380,
    priceT2: 4330,
    trendContext: 'Menguji Area Demand Harian',
    latestPrice: DEMO_STOCK_MAP.BBRI.latestPrice,
    dailyChangePct: DEMO_STOCK_MAP.BBRI.dailyChangePct,
    dataFreshness: 'EOD 26 Nov 2026',
    candleFinality: 'FINAL_EOD',
    snapshotId: DEMO_SNAPSHOT_ID,
    technicalExplanation:
      'Harga membentuk lower low pada T2 (Rp 4.330 vs Rp 4.380), sementara RSI membentuk higher low (38,9 vs 31,4) dengan konfirmasi pantulan penutupan.',
    isDemo: true,
  },
  {
    ticker: 'ASII',
    companyName: DEMO_STOCK_MAP.ASII.companyName,
    sector: DEMO_STOCK_MAP.ASII.sector,
    direction: 'BULLISH',
    kind: 'REGULAR',
    status: 'CONFIRMED',
    t1Date: '2026-11-03',
    t2Date: '2026-11-21',
    signalAgeLabel: 'H-2',
    rsiT1: 34.2,
    rsiT2: 42.1,
    priceT1: 4980,
    priceT2: 4950,
    trendContext: 'Rebound di Atas MA20',
    latestPrice: DEMO_STOCK_MAP.ASII.latestPrice,
    dailyChangePct: DEMO_STOCK_MAP.ASII.dailyChangePct,
    dataFreshness: 'EOD 26 Nov 2026',
    candleFinality: 'FINAL_EOD',
    snapshotId: DEMO_SNAPSHOT_ID,
    technicalExplanation:
      'Struktur harga melemah tipis ke Rp 4.950 sementara momentum RSI menguat signifikan ke 42,1.',
    isDemo: true,
  },
  {
    ticker: 'BMRI',
    companyName: DEMO_STOCK_MAP.BMRI.companyName,
    sector: DEMO_STOCK_MAP.BMRI.sector,
    direction: 'BULLISH',
    kind: 'HIDDEN',
    status: 'DEVELOPING',
    t1Date: '2026-11-11',
    t2Date: '2026-11-26',
    signalAgeLabel: 'H-0',
    rsiT1: 47.6,
    rsiT2: 43.2,
    priceT1: 6425,
    priceT2: 6525,
    trendContext: 'Uptrend Berlanjut · Pullback',
    latestPrice: DEMO_STOCK_MAP.BMRI.latestPrice,
    dailyChangePct: DEMO_STOCK_MAP.BMRI.dailyChangePct,
    dataFreshness: 'EOD 26 Nov 2026',
    candleFinality: 'FINAL_EOD',
    snapshotId: DEMO_SNAPSHOT_ID,
    technicalExplanation:
      'Potensi hidden bullish divergence: harga membuat higher low sementara RSI turun lebih rendah. Masih berstatus berkembang hingga candle konfirmasi terbentuk.',
    isDemo: true,
  },
  {
    ticker: 'PGAS',
    companyName: DEMO_STOCK_MAP.PGAS.companyName,
    sector: DEMO_STOCK_MAP.PGAS.sector,
    direction: 'BULLISH',
    kind: 'REGULAR',
    status: 'DEVELOPING',
    t1Date: '2026-11-12',
    t2Date: '2026-11-26',
    signalAgeLabel: 'H-0',
    rsiT1: 35.8,
    rsiT2: 39.1,
    priceT1: 1525,
    priceT2: 1515,
    trendContext: 'Konsolidasi Dekat Support',
    latestPrice: DEMO_STOCK_MAP.PGAS.latestPrice,
    dailyChangePct: DEMO_STOCK_MAP.PGAS.dailyChangePct,
    dataFreshness: 'EOD 26 Nov 2026',
    candleFinality: 'FINAL_EOD',
    snapshotId: DEMO_SNAPSHOT_ID,
    technicalExplanation:
      'RSI cenderung lebih tinggi meski harga menguji level rendah baru. Menunggu konfirmasi candle pembalikan berikutnya.',
    isDemo: true,
  },
  {
    ticker: 'AMMN',
    companyName: DEMO_STOCK_MAP.AMMN.companyName,
    sector: DEMO_STOCK_MAP.AMMN.sector,
    direction: 'BEARISH',
    kind: 'REGULAR',
    status: 'CONFIRMED',
    t1Date: '2026-11-04',
    t2Date: '2026-11-25',
    signalAgeLabel: 'H-1',
    rsiT1: 73.5,
    rsiT2: 64.2,
    priceT1: 9650,
    priceT2: 9775,
    trendContext: 'Melemah Setelah Puncak Lokal',
    latestPrice: DEMO_STOCK_MAP.AMMN.latestPrice,
    dailyChangePct: DEMO_STOCK_MAP.AMMN.dailyChangePct,
    dataFreshness: 'EOD 26 Nov 2026',
    candleFinality: 'FINAL_EOD',
    snapshotId: DEMO_SNAPSHOT_ID,
    technicalExplanation:
      'Harga mencetak higher high sementara RSI membentuk lower high, diikuti penutupan melemah di bawah rata-rata jangka pendek.',
    isDemo: true,
  },
  {
    ticker: 'UNTR',
    companyName: DEMO_STOCK_MAP.UNTR.companyName,
    sector: DEMO_STOCK_MAP.UNTR.sector,
    direction: 'BEARISH',
    kind: 'REGULAR',
    status: 'DEVELOPING',
    t1Date: '2026-11-14',
    t2Date: '2026-11-26',
    signalAgeLabel: 'H-0',
    rsiT1: 68.4,
    rsiT2: 61.9,
    priceT1: 27050,
    priceT2: 27200,
    trendContext: 'Menguji Resistance Horizontal',
    latestPrice: DEMO_STOCK_MAP.UNTR.latestPrice,
    dailyChangePct: DEMO_STOCK_MAP.UNTR.dailyChangePct,
    dataFreshness: 'EOD 26 Nov 2026',
    candleFinality: 'FINAL_EOD',
    snapshotId: DEMO_SNAPSHOT_ID,
    technicalExplanation:
      'Momentum RSI melandai saat harga menyentuh area resistance Rp 27.200. Perlu pengawasan jika tekanan jual berlanjut.',
    isDemo: true,
  },
];

export function buildStockSignalDetail(ticker: string): StockSignalDetail | null {
  const upper = ticker.toUpperCase();
  const stock = DEMO_STOCK_MAP[upper];
  if (!stock) return null;

  const stoch = DEMO_STOCHASTIC_MATCHES.find((m) => m.ticker === upper);
  const rsi = DEMO_RSI_DIVERGENCE_MATCHES.find((m) => m.ticker === upper);

  const stochBlock: StockSignalDetail['stochastic'] = stoch
    ? {
        available: true,
        statusLabel:
          stoch.signalType === 'GOLDEN_CROSS'
            ? `Golden Cross (${stoch.signalAgeLabel})`
            : stoch.signalType === 'DEAD_CROSS'
              ? `Dead Cross (${stoch.signalAgeLabel})`
              : `Early Signal (${stoch.signalAgeLabel})`,
        signalType: stoch.signalType,
        signalAgeLabel: stoch.signalAgeLabel,
        explanationId:
          stoch.signalType === 'GOLDEN_CROSS'
            ? `Garis %K (${stoch.stochK.toFixed(1)}) memotong ke atas garis %D (${stoch.stochD.toFixed(1)}) pada ${stoch.signalAgeLabel}. Konteks: ${stoch.trendContext}.`
            : stoch.signalType === 'DEAD_CROSS'
              ? `Garis %K (${stoch.stochK.toFixed(1)}) memotong ke bawah garis %D (${stoch.stochD.toFixed(1)}) pada ${stoch.signalAgeLabel}, menandakan pelemahan momentum jangka pendek.`
              : `Garis %K (${stoch.stochK.toFixed(1)}) mulai berbelok mendekati %D (${stoch.stochD.toFixed(1)}) di area bawah, namun belum terkonfirmasi cross penuh.`,
        timestamp: DEMO_DATA_TIMESTAMP,
        dataFreshness: stoch.dataFreshness,
        supportingConditions: [
          `Konteks tren: ${stoch.trendContext}`,
          `Volume perdagangan: ${stoch.volumeContext}`,
          `Likuiditas saham: ${stoch.liquidityLabel}`,
        ],
        riskNotes: [
          'Sinyal Stochastic bersifat sensitif pada pasar sideways; konfirmasikan dengan struktur support/resistance.',
          'Angka indikator berasal dari fixture demo dan belum dihitung oleh mesin Python Zio-Quant.',
        ],
        technicalMeta: {
          kValue: stoch.stochK,
          dValue: stoch.stochD,
          params: 'Stochastic (10, 5, 5) — Demo',
        },
      }
    : {
        available: false,
        statusLabel: 'Tidak ada sinyal aktif',
        explanationId: `Belum ditemukan sinyal Golden Cross, Early Signal, atau Dead Cross terbaru pada ${upper} dalam snapshot demo ini.`,
        timestamp: DEMO_DATA_TIMESTAMP,
        dataFreshness: 'EOD 26 Nov 2026',
        supportingConditions: [],
        riskNotes: [
          'Ketiadaan sinyal berarti kondisi pemicu belum terpenuhi, bukan larangan atau anjuran transaksi.',
        ],
      };

  const rsiBlock: StockSignalDetail['rsiDivergence'] = rsi
    ? {
        available: true,
        statusLabel: `${rsi.direction === 'BULLISH' ? 'Bullish' : 'Bearish'} ${rsi.kind === 'REGULAR' ? 'Regular' : 'Hidden'} (${rsi.status === 'CONFIRMED' ? 'Confirmed' : 'Developing'})`,
        direction: rsi.direction,
        kind: rsi.kind,
        status: rsi.status,
        explanationId: rsi.technicalExplanation,
        timestamp: DEMO_DATA_TIMESTAMP,
        dataFreshness: rsi.dataFreshness,
        supportingConditions: [
          `Titik T1 (${rsi.t1Date}): Harga ${rsi.priceT1.toLocaleString('id-ID')} · RSI ${rsi.rsiT1.toFixed(1)}`,
          `Titik T2 (${rsi.t2Date}): Harga ${rsi.priceT2.toLocaleString('id-ID')} · RSI ${rsi.rsiT2.toFixed(1)}`,
          `Konteks tren: ${rsi.trendContext}`,
        ],
        riskNotes: [
          rsi.status === 'DEVELOPING'
            ? 'Status masih Developing: divergensi dapat batal apabila penutupan berikutnya menembus struktur T2.'
            : 'Divergensi terkonfirmasi tetap memerlukan disiplin stop loss jika harga menembus batas invalidasi.',
          'Perhitungan final akan mengikuti mesin RSI Divergence Python pada integrasi berikutnya.',
        ],
        technicalMeta: {
          t1Date: rsi.t1Date,
          t2Date: rsi.t2Date,
          rsiT1: rsi.rsiT1,
          rsiT2: rsi.rsiT2,
        },
      }
    : {
        available: false,
        statusLabel: 'Tidak ada divergensi aktif',
        explanationId: `Belum terdeteksi pola RSI Divergence (Regular/Hidden) pada ${upper} di data demo saat ini.`,
        timestamp: DEMO_DATA_TIMESTAMP,
        dataFreshness: 'EOD 26 Nov 2026',
        supportingConditions: [],
        riskNotes: ['Gunakan chart dan area harga kunci untuk memantau pergerakan berikutnya.'],
      };

  return {
    ticker: upper,
    snapshotId: DEMO_SNAPSHOT_ID,
    stochastic: stochBlock,
    rsiDivergence: rsiBlock,
    isDemo: true,
  };
}

function makePlan(
  ticker: string,
  scenarioType: 'BOW' | 'BOB',
  price: number,
  override?: Partial<TradePlanScenario>
): TradePlanScenario {
  const isBow = scenarioType === 'BOW';
  const entryMin = snapIdxTick(isBow ? price * 0.965 : price * 1.012);
  const entryMax = snapIdxTick(isBow ? price * 0.988 : price * 1.028);
  const sl = snapIdxTick(isBow ? price * 0.935 : price * 0.985);
  const tp1 = snapIdxTick(isBow ? price * 1.04 : price * 1.065);
  const tp2 = snapIdxTick(isBow ? price * 1.08 : price * 1.11);

  const midEntry = (entryMin + entryMax) / 2;
  const risk = Math.max(1, midEntry - sl);
  const reward = Math.max(1, tp1 - midEntry);
  const rr = `1 : ${(reward / risk).toFixed(2)}`;

  const defaults: TradePlanScenario = {
    ticker,
    scenarioType,
    status: isBow ? 'SETUP_VALID' : 'WAITING',
    statusLabelId: isBow ? 'Setup Valid (Demo)' : 'Menunggu Konfirmasi',
    titleId: isBow
      ? 'Buy on Weakness (BOW) — Area Pantulan Support'
      : 'Buy on Breakout (BOB) — Konfirmasi Tembus Resistance',
    entryZone: { min: entryMin, max: entryMax },
    stopLoss: sl,
    tp1,
    tp2,
    riskRewardRatio: rr,
    criticalWarnings: [
      'Skenario ini adalah simulasi edukatif berbasis DATA DEMO, bukan rekomendasi beli/jual.',
      isBow
        ? 'Jangan masuk sebelum harga menunjukkan respons pantulan yang terjaga di zona entry.'
        : 'Breakout tanpa dukungan volume di atas rata-rata rawan mengalami false breakout.',
    ],
    invalidationConditions: [
      `Skenario batal jika penutupan harian turun di bawah Rp ${sl.toLocaleString('id-ID')}.`,
      'Batalkan rencana jika volatilitas pasar IHSG melemah tajam saat sesi berlangsung.',
    ],
    supportingConditions: [
      `Harga terakhir berada di Rp ${price.toLocaleString('id-ID')} relatif terhadap area rencana.`,
      isBow
        ? 'Zona entry sejajar dengan area permintaan historis dan rata-rata pergerakan.'
        : 'Menunggu penutupan harian di atas area pasokan terdekat.',
    ],
    priceTimestamp: DEMO_DATA_TIMESTAMP,
    candleFinality: 'FINAL_EOD',
    snapshotId: DEMO_SNAPSHOT_ID,
    isDemo: true,
  };

  return { ...defaults, ...override };
}

export function buildTradePlanBundle(ticker: string): StockTradePlanBundle | null {
  const upper = ticker.toUpperCase();
  const stock = DEMO_STOCK_MAP[upper];
  if (!stock) return null;

  const p = stock.latestPrice;

  if (upper === 'BBCA') {
    return {
      ticker: upper,
      BOW: makePlan(upper, 'BOW', p, {
        status: 'SETUP_VALID',
        statusLabelId: 'Setup Valid (Demo)',
        entryZone: { min: 9950, max: 10150 },
        stopLoss: 9675,
        tp1: 10600,
        tp2: 11050,
        riskRewardRatio: '1 : 1.46',
      }),
      BOB: makePlan(upper, 'BOB', p, {
        status: 'WAITING',
        statusLabelId: 'Menunggu Breakout',
        entryZone: { min: 10350, max: 10475 },
        stopLoss: 10025,
        tp1: 10900,
        tp2: 11350,
        riskRewardRatio: '1 : 1.26',
      }),
    };
  }

  if (upper === 'BBRI') {
    return {
      ticker: upper,
      BOW: makePlan(upper, 'BOW', p, {
        status: 'SETUP_VALID',
        statusLabelId: 'Setup Valid (Demo)',
        entryZone: { min: 4350, max: 4440 },
        stopLoss: 4210,
        tp1: 4720,
        tp2: 4950,
        riskRewardRatio: '1 : 1.76',
      }),
      BOB: makePlan(upper, 'BOB', p, {
        status: 'BLOCKED',
        statusLabelId: 'Diblokir — Risiko Tinggi',
        entryZone: { min: 4620, max: 4680 },
        stopLoss: 4460,
        tp1: 4840,
        tp2: 5000,
        riskRewardRatio: '1 : 1.00',
        criticalWarnings: [
          'STATUS BLOCKED: Rasio Risk/Reward BOB saat ini belum memadai dan harga masih tertahan di bawah resistance MA50.',
          'Jangan memaksakan entry breakout ketika kondisi skenario berstatus BLOCKED.',
        ],
      }),
    };
  }

  if (upper === 'TLKM') {
    return {
      ticker: upper,
      BOW: makePlan(upper, 'BOW', p, {
        status: 'BLOCKED',
        statusLabelId: 'Diblokir — Tren Melemah',
        criticalWarnings: [
          'STATUS BLOCKED: Muncul sinyal Stochastic Dead Cross H-0 di bawah MA50. Risiko kelanjutan penurunan masih terbuka.',
          'Tunggu stabilisasi struktur harga sebelum menyusun skenario BOW baru.',
        ],
      }),
      BOB: makePlan(upper, 'BOB', p, {
        status: 'WAITING',
        statusLabelId: 'Menunggu Reclaim',
      }),
    };
  }

  if (upper === 'GOTO') {
    return {
      ticker: upper,
      BOW: {
        ticker: upper,
        scenarioType: 'BOW',
        status: 'DATA_UNAVAILABLE',
        statusLabelId: 'Data Skenario Tidak Tersedia',
        titleId: 'Buy on Weakness (BOW) — Area Pantulan Support',
        entryZone: null,
        stopLoss: null,
        tp1: null,
        tp2: null,
        riskRewardRatio: null,
        criticalWarnings: [
          'DATA TIDAK TERSEDIA: Rentang harga fraksi minimum Rp 50–70 tidak memenuhi parameter jarak risiko BOW demo.',
        ],
        invalidationConditions: [
          'Menunggu pembaruan aturan fraksi harga dan likuiditas dari mesin Zio-Quant.',
        ],
        supportingConditions: [],
        priceTimestamp: DEMO_DATA_TIMESTAMP,
        candleFinality: 'FINAL_EOD',
        snapshotId: DEMO_SNAPSHOT_ID,
        isDemo: true,
      },
      BOB: makePlan(upper, 'BOB', p, {
        status: 'BLOCKED',
        statusLabelId: 'Diblokir — Dead Cross Aktif',
        criticalWarnings: [
          'STATUS BLOCKED: Momentum Stochastic menunjukkan Dead Cross H-1 dengan tekanan jual tinggi.',
        ],
      }),
    };
  }

  return {
    ticker: upper,
    BOW: makePlan(upper, 'BOW', p),
    BOB: makePlan(upper, 'BOB', p),
  };
}

export const DEMO_CORPORATE_EVENTS: CorporateActionEvent[] = [
  {
    id: 'ca-bbca-div-2026',
    ticker: 'BBCA',
    companyName: DEMO_STOCK_MAP.BBCA.companyName,
    eventType: 'CASH_DIVIDEND',
    eventTypeLabel: 'Dividen Tunai',
    title: 'Dividen Tunai Interim Tahun Buku 2026 (Demo)',
    announcementStatus: 'OFFICIAL',
    verificationStatus: 'VERIFIED_DEMO',
    primaryDate: '2026-12-03',
    importantDates: [
      { label: 'Tanggal Pengumuman', date: '2026-11-20' },
      { label: 'Cum Date (Pasar Reguler)', date: '2026-12-03' },
      { label: 'Ex Date (Pasar Reguler)', date: '2026-12-04' },
      { label: 'Recording Date', date: '2026-12-05' },
      { label: 'Tanggal Pembayaran', date: '2026-12-18' },
    ],
    numericHighlights: [
      { label: 'Dividen per Saham', value: 'Rp 55' },
      { label: 'Estimasi Yield (Harga Demo)', value: '0,54%' },
    ],
    sourceReference: 'Ringkasan Keterbukaan Informasi BEI (Fixture Demo)',
    assessmentLabel: 'FAVORABLE_CONDITIONS',
    assessmentSummary:
      'Jadwal resmi tersedia dengan pola pembagian dividen historis yang konsisten.',
    attentionRequired: true,
    opportunityCandidate: true,
    riskNotes: [
      'Harga saham secara teoritis berpotensi mengalami penyesuaian turun sebesar nilai dividen saat Ex Date (dividend trap risk).',
      'Data tanggal & nominal ini adalah simulasi demo, bukan pengumuman resmi BEI.',
    ],
    updatedAt: '2026-11-24T10:30:00+07:00',
    isDemo: true,
  },
  {
    id: 'ca-bbri-div-2026',
    ticker: 'BBRI',
    companyName: DEMO_STOCK_MAP.BBRI.companyName,
    eventType: 'CASH_DIVIDEND',
    eventTypeLabel: 'Dividen Tunai',
    title: 'Dividen Tunai Interim 2026 (Demo)',
    announcementStatus: 'OFFICIAL',
    verificationStatus: 'VERIFIED_DEMO',
    primaryDate: '2026-11-28',
    importantDates: [
      { label: 'Tanggal Pengumuman', date: '2026-11-18' },
      { label: 'Cum Date (Pasar Reguler)', date: '2026-11-28' },
      { label: 'Ex Date (Pasar Reguler)', date: '2026-11-29' },
      { label: 'Recording Date', date: '2026-12-01' },
      { label: 'Tanggal Pembayaran', date: '2026-12-15' },
    ],
    numericHighlights: [
      { label: 'Dividen per Saham', value: 'Rp 135' },
      { label: 'Estimasi Yield (Harga Demo)', value: '3,01%' },
    ],
    sourceReference: 'Ringkasan Keterbukaan Informasi BEI (Fixture Demo)',
    assessmentLabel: 'WORTH_MONITORING',
    assessmentSummary: 'Cum date mendekat dalam 2 hari bursa (simulasi).',
    attentionRequired: true,
    opportunityCandidate: true,
    riskNotes: [
      'Jangan membeli saham semata-mata karena yield dividen tanpa memperhitungkan potensi koreksi pasca Ex Date.',
      'Fixture demo untuk pengujian kalender & notifikasi.',
    ],
    updatedAt: '2026-11-25T14:00:00+07:00',
    isDemo: true,
  },
  {
    id: 'ca-adro-div-rev',
    ticker: 'ADRO',
    companyName: DEMO_STOCK_MAP.ADRO.companyName,
    eventType: 'CASH_DIVIDEND',
    eventTypeLabel: 'Dividen Tunai',
    title: 'Revisi Jadwal Pembayaran Dividen Tunai (Demo)',
    announcementStatus: 'REVISED',
    verificationStatus: 'VERIFIED_DEMO',
    primaryDate: '2026-12-08',
    importantDates: [
      { label: 'Tanggal Pengumuman Awal', date: '2026-11-15' },
      { label: 'Tanggal Revisi', date: '2026-11-25' },
      { label: 'Cum Date (Revisi)', date: '2026-12-08' },
      { label: 'Ex Date (Revisi)', date: '2026-12-09' },
      { label: 'Tanggal Pembayaran', date: '2026-12-23' },
    ],
    numericHighlights: [
      { label: 'Dividen per Saham', value: 'Rp 160' },
      { label: 'Estimasi Yield (Harga Demo)', value: '4,35%' },
    ],
    sourceReference: 'Koreksi Jadwal KSEI / BEI (Fixture Demo)',
    assessmentLabel: 'CAUTION',
    assessmentSummary: 'Terdapat revisi jadwal Cum/Ex Date; periksa kembali tanggal efektif.',
    attentionRequired: true,
    riskNotes: [
      'Perubahan jadwal dapat memengaruhi strategi holding period jangka pendek.',
      'Data simulasi demo.',
    ],
    updatedAt: '2026-11-25T16:45:00+07:00',
    isDemo: true,
  },
  {
    id: 'ca-tlkm-rups-2026',
    ticker: 'TLKM',
    companyName: DEMO_STOCK_MAP.TLKM.companyName,
    eventType: 'RUPS',
    eventTypeLabel: 'RUPS / RUPSLB',
    title: 'Rapat Umum Pemegang Saham Luar Biasa (Demo)',
    announcementStatus: 'OFFICIAL',
    verificationStatus: 'VERIFIED_DEMO',
    primaryDate: '2026-11-28',
    importantDates: [
      { label: 'Pemanggilan RUPSLB', date: '2026-11-06' },
      { label: 'Recording Date Pemegang Saham', date: '2026-11-14' },
      { label: 'Pelaksanaan RUPSLB', date: '2026-11-28' },
    ],
    numericHighlights: [
      { label: 'Agenda Utama', value: 'Pembaruan Tata Kelola & Capex' },
    ],
    sourceReference: 'Pemanggilan RUPSLB eASY.KSEI (Fixture Demo)',
    assessmentLabel: 'WORTH_MONITORING',
    assessmentSummary: 'Agenda strategis dapat memengaruhi sentimen jangka menengah.',
    riskNotes: ['Hasil RUPS tidak otomatis berdampak positif pada harga saham.'],
    updatedAt: '2026-11-22T09:15:00+07:00',
    isDemo: true,
  },
  {
    id: 'ca-asii-buyback-2026',
    ticker: 'ASII',
    companyName: DEMO_STOCK_MAP.ASII.companyName,
    eventType: 'SHARE_BUYBACK',
    eventTypeLabel: 'Buyback Saham',
    title: 'Periode Pelaksanaan Buyback Saham (Demo)',
    announcementStatus: 'OFFICIAL',
    verificationStatus: 'VERIFIED_DEMO',
    primaryDate: '2026-12-02',
    importantDates: [
      { label: 'Mulai Periode Buyback', date: '2026-12-02' },
      { label: 'Akhir Periode (Estimasi)', date: '2027-02-28' },
    ],
    numericHighlights: [
      { label: 'Alokasi Dana Maksimal', value: 'Rp 1,5 Triliun' },
    ],
    sourceReference: 'Keterbukaan Informasi Buyback (Fixture Demo)',
    assessmentLabel: 'FAVORABLE_CONDITIONS',
    opportunityCandidate: true,
    riskNotes: [
      'Program buyback bersifat opsional dan bergantung pada kondisi likuiditas serta harga pasar.',
    ],
    updatedAt: '2026-11-23T11:20:00+07:00',
    isDemo: true,
  },
  {
    id: 'ca-bmri-split-2026',
    ticker: 'BMRI',
    companyName: DEMO_STOCK_MAP.BMRI.companyName,
    eventType: 'STOCK_SPLIT',
    eventTypeLabel: 'Stock Split',
    title: 'Rencana Pemecahan Nilai Nominal Saham 1:2 (Demo)',
    announcementStatus: 'ANTICIPATED',
    verificationStatus: 'NEEDS_REVIEW',
    primaryDate: '2026-12-12',
    importantDates: [
      { label: 'Target Persetujuan RUPSLB', date: '2026-12-12' },
    ],
    numericHighlights: [
      { label: 'Rasio Rencana', value: '1 : 2 (Belum Final)' },
    ],
    sourceReference: 'Catatan Pantauan Pra-RUPS (Fixture Demo)',
    assessmentLabel: 'WORTH_MONITORING',
    riskNotes: [
      'Stock split tidak mengubah nilai fundamental perusahaan dan statusnya belum resmi efektif.',
    ],
    updatedAt: '2026-11-24T13:10:00+07:00',
    isDemo: true,
  },
  {
    id: 'ca-bris-rights-2026',
    ticker: 'BRIS',
    companyName: DEMO_STOCK_MAP.BRIS.companyName,
    eventType: 'RIGHTS_ISSUE',
    eventTypeLabel: 'Rights Issue (PMHMETD)',
    title: 'Penawaran Umum Terbatas HMETD (Demo)',
    announcementStatus: 'OFFICIAL',
    verificationStatus: 'VERIFIED_DEMO',
    primaryDate: '2026-12-16',
    importantDates: [
      { label: 'Cum Date HMETD', date: '2026-12-16' },
      { label: 'Ex Date HMETD', date: '2026-12-17' },
      { label: 'Periode Perdagangan HMETD', date: '2026-12-21' },
    ],
    numericHighlights: [
      { label: 'Harga Pelaksanaan', value: 'Rp 2.500' },
      { label: 'Rasio HMETD', value: '10 : 1' },
    ],
    sourceReference: 'Prospektus Ringkas PMHMETD (Fixture Demo)',
    assessmentLabel: 'CAUTION',
    attentionRequired: true,
    riskNotes: [
      'Pemegang saham yang tidak menebus hak HMETD akan mengalami dilusi kepemilikan.',
    ],
    updatedAt: '2026-11-25T09:40:00+07:00',
    isDemo: true,
  },
  {
    id: 'ca-mdka-warrant-2026',
    ticker: 'MDKA',
    companyName: DEMO_STOCK_MAP.MDKA.companyName,
    eventType: 'WARRANT',
    eventTypeLabel: 'Waran',
    title: 'Batas Akhir Konversi Waran Seri II (Demo)',
    announcementStatus: 'CANCELLED',
    verificationStatus: 'VERIFIED_DEMO',
    primaryDate: '2026-11-30',
    importantDates: [
      { label: 'Pemberitahuan Pembatalan Jadwal', date: '2026-11-25' },
    ],
    numericHighlights: [
      { label: 'Status Event', value: 'Dibatalkan / Ditunda' },
    ],
    sourceReference: 'Pengumuman Pembatalan Jadwal (Fixture Demo)',
    assessmentLabel: 'HIGH_RISK',
    attentionRequired: true,
    riskNotes: [
      'Jadwal yang dibatalkan atau ditunda berpotensi memicu volatilitas harga jangka pendek.',
    ],
    updatedAt: '2026-11-25T17:10:00+07:00',
    isDemo: true,
  },
  {
    id: 'ca-icbp-stockdiv-2026',
    ticker: 'ICBP',
    companyName: DEMO_STOCK_MAP.ICBP.companyName,
    eventType: 'STOCK_DIVIDEND',
    eventTypeLabel: 'Dividen Saham',
    title: 'Kajian Pembagian Dividen Saham dari Saldo Laba (Demo)',
    announcementStatus: 'UNVERIFIED',
    verificationStatus: 'NEEDS_REVIEW',
    primaryDate: '2026-12-21',
    importantDates: [
      { label: 'Target Verifikasi Keterbukaan', date: '2026-12-21' },
    ],
    numericHighlights: [
      { label: 'Status Verifikasi', value: 'Belum Terverifikasi Resmi' },
    ],
    sourceReference: 'Menunggu Verifikasi Resmi BEI (Fixture Demo)',
    assessmentLabel: 'INSUFFICIENT_DATA',
    riskNotes: [
      'Informasi belum terverifikasi resmi; jangan jadikan dasar pengambilan keputusan transaksi.',
    ],
    updatedAt: '2026-11-21T15:00:00+07:00',
    isDemo: true,
  },
];

export const DEMO_OFFICIAL_DIVIDENDS: OfficialDividendItem[] = [
  {
    id: 'od-bbri-2026',
    eventId: 'ca-bbri-div-2026',
    ticker: 'BBRI',
    companyName: DEMO_STOCK_MAP.BBRI.companyName,
    dividendPerShareIdr: 135,
    estimatedYieldPct: 3.01,
    announcementDate: '2026-11-18',
    cumDate: '2026-11-28',
    exDate: '2026-11-29',
    recordingDate: '2026-12-01',
    paymentDate: '2026-12-15',
    sourceLabel: 'Keterbukaan BEI (Demo)',
    revisionStatus: 'TETAP',
    assessmentLabel: 'WORTH_MONITORING',
    riskNotes: [
      'Yield dihitung terhadap harga demo Rp 4.480; bukan rekomendasi beli.',
      'Perhatikan potensi gap turun pada Ex Date.',
    ],
    isDemo: true,
  },
  {
    id: 'od-bbca-2026',
    eventId: 'ca-bbca-div-2026',
    ticker: 'BBCA',
    companyName: DEMO_STOCK_MAP.BBCA.companyName,
    dividendPerShareIdr: 55,
    estimatedYieldPct: 0.54,
    announcementDate: '2026-11-20',
    cumDate: '2026-12-03',
    exDate: '2026-12-04',
    recordingDate: '2026-12-05',
    paymentDate: '2026-12-18',
    sourceLabel: 'Keterbukaan BEI (Demo)',
    revisionStatus: 'BARU',
    assessmentLabel: 'FAVORABLE_CONDITIONS',
    riskNotes: ['Yield interim kecil; perhatikan tren teknikal secara menyeluruh.'],
    isDemo: true,
  },
  {
    id: 'od-adro-2026',
    eventId: 'ca-adro-div-rev',
    ticker: 'ADRO',
    companyName: DEMO_STOCK_MAP.ADRO.companyName,
    dividendPerShareIdr: 160,
    estimatedYieldPct: 4.35,
    announcementDate: '2026-11-15',
    cumDate: '2026-12-08',
    exDate: '2026-12-09',
    recordingDate: '2026-12-10',
    paymentDate: '2026-12-23',
    sourceLabel: 'Koreksi Jadwal KSEI (Demo)',
    revisionStatus: 'REVISI',
    assessmentLabel: 'CAUTION',
    riskNotes: [
      'Jadwal mengalami revisi pada 25 Nov 2026.',
      'Sektor komoditas rentan terhadap fluktuasi harga acuan global.',
    ],
    isDemo: true,
  },
];

export const DEMO_DIVIDEND_WATCH: DividendWatchItem[] = [
  {
    id: 'dw-bmri',
    ticker: 'BMRI',
    companyName: DEMO_STOCK_MAP.BMRI.companyName,
    historicalPattern: 'Dividen final tahunan konsisten dibagikan pada jendela Maret–April',
    previousDatesSummary: 'Cum Date sebelumnya: 24 Mar 2026',
    priorDividendPerShareIdr: 354,
    priorPaymentYear: 2026,
    estimatedSeasonalWindow: 'Estimasi Musiman: Maret – April (Belum Diumumkan Resmi)',
    announcementStatus: 'BELUM_DIUMUMKAN_RESMI',
    dataCompleteness: 'LENGKAP',
    monitoringStatus: 'AKTIF_DIPANTAU',
    assessmentLabel: 'WORTH_MONITORING',
    riskNotes: [
      'Bukan pengumuman dividen resmi. Nominal dan tanggal berikutnya menunggu keputusan RUPS.',
    ],
    isDemo: true,
  },
  {
    id: 'dw-untr',
    ticker: 'UNTR',
    companyName: DEMO_STOCK_MAP.UNTR.companyName,
    historicalPattern: 'Riwayat dividen interim Oktober & dividen final April–Mei',
    previousDatesSummary: 'Cum Date final sebelumnya: 02 Mei 2026',
    priorDividendPerShareIdr: 1545,
    priorPaymentYear: 2026,
    estimatedSeasonalWindow: 'Estimasi Musiman: April – Mei (Belum Diumumkan Resmi)',
    announcementStatus: 'PANTAUAN_MUSIMAN',
    dataCompleteness: 'LENGKAP',
    monitoringStatus: 'MENUNGGU_RUPS',
    assessmentLabel: 'WORTH_MONITORING',
    riskNotes: [
      'Pembayaran tahun sebelumnya tidak menjamin besaran dividen pada periode mendatang.',
    ],
    isDemo: true,
  },
  {
    id: 'dw-pgas',
    ticker: 'PGAS',
    companyName: DEMO_STOCK_MAP.PGAS.companyName,
    historicalPattern: 'Dividen tahunan lazim diumumkan setelah RUPS kuartal II',
    previousDatesSummary: 'Cum Date sebelumnya: 10 Jun 2026',
    priorDividendPerShareIdr: 148,
    priorPaymentYear: 2026,
    estimatedSeasonalWindow: 'Estimasi Musiman: Mei – Juni (Belum Diumumkan Resmi)',
    announcementStatus: 'BELUM_DIUMUMKAN_RESMI',
    dataCompleteness: 'PARSIAL',
    monitoringStatus: 'AKTIF_DIPANTAU',
    assessmentLabel: 'INSUFFICIENT_DATA',
    riskNotes: [
      'Data historis parsial; menunggu publikasi laporan tahunan dan agenda RUPS.',
    ],
    isDemo: true,
  },
  {
    id: 'dw-asii',
    ticker: 'ASII',
    companyName: DEMO_STOCK_MAP.ASII.companyName,
    historicalPattern: 'Pola historis dua kali setahun (interim Oktober & final Mei)',
    previousDatesSummary: 'Cum Date final sebelumnya: 14 Mei 2026',
    priorDividendPerShareIdr: 421,
    priorPaymentYear: 2026,
    estimatedSeasonalWindow: 'Estimasi Musiman: April – Mei (Belum Diumumkan Resmi)',
    announcementStatus: 'PANTAUAN_MUSIMAN',
    dataCompleteness: 'LENGKAP',
    monitoringStatus: 'MENDEKATI_JENDELA',
    assessmentLabel: 'FAVORABLE_CONDITIONS',
    riskNotes: [
      'Estimasi musiman tidak dapat dijadikan kepastian tanggal maupun nominal pembagian dividen.',
    ],
    isDemo: true,
  },
];

export const DEMO_NOTIFICATIONS: CorporateNotificationItem[] = [
  {
    id: 'notif-1',
    category: 'UPCOMING_CUM_DATE',
    categoryLabel: 'Cum Date Mendekat',
    ticker: 'BBRI',
    relatedEventId: 'ca-bbri-div-2026',
    title: 'BBRI · Cum Date Dividen Interim 28 Nov 2026 (Demo)',
    message:
      'Simulasi pengingat: Cum Date Dividen Tunai Interim BBRI (Rp 135/saham) jatuh pada 28 Nov 2026.',
    createdAt: '2026-11-26T08:30:00+07:00',
    isRead: false,
    isDemo: true,
  },
  {
    id: 'notif-2',
    category: 'REVISED_SCHEDULE',
    categoryLabel: 'Revisi Jadwal',
    ticker: 'ADRO',
    relatedEventId: 'ca-adro-div-rev',
    title: 'ADRO · Perubahan Jadwal Cum/Ex Date Dividen (Demo)',
    message:
      'Simulasi pembaruan: Jadwal Cum Date ADRO direvisi menjadi 08 Des 2026 dengan pembayaran 23 Des 2026.',
    createdAt: '2026-11-25T16:50:00+07:00',
    isRead: false,
    isDemo: true,
  },
  {
    id: 'notif-3',
    category: 'OFFICIAL_DIVIDEND_ANNOUNCED',
    categoryLabel: 'Dividen Resmi Diumumkan',
    ticker: 'BBCA',
    relatedEventId: 'ca-bbca-div-2026',
    title: 'BBCA · Pengumuman Dividen Tunai Interim Rp 55 (Demo)',
    message:
      'Fixture demo: BBCA mengumumkan dividen tunai interim Rp 55 per saham dengan Cum Date 03 Des 2026.',
    createdAt: '2026-11-24T11:00:00+07:00',
    isRead: false,
    isDemo: true,
  },
  {
    id: 'notif-4',
    category: 'CANCELLED_EVENT',
    categoryLabel: 'Event Dibatalkan / Ditunda',
    ticker: 'MDKA',
    relatedEventId: 'ca-mdka-warrant-2026',
    title: 'MDKA · Pembatalan Jadwal Konversi Waran Seri II (Demo)',
    message:
      'Simulasi perubahan status: Jadwal konversi waran seri II MDKA ditandai dibatalkan/ditunda.',
    createdAt: '2026-11-25T17:15:00+07:00',
    isRead: true,
    isDemo: true,
  },
  {
    id: 'notif-5',
    category: 'NEW_CORPORATE_EVENT',
    categoryLabel: 'Corporate Action Baru',
    ticker: 'BRIS',
    relatedEventId: 'ca-bris-rights-2026',
    title: 'BRIS · Jadwal HMETD / Rights Issue 10:1 (Demo)',
    message:
      'Simulasi event baru: BRIS merilis jadwal perdagangan HMETD dengan rasio 10:1 di Rp 2.500.',
    createdAt: '2026-11-25T10:00:00+07:00',
    isRead: true,
    isDemo: true,
  },
  {
    id: 'notif-6',
    category: 'DIVIDEND_WATCH_UPDATE',
    categoryLabel: 'Update Dividend Watch',
    ticker: 'ASII',
    relatedEventId: 'ca-asii-buyback-2026',
    title: 'ASII · Pemantauan Buyback & Pola Dividen Tahunan (Demo)',
    message:
      'Catatan pemantauan demo: Periode buyback ASII dimulai 02 Des 2026 sementara pola dividen tetap dipantau.',
    createdAt: '2026-11-23T12:00:00+07:00',
    isRead: true,
    isDemo: true,
  },
];

export function buildAutoEodFixture(
  demoState: AutoEodDemoState,
  enabled: boolean
): AutoEodScheduleStatus {
  const base: AutoEodScheduleStatus = {
    enabled,
    scheduleTimeWib: '19:00 WIB (Asia/Jakarta)',
    nextExpectedScan: enabled
      ? '27 Nov 2026 · 19:00 WIB (Simulasi Jadwal)'
      : 'Dinonaktifkan pada mode demo',
    lastSuccessfulScan: '26 Nov 2026 · 19:04 WIB',
    lastScanResultLabel: 'FINAL EOD · Selesai Lengkap',
    dataDate: '26 Nov 2026',
    universeCoverage: `${DEMO_TICKER_UNIVERSE.totalEligibleCount}/${DEMO_TICKER_UNIVERSE.totalEligibleCount} saham BEI (Demo)`,
    failureStatus: null,
    operationalMessage:
      'Penjadwal otomatis berjalan di server backend Python pada 19:00 WIB setiap hari bursa dan memverifikasi kelengkapan candle EOD sebelum publikasi hasil.',
    demoState,
    isDemo: true,
  };

  if (demoState === 'RETRY_DATA_NOT_READY') {
    return {
      ...base,
      lastScanResultLabel: 'MENUNGGU DATA EOD · Percobaan Ulang Dijadwalkan',
      universeCoverage: `34/${DEMO_TICKER_UNIVERSE.totalEligibleCount} saham siap (Demo)`,
      failureStatus: 'Data penutupan sebagian emiten belum lengkap pada 19:00 WIB.',
      operationalMessage:
        'Backend produksi akan menunda finalisasi & melakukan retry otomatis hingga seluruh data EOD valid, alih-alih mempublikasikan hasil tidak akurat.',
    };
  }

  if (demoState === 'MARKET_HOLIDAY') {
    return {
      ...base,
      lastScanResultLabel: 'DILEWATI · Hari Libur Bursa (Simulasi)',
      nextExpectedScan: enabled
        ? 'Hari Bursa Berikutnya · 19:00 WIB'
        : 'Dinonaktifkan pada mode demo',
      failureStatus: null,
      operationalMessage:
        'Kalender libur bursa BEI terdeteksi. Scheduler backend tidak menjalankan pemindaian pada hari libur atau akhir pekan.',
    };
  }

  if (demoState === 'PARTIAL') {
    return {
      ...base,
      lastScanResultLabel: 'PARSIAL · Beberapa Ticker Gagal Diambil',
      universeCoverage: `38/${DEMO_TICKER_UNIVERSE.totalEligibleCount} sukses · 4 gagal (Demo)`,
      failureStatus: '4 ticker mengalami timeout penyedia data (simulasi).',
      operationalMessage:
        'Sebagian hasil FINAL EOD tersedia; ticker yang gagal ditandai untuk pengambilan ulang.',
    };
  }

  return base;
}
