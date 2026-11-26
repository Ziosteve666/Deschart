import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, RotateCcw, Search } from 'lucide-react';
import {
  DemoBadge,
  FinalityTag,
  GlassPanel,
  TableSkeleton,
} from '../../components/glass/GlassPrimitives';
import { useScan } from '../../context/ScanContext';
import { cn, formatIdr, formatPctSigned } from '../../lib/formatters';
import type { StochasticScreenerMatch, StochasticSignalType } from '../../types/domain';

type SignalFilter = 'ALL' | StochasticSignalType;
type SortKey = 'AGE' | 'CHANGE_DESC' | 'PRICE_DESC' | 'TICKER';

export interface StochasticFilterState {
  signal: SignalFilter;
  search: string;
  sortBy: SortKey;
}

const SIGNAL_LABELS: Record<StochasticSignalType, string> = {
  GOLDEN_CROSS: 'Golden Cross',
  EARLY_SIGNAL: 'Early Signal',
  DEAD_CROSS: 'Dead Cross',
};

function signalTone(type: StochasticSignalType): string {
  if (type === 'GOLDEN_CROSS') {
    return 'border-[#13856E]/30 bg-[#13856E]/10 text-[#0F6956]';
  }
  if (type === 'DEAD_CROSS') {
    return 'border-[#C85D68]/35 bg-[#C85D68]/10 text-[#9B3B45]';
  }
  return 'border-[#D5A04A]/40 bg-[#D5A04A]/14 text-[#8A6118]';
}

