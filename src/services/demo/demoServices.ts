import type {
  AuthService,
  ChartDrawingRepository,
  CorporateActionService,
  DividendWatchService,
  IndicatorService,
  MarketDataService,
  NotesRepository,
  NotificationService,
  PreferencesRepository,
  ScanService,
  ScreenerService,
  StockAnalysisService,
  TickerUniverseService,
  TradePlannerService,
  WatchlistRepository,
} from '../contracts';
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
  SavedChartDrawing,
  ScanDemoScenario,
  ScanMode,
  ScanProgressState,
  StochasticScreenerMatch,
  StockNote,
  StockSignalDetail,
  StockTradePlanBundle,
  TickerStock,
  TickerUniverseSnapshot,
  UserPreferences,
  WatchlistEntry,
} from '../../types/domain';
import {
  buildAutoEodFixture,
  buildStockSignalDetail,
  buildTradePlanBundle,
  DEFAULT_USER_PREFERENCES,
  DEMO_CORPORATE_EVENTS,
  DEMO_DATA_TIMESTAMP,
  DEMO_DIVIDEND_WATCH,
  DEMO_NOTIFICATIONS,
  DEMO_OFFICIAL_DIVIDENDS,
  DEMO_RSI_DIVERGENCE_MATCHES,
  DEMO_SNAPSHOT_ID,
  DEMO_STOCHASTIC_MATCHES,
  DEMO_STOCKS,
  DEMO_STOCK_MAP,
  DEMO_TICKER_UNIVERSE,
  DEMO_UNIVERSE_VERSION,
  getDeterministicIndicators,
  getDeterministicOhlcv,
} from './seedData';
import { safeReadStorage, safeRemoveStorage, safeWriteStorage } from './storage';

import {
  demoAdminHeadquarterService,
  demoCheckoutService,
  demoMembershipService,
  demoPricingService,
  demoVoucherService,
  membershipDemoAuthAdapter,
} from './membershipDemoStore';

const WATCHLIST_STORAGE_KEY = 'deschart_v3_watchlist';
const PREFS_STORAGE_KEY = 'deschart_v3_preferences';
const NOTIF_READ_KEY = 'deschart_v3_notif_read_ids';
const LAST_SCAN_KEY = 'deschart_v3_last_scan';
const DRAWINGS_KEY_PREFIX = 'deschart_v3_drawings_';
const NOTES_KEY_PREFIX = 'deschart_v3_notes_';

export const demoAuthService: AuthService = membershipDemoAuthAdapter;
export {
  demoAdminHeadquarterService,
  demoCheckoutService,
  demoMembershipService,
  demoPricingService,
  demoVoucherService,
};

export const demoTickerUniverseService: TickerUniverseService = {
  async getTickerUniverse(): Promise<TickerUniverseSnapshot> {
    return DEMO_TICKER_UNIVERSE;
  },

  async searchTickers(query: string): Promise<TickerStock[]> {
    const q = query.trim().toLowerCase();
    if (!q) return DEMO_STOCKS.slice(0, 8);
    return DEMO_STOCKS.filter(
      (stock) =>
        stock.ticker.toLowerCase().includes(q) ||
        stock.companyName.toLowerCase().includes(q)
    );
  },

  async getAllCatalogStocks(): Promise<TickerStock[]> {
    return DEMO_STOCKS;
  },
};

export const demoMarketDataService: MarketDataService = {
  async getStockSummary(ticker: string): Promise<TickerStock | null> {
    return DEMO_STOCK_MAP[ticker.toUpperCase()] ?? null;
  },

  async getOhlcvHistory(ticker: string): Promise<OhlcvCandle[]> {
    return getDeterministicOhlcv(ticker);
  },
};

export const demoIndicatorService: IndicatorService = {
  async getIndicators(ticker: string): Promise<IndicatorSeriesBundle | null> {
    return getDeterministicIndicators(ticker);
  },
};

