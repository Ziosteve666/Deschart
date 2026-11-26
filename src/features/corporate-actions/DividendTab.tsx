import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, Bookmark, Search } from 'lucide-react';
import {
  DemoBadge,
  GlassPanel,
  RiskDisclaimerBox,
} from '../../components/glass/GlassPrimitives';
import { useWatchlist } from '../../context/WatchlistContext';
import { cn, formatDateId, formatIdr } from '../../lib/formatters';
import type {
  CorporateActionEvent,
  DividendWatchItem,
  OfficialDividendItem,
} from '../../types/domain';
import { assessmentLabelId } from './EventDetailDrawer';

type DividendClass = 'OFFICIAL' | 'WATCH';

export function DividendTab({
  officialDividends,
  dividendWatch,
  allEvents,
  onSelectEvent,
}: {
  officialDividends: OfficialDividendItem[];
  dividendWatch: DividendWatchItem[];
  allEvents: CorporateActionEvent[];
  onSelectEvent: (ev: CorporateActionEvent) => void;
}) {
  const navigate = useNavigate();
  const { isInWatchlist, toggleTicker } = useWatchlist();

  const [mode, setMode] = useState<DividendClass>('OFFICIAL');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'DATE' | 'YIELD' | 'TICKER'>('DATE');
  const [periodFilter, setPeriodFilter] = useState<'ALL' | '2026-11' | '2026-12'>(
    'ALL'
  );

  const filteredOfficial = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = officialDividends.filter((item) => {
      if (
        q &&
        !item.ticker.toLowerCase().includes(q) &&
        !item.companyName.toLowerCase().includes(q)
      ) {
        return false;
      }
      if (periodFilter !== 'ALL' && !item.cumDate.startsWith(periodFilter)) {
        return false;
      }
      return true;
    });
    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortBy === 'YIELD') return b.estimatedYieldPct - a.estimatedYieldPct;
      if (sortBy === 'TICKER') return a.ticker.localeCompare(b.ticker);
      return a.cumDate.localeCompare(b.cumDate);
    });
    return sorted;
  }, [officialDividends, search, sortBy, periodFilter]);

  const filteredWatch = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = dividendWatch.filter((item) => {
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
    sorted.sort((a, b) => a.ticker.localeCompare(b.ticker));
    return sorted;
  }, [dividendWatch, search]);

  const openOfficialDetail = (eventId: string) => {
    const found = allEvents.find((e) => e.id === eventId);
    if (found) onSelectEvent(found);
  };

  return (
    <div className="space-y-4">
      <GlassPanel className="p-4 sm:p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-[#223042]">
                Dividen Resmi & Dividend Watch
              </h2>
              <DemoBadge label="DATA DEMO" />
            </div>
            <p className="mt-1 text-xs text-[#617287]">
              Memisahkan pengumuman dividen resmi dari kandidat musiman historis (Dividend Watch).
            </p>
          </div>

          <div className="flex items-center gap-1.5 rounded-xl bg-white/60 p-1">
            <button
              type="button"
              onClick={() => setMode('OFFICIAL')}
              className={cn(
                'rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap',
                mode === 'OFFICIAL'
                  ? 'bg-[#4A7296] text-white'
                  : 'text-[#355674] hover:bg-white'
              )}
            >
              Dividen Resmi ({officialDividends.length})
            </button>
            <button
              type="button"
              onClick={() => setMode('WATCH')}
              className={cn(
                'rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap',
                mode === 'WATCH'
                  ? 'bg-[#355674] text-white'
                  : 'text-[#355674] hover:bg-white'
              )}
            >
              Dividend Watch ({dividendWatch.length})
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-sm">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#617287]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Cari kode saham di daftar dividen"
              placeholder="Cari ticker atau emiten..."
              className="glass-input w-full rounded-xl py-2 pl-9 pr-3 text-xs text-[#223042]"
            />
          </div>

          {mode === 'OFFICIAL' && (
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter periode Cum Date"
                value={periodFilter}
                onChange={(e) =>
                  setPeriodFilter(e.target.value as 'ALL' | '2026-11' | '2026-12')
                }
                className="glass-input rounded-xl px-3 py-2 text-xs font-semibold text-[#223042]"
              >
                <option value="ALL">Semua Periode</option>
                <option value="2026-11">Cum Date Nov 2026</option>
                <option value="2026-12">Cum Date Des 2026</option>
              </select>

              <select
                aria-label="Urutkan dividen resmi"
                value={sortBy}
                onChange={(e) =>
                  setSortBy(e.target.value as 'DATE' | 'YIELD' | 'TICKER')
                }
                className="glass-input rounded-xl px-3 py-2 text-xs font-semibold text-[#223042]"
              >
                <option value="DATE">Cum Date Terdekat</option>
                <option value="YIELD">Estimasi Yield Tertinggi</option>
                <option value="TICKER">Ticker (A–Z)</option>
              </select>
            </div>
          )}
        </div>
      </GlassPanel>

      {mode === 'OFFICIAL' ? (
        <>
          <RiskDisclaimerBox title="Catatan Dividen Resmi (Demo)">
            Yield dividen saja bukan alasan untuk membeli saham. Perhitungkan potensi penurunan harga saat Ex Date dan struktur tren teknikal.
          </RiskDisclaimerBox>

          {filteredOfficial.length === 0 ? (
            <GlassPanel crisp className="p-8 text-center text-sm text-[#617287]">
              Tidak ada dividen resmi demo yang cocok dengan filter saat ini.
            </GlassPanel>
          ) : (
            <div className="space-y-3">
              {filteredOfficial.map((item) => {
                const saved = isInWatchlist(item.ticker);
                return (
                  <GlassPanel key={item.id} crisp className="p-4 sm:p-5 space-y-3">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-base font-bold text-[#223042]">
                            {item.ticker}
                          </span>
                          <span className="rounded-md border border-[#13856E]/30 bg-[#13856E]/10 px-2 py-0.5 text-[11px] font-semibold text-[#0F6956]">
                            Dividen Resmi (Demo)
                          </span>
                          <span className="rounded-md border border-[#C8D8E8] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#355674]">
                            Status: {item.revisionStatus}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-[#617287]">
                          {item.companyName} · {item.sourceLabel} · Penilaian:{' '}
                          {assessmentLabelId(item.assessmentLabel)}
                        </p>
                      </div>

                      <div className="font-mono tabular-nums sm:text-right">
                        <p className="text-base font-bold text-[#223042]">
                          {formatIdr(item.dividendPerShareIdr)} / saham
                        </p>
                        <p className="text-xs font-semibold text-[#4A7296]">
                          Estimasi Yield: {item.estimatedYieldPct.toFixed(2)}%
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5 rounded-xl bg-[#EEF3F8]/70 p-3 font-mono text-xs tabular-nums">
                      <div>
                        <p className="text-[10px] text-[#617287]">Pengumuman</p>
                        <p className="font-semibold text-[#223042]">
                          {formatDateId(item.announcementDate)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-[#617287]">Cum Date</p>
                        <p className="font-semibold text-[#223042]">
                          {formatDateId(item.cumDate)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-[#617287]">Ex Date</p>
                        <p className="font-semibold text-[#223042]">
                          {formatDateId(item.exDate)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-[#617287]">Recording</p>
                        <p className="font-semibold text-[#223042]">
                          {formatDateId(item.recordingDate)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-[#617287]">Pembayaran</p>
                        <p className="font-semibold text-[#223042]">
                          {formatDateId(item.paymentDate)}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <p className="text-xs text-[#617287]">{item.riskNotes[0]}</p>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => toggleTicker(item.ticker)}
                          className={cn(
                            'inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-semibold',
                            saved
                              ? 'border-[#4A7296]/35 bg-[#DCE9F5] text-[#223042]'
                              : 'border-[#C8D8E8] bg-white text-[#355674]'
                          )}
                        >
                          <Bookmark
                            className={cn('h-3.5 w-3.5', saved && 'fill-current')}
                            aria-hidden="true"
                          />
                          <span>{saved ? 'Di Watchlist' : 'Watchlist'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openOfficialDetail(item.eventId)}
                          className="rounded-lg border border-[#C8D8E8] bg-white px-3 py-1.5 text-xs font-semibold text-[#355674] hover:bg-[#DCE9F5]/50"
                        >
                          Detail Event
                        </button>
                        <button
                          type="button"
                          onClick={() => navigate(`/stocks/${item.ticker}`)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#4A7296] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#355674]"
                        >
                          <span>Profil</span>
                          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </GlassPanel>
                );
              })}
            </div>
          )}
        </>
      ) : (
        <>
          <RiskDisclaimerBox
            title="Perbedaan Penting: Dividend Watch Bukan Pengumuman Resmi"
            variant="warning"
          >
            Daftar di bawah hanya memantau pola historis musiman emiten. Tanggal maupun nominal dividen periode berikutnya BELUM diumumkan secara resmi dan tidak direkayasa.
          </RiskDisclaimerBox>

          {filteredWatch.length === 0 ? (
            <GlassPanel crisp className="p-8 text-center text-sm text-[#617287]">
              Tidak ada emiten dalam pantauan musiman yang cocok.
            </GlassPanel>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {filteredWatch.map((item) => {
                const saved = isInWatchlist(item.ticker);
                return (
                  <GlassPanel key={item.id} crisp className="p-4 sm:p-5 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-base font-bold text-[#223042]">
                            {item.ticker}
                          </span>
                          <span className="rounded-md border border-[#D5A04A]/45 bg-[#D5A04A]/14 px-2 py-0.5 text-[11px] font-semibold text-[#8A6118]">
                            Estimasi Musiman · Belum Resmi
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-[#617287]">
                          {item.companyName}
                        </p>
                      </div>

                      <span className="text-xs font-semibold text-[#355674]">
                        {assessmentLabelId(item.assessmentLabel)}
                      </span>
                    </div>

                    <div className="space-y-1 text-xs text-[#355674]">
                      <p>
                        <strong>Pola historis:</strong> {item.historicalPattern}
                      </p>
                      <p className="font-mono tabular-nums">
                        <strong>Riwayat sebelumnya:</strong> {item.previousDatesSummary}{' '}
                        {item.priorDividendPerShareIdr !== null
                          ? `(${formatIdr(item.priorDividendPerShareIdr)}/saham pada ${item.priorPaymentYear})`
                          : ''}
                      </p>
                      <p>
                        <strong>Jendela perkiraan:</strong> {item.estimatedSeasonalWindow}
                      </p>
                      <p className="text-[#617287]">
                        Kelengkapan data: {item.dataCompleteness} · Status:{' '}
                        {item.monitoringStatus.replace(/_/g, ' ')}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#C8D8E8]/55 pt-2.5">
                      <p className="text-[11px] text-[#617287]">
                        {item.riskNotes[0]}
                      </p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => toggleTicker(item.ticker)}
                          className={cn(
                            'inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold',
                            saved
                              ? 'border-[#4A7296]/35 bg-[#DCE9F5] text-[#223042]'
                              : 'border-[#C8D8E8] bg-white text-[#355674]'
                          )}
                        >
                          <Bookmark
                            className={cn('h-3.5 w-3.5', saved && 'fill-current')}
                            aria-hidden="true"
                          />
                          <span>{saved ? 'Tersimpan' : 'Pantau'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => navigate(`/stocks/${item.ticker}`)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#4A7296] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#355674]"
                        >
                          <span>Profil</span>
                          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </GlassPanel>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
