import { accountHeaders, b4Enabled } from './b4/client';
import type { OhlcvCandle } from '../types/domain';

export const b3Enabled = b4Enabled || import.meta.env.VITE_DESCHART_B3 === '1';
export type DataMode = 'fixture' | 'licensed' | 'personal_csv';

export interface AnalysisCard {
  title: string;
  status: string;
  detail: string;
  signal_date?: string;
  confirmation_date?: string;
  trend?: string;
  support?: number;
  resistance?: number;
  entry?: number;
  entry_zone?: [number, number];
  stop?: number;
  target?: number;
  target2?: number;
  gross_rr?: number;
  net_rr?: number;
  breakout_volume_ratio?: number;
}

export const signalGroups = {
  confirmed: 'Sinyal terkonfirmasi',
  early_watch: 'Early Watch',
  watch: 'Pantauan tren',
  risk_warnings: 'Peringatan risiko',
  developing: 'Belum terkonfirmasi',
  developing_risk_warnings: 'Peringatan sementara',
  history: 'Riwayat sinyal',
} as const;

export type SignalGroup = keyof typeof signalGroups;
export type AnalysisView = Record<SignalGroup, AnalysisCard[]> & {
  notice?: string;
  scenarios: AnalysisCard[];
};

export interface Provenance {
  snapshot_id: string;
  source: string;
  revision: string;
  acquired_at: string;
  published_at: string | null;
  evaluated_at: string;
  session: string;
  finality: 'final' | 'provisional' | 'unknown';
  evaluation_session?: string;
  historical_prices?: boolean;
  adjustment?: 'unknown' | 'raw' | 'split' | 'total_return';
}

export interface ScanOutcome {
  ticker: string;
  label: string;
  notice: string | null;
  analysis_id: string | null;
}

export interface ScanRow extends ScanOutcome {
  status: 'success' | 'failed' | 'skipped' | 'unavailable';
  stochastic: AnalysisView | null;
  rsi: AnalysisView | null;
  provenance: Provenance | null;
}

export interface Job {
  id: string;
  kind: 'manual' | 'eod';
  session: string;
  status: 'queued' | 'running' | 'complete' | 'partial' | 'failed' | 'incomplete';
  label: string;
  attempt: number;
  processed: number;
  retry_at: string | null;
  rsi_period?: number | null;
  rsi_owner_revision?: number | null;
  limit: number;
  universe_count: number;
  universe_revision: string;
  published_at: string | null;
  counts: Record<ScanRow['status'], number>;
  outcomes: ScanOutcome[];
}

interface EodSnapshot {
  release: string;
  session: string;
  published_at: string;
  freshness: 'current' | 'stale' | 'calendar_unavailable' | 'settings_changed';
  validated: number;
  suspended: number;
  unavailable: number;
  missing_turnover: number;
  short_history: number;
  rsi_period?: number;
}

export interface ScreenerResult {
  mode: DataMode;
  source: string;
  current: boolean;
  job: Job | null;
  rows: ScanRow[];
  eod_snapshot?: EodSnapshot;
  pagination?: { offset: number; next_offset: number | null };
}

export interface MarketStatus {
  eod_snapshot?: EodSnapshot;
  mode: DataMode;
  source: string;
  revision: string;
  updated_at: string;
  supported_count: number;
  unavailable: string[];
  gaps: string[];
  scan_limit: number;
  scan_count: number;
  scan_available: boolean;
  scan_notice?: string | null;
  expected_session: string | null;
  fixture_tickers: string[];
}

export interface EodStatus {
  enabled: boolean;
  expected_session: string | null;
  missed_sessions: string[];
  incomplete_sessions?: string[];
  last_completed_session: string | null;
  last_successful_update: string | null;
  history: Array<Pick<Job, 'id' | 'session' | 'label' | 'attempt'>>;
}

export type ScanArchive = Pick<Job, 'id' | 'kind' | 'session' | 'label' | 'rsi_period' | 'published_at'>;

export interface WatchlistSnapshot {
  mode: DataMode;
  current: boolean;
  session: string | null;
  rows: Array<{
    ticker: string;
    analysis_id: string | null;
    close: number | null;
    previous_close: number | null;
    stochastic: string | null;
    rsi: string | null;
  }>;
}

export interface CorporateEvent {
  id: string;
  ticker: string;
  kind: 'split' | 'reverse_split' | 'dividend' | 'rights_issue' | 'symbol_change' | 'suspension' | 'other';
  status: 'confirmed' | 'cancelled';
  announced_at: string;
  effective_date: string;
  source_ref: string;
  cash_idr_per_share: string | null;
  ratio_from: number | null;
  ratio_to: number | null;
  new_ticker: string | null;
}