export const demoStockAnalysisService: StockAnalysisService = {
  async getStockSignals(ticker: string): Promise<StockSignalDetail | null> {
    return buildStockSignalDetail(ticker);
  },
};

export const demoTradePlannerService: TradePlannerService = {
  async getTradePlan(ticker: string): Promise<StockTradePlanBundle | null> {
    return buildTradePlanBundle(ticker);
  },
};

const activeScanResultsStore: Record<
  string,
  { stochastic: StochasticScreenerMatch[]; rsiDivergence: RsiDivergenceMatch[] }
> = {};

export const demoScreenerService: ScreenerService = {
  async getStochasticMatches(scanSnapshotId?: string): Promise<StochasticScreenerMatch[]> {
    if (scanSnapshotId && activeScanResultsStore[scanSnapshotId]) {
      return activeScanResultsStore[scanSnapshotId].stochastic;
    }
    const last = safeReadStorage<{
      scenario: ScanDemoScenario;
      mode: ScanMode;
      snapshotId: string;
    } | null>(LAST_SCAN_KEY, null).value;
    if (last?.scenario === 'NO_MATCHES') {
      return [];
    }
    if (last?.scenario === 'PARTIAL_COMPLETION') {
      return DEMO_STOCHASTIC_MATCHES.slice(0, 5).map((m) => ({
        ...m,
        candleFinality: last.mode,
        dataFreshness:
          last.mode === 'INTRADAY_PREVIEW'
            ? 'Intraday Preview (Sementara)'
            : m.dataFreshness,
      }));
    }
    if (last?.mode === 'INTRADAY_PREVIEW') {
      return DEMO_STOCHASTIC_MATCHES.map((m) => ({
        ...m,
        candleFinality: 'INTRADAY_PREVIEW',
        dataFreshness: 'Intraday Preview (Sementara)',
      }));
    }
    return DEMO_STOCHASTIC_MATCHES;
  },

  async getRsiDivergenceMatches(scanSnapshotId?: string): Promise<RsiDivergenceMatch[]> {
    if (scanSnapshotId && activeScanResultsStore[scanSnapshotId]) {
      return activeScanResultsStore[scanSnapshotId].rsiDivergence;
    }
    const last = safeReadStorage<{
      scenario: ScanDemoScenario;
      mode: ScanMode;
      snapshotId: string;
    } | null>(LAST_SCAN_KEY, null).value;
    if (last?.scenario === 'NO_MATCHES') {
      return [];
    }
    if (last?.scenario === 'PARTIAL_COMPLETION') {
      return DEMO_RSI_DIVERGENCE_MATCHES.slice(0, 4).map((m) => ({
        ...m,
        candleFinality: last.mode,
        dataFreshness:
          last.mode === 'INTRADAY_PREVIEW'
            ? 'Intraday Preview (Sementara)'
            : m.dataFreshness,
      }));
    }
    if (last?.mode === 'INTRADAY_PREVIEW') {
      return DEMO_RSI_DIVERGENCE_MATCHES.map((m) => ({
        ...m,
        candleFinality: 'INTRADAY_PREVIEW',
        dataFreshness: 'Intraday Preview (Sementara)',
      }));
    }
    return DEMO_RSI_DIVERGENCE_MATCHES;
  },
};