export function StochasticTab({
  filters,
  onChangeFilters,
  onGoToManualScan,
}: {
  filters: StochasticFilterState;
  onChangeFilters: (next: StochasticFilterState) => void;
  onGoToManualScan: () => void;
}) {
  const navigate = useNavigate();
  const { stochasticResults, isScanning, scanState } = useScan();
  const [selectedTicker, setSelectedTicker] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    const list = stochasticResults.filter((item) => {
      if (filters.signal !== 'ALL' && item.signalType !== filters.signal) {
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
      if (filters.sortBy === 'AGE') return a.signalAgeDays - b.signalAgeDays;
      if (filters.sortBy === 'CHANGE_DESC')
        return b.dailyChangePct - a.dailyChangePct;
      if (filters.sortBy === 'PRICE_DESC') return b.latestPrice - a.latestPrice;
      return a.ticker.localeCompare(b.ticker);
    });
    return sorted;
  }, [stochasticResults, filters]);

  const hasActiveFilter =
    filters.signal !== 'ALL' ||
    filters.search.trim().length > 0 ||
    filters.sortBy !== 'AGE';

  const resetFilters = () => {
    onChangeFilters({ signal: 'ALL', search: '', sortBy: 'AGE' });
  };

  return (
    <div className="space-y-4">
      <GlassPanel className="p-4 sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-[#223042]">
                Stochastic Screener (10, 5, 5)
              </h2>
              <DemoBadge label="DATA DEMO" />
              <FinalityTag
                finality={
                  stochasticResults[0]?.candleFinality ?? scanState.mode
                }
              />
            </div>
            <p className="mt-1 text-xs text-[#617287]">
              Menampilkan kandidat sinyal Golden Cross, Early Signal, dan Dead Cross dari fixture demo. Bukan probabilitas keberhasilan.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'ALL', label: 'Semua' },
                { id: 'GOLDEN_CROSS', label: 'Golden Cross' },
                { id: 'EARLY_SIGNAL', label: 'Early Signal' },
                { id: 'DEAD_CROSS', label: 'Dead Cross' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() =>
                  onChangeFilters({ ...filters, signal: opt.id })
                }
                className={cn(
                  'rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0',
                  filters.signal === opt.id
                    ? 'bg-[#4A7296] text-white shadow-xs'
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
              aria-label="Cari ticker atau nama emiten pada hasil Stochastic"
              placeholder="Cari kode atau nama emiten..."
              className="glass-input w-full rounded-xl py-2 pl-9 pr-3 text-sm text-[#223042]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs font-medium text-[#617287]" htmlFor="stoch-sort">
              Urutkan:
            </label>
            <select
              id="stoch-sort"
              value={filters.sortBy}
              onChange={(e) =>
                onChangeFilters({
                  ...filters,
                  sortBy: e.target.value as SortKey,
                })
              }
              className="glass-input rounded-xl px-3 py-2 text-xs font-semibold text-[#223042]"
            >
              <option value="AGE">Usia Sinyal (Terbaru)</option>
              <option value="CHANGE_DESC">Perubahan Harian (%)</option>
              <option value="PRICE_DESC">Harga Tertinggi</option>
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
            Simulasi Manual Scan sedang berjalan ({scanState.progressPct}%)... Memperbarui hasil demo.
          </div>
          <TableSkeleton rows={5} />
        </GlassPanel>
      ) : filtered.length === 0 ? (
        <GlassPanel crisp className="p-8 text-center">
          <p className="text-base font-semibold text-[#223042]">
            Tidak ada saham yang cocok
          </p>
          <p className="mt-1 text-sm text-[#617287]">
            {stochasticResults.length === 0
              ? 'Hasil scan demo saat ini tidak menemukan saham yang memenuhi kriteria Stochastic.'
              : 'Coba ubah filter sinyal atau kata kunci pencarian kamu.'}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {hasActiveFilter && (
              <button
                type="button"
                onClick={resetFilters}
                className="rounded-xl bg-[#4A7296] px-4 py-2 text-xs font-semibold text-white hover:bg-[#355674]"
              >
                Hapus Filter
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
        <>
          {/* Desktop Table (sharp unblurred surface) */}
          <GlassPanel crisp className="hidden overflow-hidden md:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#C8D8E8]/70 bg-[#DCE9F5]/45 text-xs font-semibold text-[#355674]">
                    <th className="px-4 py-3">Saham</th>
                    <th className="px-4 py-3">Sinyal</th>
                    <th className="px-4 py-3">Usia</th>
                    <th className="px-4 py-3">Konteks Tren & Volume</th>
                    <th className="px-4 py-3">Likuiditas</th>
                    <th className="px-4 py-3 text-right">Harga</th>
                    <th className="px-4 py-3 text-right">Harian</th>
                    <th className="px-4 py-3">Kesegaran Data</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#C8D8E8]/50">
                  {filtered.map((item: StochasticScreenerMatch) => {
                    const isSelected = selectedTicker === item.ticker;
                    const positive = item.dailyChangePct >= 0;
                    return (
                      <tr
                        key={item.ticker}
                        onClick={() => setSelectedTicker(item.ticker)}
                        className={cn(
                          'cursor-pointer transition-colors',
                          isSelected
                            ? 'bg-[#DCE9F5]/65'
                            : 'hover:bg-[#DCE9F5]/30'
                        )}
                      >
                        <td className="px-4 py-3">
                          <div className="font-mono font-bold text-[#223042]">
                            {item.ticker}
                          </div>
                          <div className="max-w-[190px] truncate text-xs text-[#617287]">
                            {item.companyName}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={cn(
                              'inline-flex rounded-md border px-2 py-0.5 text-xs font-semibold whitespace-nowrap',
                              signalTone(item.signalType)
                            )}
                          >
                            {SIGNAL_LABELS[item.signalType]}
                          </span>
                          <div className="mt-1 font-mono text-[11px] tabular-nums text-[#617287]">
                            %K {item.stochK.toFixed(1)} · %D {item.stochD.toFixed(1)}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs font-semibold tabular-nums text-[#223042]">
                          {item.signalAgeLabel}
                        </td>
                        <td className="px-4 py-3">
                          <div className="text-xs font-medium text-[#223042]">
                            {item.trendContext}
                          </div>
                          <div className="mt-0.5 text-xs text-[#617287]">
                            Vol: {item.volumeContext}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs font-medium text-[#355674]">
                          {item.liquidityLabel}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-[#223042]">
                          {formatIdr(item.latestPrice)}
                        </td>
                        <td
                          className={cn(
                            'px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums',
                            positive ? 'text-[#13856E]' : 'text-[#C85D68]'
                          )}
                        >
                          {formatPctSigned(item.dailyChangePct)}
                        </td>
                        <td className="px-4 py-3 text-xs text-[#617287]">
                          {item.dataFreshness}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              navigate(`/stocks/${item.ticker}`);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#4A7296] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#355674] whitespace-nowrap"
                          >
                            <span>Profil</span>
                            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </GlassPanel>

          {/* Mobile Compact Cards */}
          <div className="space-y-3 md:hidden">
            {filtered.map((item) => {
              const positive = item.dailyChangePct >= 0;
              return (
                <GlassPanel key={item.ticker} crisp className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-base font-bold text-[#223042]">
                          {item.ticker}
                        </span>
                        <span
                          className={cn(
                            'inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold',
                            signalTone(item.signalType)
                          )}
                        >
                          {SIGNAL_LABELS[item.signalType]} · {item.signalAgeLabel}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-[#617287]">
                        {item.companyName}
                      </p>
                    </div>

                    <div className="text-right tabular-nums shrink-0">
                      <p className="font-mono text-sm font-bold text-[#223042]">
                        {formatIdr(item.latestPrice)}
                      </p>
                      <p
                        className={cn(
                          'font-mono text-xs font-semibold',
                          positive ? 'text-[#13856E]' : 'text-[#C85D68]'
                        )}
                      >
                        {formatPctSigned(item.dailyChangePct)}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 text-xs text-[#617287] space-y-0.5">
                    <p>{item.trendContext}</p>
                    <p>
                      Vol: {item.volumeContext} · Likuiditas: {item.liquidityLabel} · {item.dataFreshness}
                    </p>
                  </div>

                  <div className="mt-3 flex justify-end">
                    <button
                      type="button"
                      onClick={() => navigate(`/stocks/${item.ticker}`)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#4A7296] px-4 py-2 text-xs font-semibold text-white hover:bg-[#355674]"
                    >
                      <span>Buka Profil Saham</span>
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </GlassPanel>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