export type CorporateFeed = { status: 'unavailable' } | {
  status: 'available';
  source: string;
  revision: string;
  published_at: string;
  stale: boolean;
  events: CorporateEvent[];
  next_offset: number | null;
};

export interface ChartCandle extends OhlcvCandle {
  date: string;
  traded_value_idr: number | null;
  finality: Provenance['finality'];
  ma20: number | null;
  ma50: number | null;
  rsi: number | null;
  k: number | null;
  d: number | null;
}

export interface StockAnalysis {
  mode: DataMode;
  archived: boolean;
  ticker: string;
  rsi_period: number;
  provenance: Provenance;
  series: Omit<ChartCandle, 'timestamp'>[];
  views: Record<'stochastic' | 'rsi' | 'planner', AnalysisView>;
  contracts: { planner: { items: Array<{ kind: 'BOW' | 'BOB'; status: string }> } };
  markers: Array<{ date: string; label: string }>;
}

export function stockPath(ticker: string, analysisId?: string | null, tab?: 'planner') {
  const address = `/stocks/${encodeURIComponent(ticker)}`;
  const params = new URLSearchParams();
  if (analysisId) params.set('analisis', analysisId);
  if (tab) params.set('tab', tab);
  return params.size ? `${address}?${params}` : address;
}

export function isActive(job: Job | null) {
  return job?.status === 'queued' || job?.status === 'running';
}

export function sessionTimestamp(session: string) {
  return Date.parse(`${session}T09:00:00+07:00`);
}

export function formatSession(session: string) {
  return new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium' }).format(new Date(session));
}

export function formatWib(iso: string) {
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short',
  }).format(new Date(iso)) + ' WIB';
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = b4Enabled ? await accountHeaders() : init?.headers;
  const response = await fetch(`/api/b3${path}`, { ...init, cache: 'no-store', headers });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(typeof body?.detail === 'string' ? body.detail : 'Data belum dapat dimuat. Coba lagi sebentar.');
  }
  return response.json() as Promise<T>;
}

export const b3 = {
  tickers: (query: string, signal: AbortSignal) => request<{ mode: DataMode; symbols: string[] }>(
    `/tickers?query=${encodeURIComponent(query.trim().slice(0, 12))}`, { signal },
  ),
  status: (signal: AbortSignal) => request<MarketStatus>('/status', { signal }),
  screener: (signal: AbortSignal, archive?: string | null) => request<ScreenerResult>(
    archive ? `/screener?job_id=${encodeURIComponent(archive)}` : '/screener', { signal },
  ),
  eodScreener: (signal: AbortSignal, indicator: 'stochastic' | 'rsi', ticker: string,
    group: SignalGroup | 'all', offset: number, release: string | null) => {
    const query = new URLSearchParams({ indicator, ticker, offset: String(offset), limit: '50' });
    if (group !== 'all') query.set('group', group);
    if (release) query.set('release', release);
    return request<ScreenerResult>(`/screener?${query}`, { signal });
  },
  history: (signal: AbortSignal) => request<ScanArchive[]>('/screener/history', { signal }),
  watchlist: (symbols: string, signal: AbortSignal) => request<WatchlistSnapshot>(
    `/watchlist?symbols=${encodeURIComponent(symbols)}`, { signal },
  ),
  corporateActions: (offset: number, signal: AbortSignal, revision?: string) => {
    const query = new URLSearchParams({ offset: String(offset) });
    if (revision) query.set('revision', revision);
    return request<CorporateFeed>(`/corporate-actions?${query}`, { signal });
  },
  latest: (signal: AbortSignal) => request<Job | null>('/scans/latest', { signal }),
  job: (id: string, signal: AbortSignal) => request<Job>(`/scans/${id}`, { signal }),
  eod: (signal: AbortSignal) => request<EodStatus>('/eod', { signal }),
  profile: (ticker: string, id: string | null, signal: AbortSignal) => request<StockAnalysis>(
    `/stocks/${encodeURIComponent(ticker)}${id ? `?analysis_id=${encodeURIComponent(id)}` : ''}`,
    { signal },
  ),
  start: (token: string, retry?: string) => request<Job>(retry ? `/scans/${retry}/retry` : '/scans', {
    method: 'POST',
    headers: { 'X-Deschart-Scan-Token': token },
  }),
};
