import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Search,
} from 'lucide-react';
import {
  DemoBadge,
  FinalityTag,
  GlassPanel,
  TableSkeleton,
} from '../../components/glass/GlassPrimitives';
import { useScan } from '../../context/ScanContext';
import { cn, formatIdr, formatPctSigned } from '../../lib/formatters';
import type {
  RsiDivergenceDirection,
  RsiDivergenceStatus,
} from '../../types/domain';

export interface RsiFilterState {
  direction: 'ALL' | RsiDivergenceDirection;
  status: 'ALL' | RsiDivergenceStatus;
  search: string;
  sortBy: 'T2_DESC' | 'CHANGE_DESC' | 'TICKER';
}

export function RsiDivergenceTab({
  filters,
  onChangeFilters,
  onGoToManualScan,
}: {
  filters: RsiFilterState;
  onChangeFilters: (next: RsiFilterState) => void;
  onGoToManualScan: () => void;
}) {
  const navigate = useNavigate();
  const { rsiResults, isScanning, scanState } = useScan();
  const [expandedTicker, setExpandedTicker] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    const list = rsiResults.filter((item) => {
      if (filters.direction !== 'ALL' && item.direction !== filters.direction) {
        return false;
      }
      if (filters.status !== 'ALL' && item.status !== filters.status) {
        return false;
      }
      if (
        q &&
        !item.ticker.toLowerCase().includes(q) &&
        !item.companyName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (filters.sortBy === 'T2_DESC') return b.t2Date.localeCompare(a.t2Date);
      if (filters.sortBy === 'CHANGE_DESC')
        return b.dailyChangePct - a.dailyChangePct;
      return a.ticker.localeCompare(b.ticker);
    });
    return sorted;
  }, [rsiResults, filters]);

  const hasActiveFilter =
    filters.direction !== 'ALL' ||
    filters.status !== 'ALL' ||
    filters.search.trim().length > 0 ||
    filters.sortBy !== 'T2_DESC';

  const resetFilters = () => {
    onChangeFilters({
      direction: 'ALL',
      status: 'ALL',
      search: '',
      sortBy: 'T2_DESC',
    });
  };

  return (
    <div className="space-y-4">
      <GlassPanel className="p-4 sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-[#223042]">
                RSI Divergence Screener
              </h2>
              <DemoBadge label="DATA DEMO" />
              <FinalityTag
                finality={rsiResults[0]?.candleFinality ?? scanState.mode}
              />
            </div>
            <p className="mt-1 text-xs text-[#617287]">
              Menampilkan divergensi Bullish/Bearish (Regular & Hidden) beserta titik T1/T2 dari data demo. Bukan jaminan pembalikan arah harga.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'ALL', label: 'Semua Arah' },
                { id: 'BULLISH', label: 'Bullish' },
                { id: 'BEARISH', label: 'Bearish' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() =>
                  onChangeFilters({ ...filters, direction: opt.id })
                }
                className={cn(
                  'rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0',
                  filters.direction === opt.id
                    ? 'bg-[#4A7296] text-white shadow-xs'
                    : 'bg-white/65 text-[#355674] hover:bg-white'
                )}
              >
                {opt.label}
              </button>
            ))}

            <span className="hidden sm:inline text-[#C8D8E8]" aria-hidden="true">
              |
            </span>

            {(
              [
                { id: 'ALL', label: 'Semua Status' },
                { id: 'CONFIRMED', label: 'Confirmed' },
                { id: 'DEVELOPING', label: 'Developing' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() =>
                  onChangeFilters({ ...filters, status: opt.id })
                }
                className={cn(
                  'rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0',
                  filters.status === opt.id
                    ? 'bg-[#355674] text-white shadow-xs'
                    : 'bg-white/65 text-[#355674] hover:bg-white'
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#617287]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={filters.search}
              onChange={(e) =>
                onChangeFilters({ ...filters, search: e.target.value })
              }
              aria-label="Cari ticker atau perusahaan pada hasil RSI Divergence"
              placeholder="Cari kode atau nama emiten..."
              className="glass-input w-full rounded-xl py-2 pl-9 pr-3 text-sm text-[#223042]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs font-medium text-[#617287]" htmlFor="rsi-sort">
              Urutkan:
            </label>
            <select
              id="rsi-sort"
              value={filters.sortBy}
              onChange={(e) =>
                onChangeFilters({
                  ...filters,
                  sortBy: e.target.value as RsiFilterState['sortBy'],
                })
              }
              className="glass-input rounded-xl px-3 py-2 text-xs font-semibold text-[#223042]"
            >
              <option value="T2_DESC">Tanggal T2 Terbaru</option>
              <option value="CHANGE_DESC">Perubahan Harian (%)</option>
              <option value="TICKER">Kode Ticker (A–Z)</option>
            </select>

            {hasActiveFilter && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#C8D8E8] bg-white/75 px-3 py-2 text-xs font-semibold text-[#355674] hover:bg-white whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reset Filter</span>
              </button>
            )}
          </div>
        </div>
      </GlassPanel>

      {isScanning ? (
        <GlassPanel crisp>
          <div className="border-b border-[#C8D8E8]/50 px-4 py-3 text-xs font-medium text-[#355674]">
            Simulasi Manual Scan sedang berjalan ({scanState.progressPct}%)...
          </div>
          <TableSkeleton rows={4} />
        </GlassPanel>
      ) : filtered.length === 0 ? (
        <GlassPanel crisp className="p-8 text-center">
          <p className="text-base font-semibold text-[#223042]">
            Tidak ada hasil RSI Divergence
          </p>
          <p className="mt-1 text-sm text-[#617287]">
            {rsiResults.length === 0
              ? 'Simulasi scan terbaru tidak menghasilkan kandidat RSI Divergence.'
              : 'Tidak ada emiten yang cocok dengan kombinasi filter arah/status saat ini.'}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {hasActiveFilter && (
              <button
                type="button"
                onClick={resetFilters}
                className="rounded-xl bg-[#4A7296] px-4 py-2 text-xs font-semibold text-white hover:bg-[#355674]"
              >
                Reset Filter
              </button>
            )}
            <button
              type="button"
              onClick={onGoToManualScan}
              className="rounded-xl border border-[#C8D8E8] bg-white/80 px-4 py-2 text-xs font-semibold text-[#355674] hover:bg-white"
            >
              Buka Manual Scan
            </button>
          </div>
        </GlassPanel>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => {
            const isExpanded = expandedTicker === item.ticker;
            const isBull = item.direction === 'BULLISH';
            const positive = item.dailyChangePct >= 0;

            return (
              <GlassPanel key={item.ticker} crisp className="p-4 sm:p-5">
                <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-base font-bold text-[#223042]">
                        {item.ticker}
                      </span>
                      <span
                        className={cn(
                          'inline-flex rounded-md border px-2 py-0.5 text-xs font-semibold',
                          isBull
                            ? 'border-[#13856E]/30 bg-[#13856E]/10 text-[#0F6956]'
                            : 'border-[#C85D68]/35 bg-[#C85D68]/10 text-[#9B3B45]'
                        )}
                      >
                        {isBull ? 'Bullish' : 'Bearish'} {item.kind === 'REGULAR' ? 'Regular' : 'Hidden'}
                      </span>
                      <span
                        className={cn(
                          'inline-flex rounded-md border px-2 py-0.5 text-xs font-semibold',
                          item.status === 'CONFIRMED'
                            ? 'border-[#4A7296]/30 bg-[#DCE9F5]/80 text-[#355674]'
                            : 'border-[#D5A04A]/40 bg-[#D5A04A]/14 text-[#8A6118]'
                        )}
                      >
                        {item.status === 'CONFIRMED' ? 'Confirmed' : 'Developing'} · {item.signalAgeLabel}
                      </span>
                    </div>

                    <p className="text-xs text-[#617287]">
                      {item.companyName} · {item.trendContext} · {item.dataFreshness}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-4 md:justify-end">
                    <div className="font-mono text-xs tabular-nums text-[#355674]">
                      <div>
                        T1 ({item.t1Date}): RSI {item.rsiT1.toFixed(1)}
                      </div>
                      <div>
                        T2 ({item.t2Date}): RSI {item.rsiT2.toFixed(1)}
                      </div>
                    </div>

                    <div className="text-right font-mono tabular-nums">
                      <div className="text-sm font-bold text-[#223042]">
                        {formatIdr(item.latestPrice)}
                      </div>
                      <div
                        className={cn(
                          'text-xs font-semibold',
                          positive ? 'text-[#13856E]' : 'text-[#C85D68]'
                        )}
                      >
                        {formatPctSigned(item.dailyChangePct)}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedTicker(isExpanded ? null : item.ticker)
                        }
                        aria-expanded={isExpanded}
                        className="inline-flex items-center gap-1 rounded-xl border border-[#C8D8E8] bg-white/80 px-3 py-2 text-xs font-semibold text-[#355674] hover:bg-white whitespace-nowrap"
                      >
                        <span>Detail</span>
                        {isExpanded ? (
                          <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => navigate(`/stocks/${item.ticker}`)}
                        className="inline-flex items-center gap-1 rounded-xl bg-[#4A7296] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#355674] whitespace-nowrap"
                      >
                        <span>Profil</span>
                        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>

                {isExpanded && (
                  <div className="mt-3 border-t border-[#C8D8E8]/60 pt-3 text-xs leading-relaxed text-[#355674]">
                    <p className="font-semibold text-[#223042]">
                      Penjelasan Kondisi Teknis (Demo)
                    </p>
                    <p className="mt-1">{item.technicalExplanation}</p>
                    <p className="mt-1 font-mono text-[11px] text-[#617287] tabular-nums">
                      Harga T1: {formatIdr(item.priceT1)} → Harga T2: {formatIdr(item.priceT2)}
                    </p>
                  </div>
                )}
              </GlassPanel>
            );
          })}
        </div>
      )}
    </div>
  );
}
