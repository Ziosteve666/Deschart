import { accountHeaders, b4Enabled } from './b4/client';
import { b3Enabled, type ChartCandle } from './b3';

export const idxEnabled = b3Enabled && b4Enabled && import.meta.env.VITE_DESCHART_IDX === '1';

export interface MarketScan {
  id: number;
  expected: string;
  period: number;
  total: number;
  processed: number;
  status: 'running' | 'complete';
  source: string;
  historical: boolean;
  attempted: string;
}

export interface MarketRow {
  ticker: string;
  freshness: 'current' | 'stale' | 'unavailable' | 'unverified';
  bars: number;
  last_session: string | null;
  reason: string | null;
  rejected: number;
  ma20: number | null;
  ma50: number | null;
  rsi: number | null;
  k: number | null;
  d: number | null;
}

export interface MarketResults { job: MarketScan; total: number; rows: MarketRow[]; counts: Partial<Record<MarketRow['freshness'], number>> }
export interface MarketProfile {
  job: MarketScan; ticker: string; last_session: string | null; reason: string | null;
  freshness: MarketRow['freshness']; rejected: number; series: Omit<ChartCandle, 'timestamp'>[];
}

async function idxResponse(path: string, init?: RequestInit) {
  const response = await fetch('/api/idx/scans' + path, {
    ...init, headers: await accountHeaders(), cache: 'no-store',
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(typeof body.detail === 'string' ? body.detail : 'Data pasar belum tersedia.');
  }
  return response;
}

export async function idxRequest<T>(path: string, init?: RequestInit): Promise<T> {
  return (await idxResponse(path, init)).json();
}

export async function downloadCoverage(id: number) {
  const response = await idxResponse(`/${id}/coverage.csv`);
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = `idx-coverage-${id}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function marketReason(reason: string | null) {
  const labels: Record<string, string> = {
    missing_export: 'Berkas ticker belum tersedia', invalid_ohlcv_rows: 'Ada baris OHLCV yang ditolak',
    invalid_session_or_symbol: 'Sesi atau identitas ticker gagal divalidasi',
    no_valid_ohlcv: 'Tidak ada candle yang lolos validasi',
    coverage_unavailable: 'Di luar cakupan penyedia', suspended: 'Suspensi menurut penyedia',
    session_incomplete: 'Sesi belum lengkap', provider_rate_limited: 'Kuota penyedia tercapai',
    provider_unavailable: 'Penyedia tidak tersedia',
  };
  return reason && (labels[reason] ?? reason);
}

export const freshnessLabels = { current: 'Terkini', stale: 'Historis', unavailable: 'Tidak tersedia', unverified: 'Belum terverifikasi' };