export function buildDemoScanResultsForScenario(
  mode: ScanMode,
  scenario: ScanDemoScenario
): { stochastic: StochasticScreenerMatch[]; rsiDivergence: RsiDivergenceMatch[] } {
  const freshness =
    mode === 'INTRADAY_PREVIEW'
      ? 'Intraday Preview · Sementara (Demo)'
      : 'EOD 26 Nov 2026 (Demo)';

  if (scenario === 'NO_MATCHES') {
    return { stochastic: [], rsiDivergence: [] };
  }
  if (scenario === 'PARTIAL_COMPLETION') {
    return {
      stochastic: DEMO_STOCHASTIC_MATCHES.slice(0, 5).map((m) => ({
        ...m,
        candleFinality: mode,
        dataFreshness: freshness,
      })),
      rsiDivergence: DEMO_RSI_DIVERGENCE_MATCHES.slice(0, 4).map((m) => ({
        ...m,
        candleFinality: mode,
        dataFreshness: freshness,
      })),
    };
  }
  return {
    stochastic: DEMO_STOCHASTIC_MATCHES.map((m) => ({
      ...m,
      candleFinality: mode,
      dataFreshness: freshness,
    })),
    rsiDivergence: DEMO_RSI_DIVERGENCE_MATCHES.map((m) => ({
      ...m,
      candleFinality: mode,
      dataFreshness: freshness,
    })),
  };
}

export function persistLastCompletedScanMeta(
  mode: ScanMode,
  scenario: ScanDemoScenario,
  snapshotId: string,
  state: ScanProgressState
): void {
  safeWriteStorage(LAST_SCAN_KEY, { mode, scenario, snapshotId, state });
}

export const demoScanService: ScanService = {
  async getTickerUniverse(): Promise<TickerUniverseSnapshot> {
    return DEMO_TICKER_UNIVERSE;
  },

  async startScan(
    mode: ScanMode,
    scenario: ScanDemoScenario
  ): Promise<ScanProgressState> {
    const jobId = `demo-job-${Date.now()}`;
    return {
      jobId,
      mode,
      scenario,
      phase: 'PREPARING',
      universeVersion: DEMO_UNIVERSE_VERSION,
      universeCount: DEMO_TICKER_UNIVERSE.totalEligibleCount,
      processedCount: 0,
      successCount: 0,
      failedCount: 0,
      skippedCount: 0,
      matchesFound: 0,
      progressPct: 5,
      startedAt: new Date().toISOString(),
      completedAt: null,
      dataTimestamp: DEMO_DATA_TIMESTAMP,
      lastScanDate: '26 Nov 2026',
      errorMessage: null,
      interruptedMessage: null,
      isDemo: true,
    };
  },

  async getScanStatus(): Promise<ScanProgressState | null> {
    const last = safeReadStorage<{ state: ScanProgressState } | null>(
      LAST_SCAN_KEY,
      null
    ).value;
    return last?.state ?? null;
  },

  async getScanResults(jobId: string) {
    if (activeScanResultsStore[jobId]) {
      return activeScanResultsStore[jobId];
    }
    return {
      stochastic: await demoScreenerService.getStochasticMatches(),
      rsiDivergence: await demoScreenerService.getRsiDivergenceMatches(),
    };
  },

  async getLatestScan(): Promise<ScanProgressState | null> {
    const last = safeReadStorage<{ state: ScanProgressState } | null>(
      LAST_SCAN_KEY,
      null
    ).value;
    if (last?.state) return last.state;

    return {
      jobId: DEMO_SNAPSHOT_ID,
      mode: 'FINAL_EOD',
      scenario: 'NORMAL_COMPLETION',
      phase: 'COMPLETED',
      universeVersion: DEMO_UNIVERSE_VERSION,
      universeCount: DEMO_TICKER_UNIVERSE.totalEligibleCount,
      processedCount: DEMO_TICKER_UNIVERSE.totalEligibleCount,
      successCount: DEMO_TICKER_UNIVERSE.totalEligibleCount,
      failedCount: 0,
      skippedCount: 0,
      matchesFound:
        DEMO_STOCHASTIC_MATCHES.length + DEMO_RSI_DIVERGENCE_MATCHES.length,
      progressPct: 100,
      startedAt: '2026-11-26T19:00:00+07:00',
      completedAt: '2026-11-26T19:04:00+07:00',
      dataTimestamp: DEMO_DATA_TIMESTAMP,
      lastScanDate: '26 Nov 2026',
      errorMessage: null,
      interruptedMessage: null,
      isDemo: true,
    };
  },

  async getAutoEodSchedule(
    demoState: AutoEodDemoState = 'NORMAL',
    enabled = true
  ): Promise<AutoEodScheduleStatus> {
    return buildAutoEodFixture(demoState, enabled);
  },
};

export const demoCorporateActionService: CorporateActionService = {
  async listEvents(): Promise<CorporateActionEvent[]> {
    return DEMO_CORPORATE_EVENTS;
  },

  async getEventById(id: string): Promise<CorporateActionEvent | null> {
    return DEMO_CORPORATE_EVENTS.find((ev) => ev.id === id) ?? null;
  },

  async listOfficialDividends(): Promise<OfficialDividendItem[]> {
    return DEMO_OFFICIAL_DIVIDENDS;
  },
};

export const demoDividendWatchService: DividendWatchService = {
  async listDividendWatch(): Promise<DividendWatchItem[]> {
    return DEMO_DIVIDEND_WATCH;
  },
};

function getReadNotifIds(): string[] {
  const defaultRead = DEMO_NOTIFICATIONS.filter((n) => n.isRead).map((n) => n.id);
  return safeReadStorage<string[]>(NOTIF_READ_KEY, defaultRead).value;
}

export const demoNotificationService: NotificationService = {
  async listNotifications(): Promise<CorporateNotificationItem[]> {
    const readIds = new Set(getReadNotifIds());
    return DEMO_NOTIFICATIONS.map((item) => ({
      ...item,
      isRead: readIds.has(item.id),
    }));
  },

  async markAsRead(id: string): Promise<CorporateNotificationItem[]> {
    const readIds = new Set(getReadNotifIds());
    readIds.add(id);
    safeWriteStorage(NOTIF_READ_KEY, Array.from(readIds));
    return this.listNotifications();
  },

  async markAllAsRead(): Promise<CorporateNotificationItem[]> {
    const allIds = DEMO_NOTIFICATIONS.map((n) => n.id);
    safeWriteStorage(NOTIF_READ_KEY, allIds);
    return this.listNotifications();
  },
};

export const demoWatchlistRepository: WatchlistRepository = {
  list() {
    const res = safeReadStorage<WatchlistEntry[]>(WATCHLIST_STORAGE_KEY, []);
    const entries = Array.isArray(res.value) ? res.value : [];
    return { entries, storageError: res.error };
  },

  add(ticker: string) {
    const upper = ticker.toUpperCase();
    const current = this.list().entries;
    if (current.some((e) => e.ticker === upper)) {
      return { entries: current, storageError: null };
    }
    const next: WatchlistEntry[] = [
      { ticker: upper, addedAt: new Date().toISOString() },
      ...current,
    ];
    const write = safeWriteStorage(WATCHLIST_STORAGE_KEY, next);
    return { entries: next, storageError: write.error };
  },

  remove(ticker: string) {
    const upper = ticker.toUpperCase();
    const current = this.list().entries;
    const next = current.filter((e) => e.ticker !== upper);
    const write = safeWriteStorage(WATCHLIST_STORAGE_KEY, next);
    return { entries: next, storageError: write.error };
  },

  clear() {
    safeRemoveStorage(WATCHLIST_STORAGE_KEY);
  },
};

export const demoChartDrawingRepository: ChartDrawingRepository = {
  getByTicker(ticker: string) {
    const key = `${DRAWINGS_KEY_PREFIX}${ticker.toUpperCase()}`;
    const res = safeReadStorage<SavedChartDrawing[]>(key, []);
    const drawings = Array.isArray(res.value) ? res.value : [];
    return { drawings, error: res.error };
  },

  saveByTicker(ticker: string, drawings: SavedChartDrawing[]) {
    const key = `${DRAWINGS_KEY_PREFIX}${ticker.toUpperCase()}`;
    return safeWriteStorage(key, drawings);
  },

  clearAll() {
    try {
      const toRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const k = window.localStorage.key(i);
        if (k && k.startsWith(DRAWINGS_KEY_PREFIX)) toRemove.push(k);
      }
      toRemove.forEach((k) => window.localStorage.removeItem(k));
    } catch {
      // ignore
    }
  },
};

export const demoNotesRepository: NotesRepository = {
  getByTicker(ticker: string) {
    const key = `${NOTES_KEY_PREFIX}${ticker.toUpperCase()}`;
    const res = safeReadStorage<StockNote | null>(key, null);
    return { note: res.value, error: res.error };
  },

  saveByTicker(ticker: string, content: string) {
    const upper = ticker.toUpperCase();
    const key = `${NOTES_KEY_PREFIX}${upper}`;
    const note: StockNote = {
      ticker: upper,
      content,
      updatedAt: new Date().toISOString(),
    };
    const write = safeWriteStorage(key, note);
    if (!write.ok) {
      return { note: null, error: write.error };
    }
    return { note, error: null };
  },

  clearAll() {
    try {
      const toRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const k = window.localStorage.key(i);
        if (k && k.startsWith(NOTES_KEY_PREFIX)) toRemove.push(k);
      }
      toRemove.forEach((k) => window.localStorage.removeItem(k));
    } catch {
      // ignore
    }
  },
};

export const demoPreferencesRepository: PreferencesRepository = {
  get(): UserPreferences {
    const res = safeReadStorage<UserPreferences>(
      PREFS_STORAGE_KEY,
      DEFAULT_USER_PREFERENCES
    );
    return { ...DEFAULT_USER_PREFERENCES, ...res.value };
  },

  save(prefs: UserPreferences): UserPreferences {
    const updated = { ...prefs, updatedAt: new Date().toISOString() };
    safeWriteStorage(PREFS_STORAGE_KEY, updated);
    return updated;
  },

  reset(): UserPreferences {
    const fresh = { ...DEFAULT_USER_PREFERENCES, updatedAt: new Date().toISOString() };
    safeWriteStorage(PREFS_STORAGE_KEY, fresh);
    return fresh;
  },
};

/** Reads legacy research only when the account owner requests an import. */
export function legacyResearchEntries() {
  const rows: { kind: string; ticker: string; payload: unknown }[] = [];
  const watchlist = demoWatchlistRepository.list();
  if (watchlist.storageError) throw new Error(watchlist.storageError);
  for (const ticker of new Set(watchlist.entries.map((entry) => entry?.ticker?.toUpperCase()))) {
    if (ticker) rows.push({ kind: 'watchlist', ticker, payload: {} });
  }

  const preferences = safeReadStorage<UserPreferences | null>(PREFS_STORAGE_KEY, null);
  if (preferences.error) throw new Error(preferences.error);
  if (preferences.value) {
    const { updatedAt: _timestamp, ...settings } = preferences.value;
    rows.push({ kind: 'preferences', ticker: '', payload: settings });
  }

  for (const key of Object.keys(window.localStorage)) {
    if (key.startsWith(NOTES_KEY_PREFIX)) {
      const ticker = key.slice(NOTES_KEY_PREFIX.length);
      const { note, error } = demoNotesRepository.getByTicker(ticker);
      if (error) throw new Error(error);
      if (note?.content) rows.push({ kind: 'note', ticker, payload: note.content });
    } else if (key.startsWith(DRAWINGS_KEY_PREFIX)) {
      const ticker = key.slice(DRAWINGS_KEY_PREFIX.length);
      const { drawings, error } = demoChartDrawingRepository.getByTicker(ticker);
      if (error) throw new Error(error);
      if (drawings.length) rows.push({ kind: 'drawing', ticker, payload: drawings });
    }
  }
  // A deterministic lock order keeps concurrent imports of one account safe.
  return rows.sort((a, b) => a.kind.localeCompare(b.kind) || a.ticker.localeCompare(b.ticker));
}
