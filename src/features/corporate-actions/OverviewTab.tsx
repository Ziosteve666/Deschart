import { useMemo, useState } from 'react';
import { RotateCcw, Search } from 'lucide-react';
import { DemoBadge, GlassPanel } from '../../components/glass/GlassPrimitives';
import { cn, formatDateId } from '../../lib/formatters';
import type {
  CorporateActionAnnouncementStatus,
  CorporateActionEvent,
  CorporateActionType,
} from '../../types/domain';
import {
  assessmentLabelId,
  statusClass,
  statusLabelId,
} from './EventDetailDrawer';

export function OverviewTab({
  events,
  onSelectEvent,
}: {
  events: CorporateActionEvent[];
  onSelectEvent: (ev: CorporateActionEvent) => void;
}) {
  const [tickerQuery, setTickerQuery] = useState('');
  const [eventType, setEventType] = useState<'ALL' | CorporateActionType>('ALL');
  const [statusFilter, setStatusFilter] = useState<
    'ALL' | CorporateActionAnnouncementStatus
  >('ALL');
  const [officialScope, setOfficialScope] = useState<
    'ALL' | 'OFFICIAL' | 'ANTICIPATED'
  >('ALL');
  const [monthRange, setMonthRange] = useState<'ALL' | '2026-11' | '2026-12'>(
    'ALL'
  );

  const filtered = useMemo(() => {
    const q = tickerQuery.trim().toLowerCase();
    return events.filter((ev) => {
      if (
        q &&
        !ev.ticker.toLowerCase().includes(q) &&
        !ev.companyName.toLowerCase().includes(q) &&
        !ev.title.toLowerCase().includes(q)
      ) {
        return false;
      }
      if (eventType !== 'ALL' && ev.eventType !== eventType) return false;
      if (statusFilter !== 'ALL' && ev.announcementStatus !== statusFilter)
        return false;
      if (
        officialScope === 'OFFICIAL' &&
        ev.announcementStatus !== 'OFFICIAL' &&
        ev.announcementStatus !== 'REVISED'
      ) {
        return false;
      }
      if (
        officialScope === 'ANTICIPATED' &&
        ev.announcementStatus !== 'ANTICIPATED' &&
        ev.announcementStatus !== 'UNVERIFIED'
      ) {
        return false;
      }
      if (monthRange !== 'ALL' && !ev.primaryDate.startsWith(monthRange)) {
        return false;
      }
      return true;
    });
  }, [events, tickerQuery, eventType, statusFilter, officialScope, monthRange]);

  const attentionCount = useMemo(
    () => events.filter((e) => e.attentionRequired).length,
    [events]
  );
  const opportunityCount = useMemo(
    () => events.filter((e) => e.opportunityCandidate).length,
    [events]
  );

  const hasFilter =
    tickerQuery.trim().length > 0 ||
    eventType !== 'ALL' ||
    statusFilter !== 'ALL' ||
    officialScope !== 'ALL' ||
    monthRange !== 'ALL';

  const resetFilters = () => {
    setTickerQuery('');
    setEventType('ALL');
    setStatusFilter('ALL');
    setOfficialScope('ALL');
    setMonthRange('ALL');
  };

  return (
    <div className="space-y-4">
      {/* Summary Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <GlassPanel className="p-4">
          <p className="text-xs font-medium text-[#617287]">Total Event Demo</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[#223042]">
            {events.length} agenda
          </p>
        </GlassPanel>
        <GlassPanel className="p-4">
          <p className="text-xs font-medium text-[#617287]">Perlu Perhatian (Revisi / Dekat)</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[#D5A04A]">
            {attentionCount} event
          </p>
        </GlassPanel>
        <GlassPanel className="p-4">
          <p className="text-xs font-medium text-[#617287]">Kandidat Pantauan Aturan (Demo)</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[#4A7296]">
            {opportunityCount} emiten
          </p>
        </GlassPanel>
      </div>

      {/* Filters */}
      <GlassPanel className="p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-[#223042]">
              Ringkasan Corporate Action
            </h2>
            <DemoBadge label="DATA DEMO" />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'ALL', label: 'Semua' },
                { id: 'OFFICIAL', label: 'Resmi / Revisi' },
                { id: 'ANTICIPATED', label: 'Antisipasi / Pantauan' },
              ] as const
            ).map((sc) => (
              <button
                key={sc.id}
                type="button"
                onClick={() => setOfficialScope(sc.id)}
                className={cn(
                  'rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap',
                  officialScope === sc.id
                    ? 'bg-[#4A7296] text-white'
                    : 'bg-white/70 text-[#355674] hover:bg-white'
                )}
              >
                {sc.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#617287]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={tickerQuery}
              onChange={(e) => setTickerQuery(e.target.value)}
              aria-label="Cari ticker atau judul corporate action"
              placeholder="Cari ticker atau agenda..."
              className="glass-input w-full rounded-xl py-2 pl-9 pr-3 text-xs text-[#223042]"
            />
          </div>

          <select
            aria-label="Filter jenis corporate action"
            value={eventType}
            onChange={(e) =>
              setEventType(e.target.value as 'ALL' | CorporateActionType)
            }
            className="glass-input rounded-xl px-3 py-2 text-xs font-semibold text-[#223042]"
          >
            <option value="ALL">Semua Jenis Event</option>
            <option value="CASH_DIVIDEND">Dividen Tunai</option>
            <option value="STOCK_DIVIDEND">Dividen Saham</option>
            <option value="STOCK_SPLIT">Stock Split</option>
            <option value="REVERSE_SPLIT">Reverse Split</option>
            <option value="RIGHTS_ISSUE">Rights Issue (HMETD)</option>
            <option value="SHARE_BUYBACK">Buyback Saham</option>
            <option value="WARRANT">Waran</option>
            <option value="TENDER_OFFER">Tender Offer</option>
            <option value="RUPS">RUPS / RUPSLB</option>
          </select>

          <select
            aria-label="Filter status pengumuman"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(
                e.target.value as 'ALL' | CorporateActionAnnouncementStatus
              )
            }
            className="glass-input rounded-xl px-3 py-2 text-xs font-semibold text-[#223042]"
          >
            <option value="ALL">Semua Status</option>
            <option value="OFFICIAL">Resmi</option>
            <option value="REVISED">Revisi Jadwal</option>
            <option value="ANTICIPATED">Antisipasi</option>
            <option value="UNVERIFIED">Belum Terverifikasi</option>
            <option value="CANCELLED">Dibatalkan / Ditunda</option>
          </select>

          <div className="flex items-center gap-2">
            <select
              aria-label="Filter rentang bulan"
              value={monthRange}
              onChange={(e) =>
                setMonthRange(e.target.value as 'ALL' | '2026-11' | '2026-12')
              }
              className="glass-input flex-1 rounded-xl px-3 py-2 text-xs font-semibold text-[#223042]"
            >
              <option value="ALL">Semua Periode</option>
              <option value="2026-11">November 2026</option>
              <option value="2026-12">Desember 2026</option>
            </select>

            {hasFilter && (
              <button
                type="button"
                onClick={resetFilters}
                aria-label="Reset filter corporate action"
                className="inline-flex h-9 items-center gap-1 rounded-xl border border-[#C8D8E8] bg-white px-2.5 text-xs font-semibold text-[#355674] hover:bg-[#DCE9F5]/60"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </GlassPanel>

      {/* Event List */}
      {filtered.length === 0 ? (
        <GlassPanel crisp className="p-8 text-center">
          <p className="text-base font-semibold text-[#223042]">
            Tidak ada corporate action yang sesuai
          </p>
          <p className="mt-1 text-xs text-[#617287]">
            Ubah filter jenis event, status, atau periode tanggal untuk melihat agenda lainnya.
          </p>
          {hasFilter && (
            <button
              type="button"
              onClick={resetFilters}
              className="mt-4 rounded-xl bg-[#4A7296] px-4 py-2 text-xs font-semibold text-white hover:bg-[#355674]"
            >
              Reset Filter
            </button>
          )}
        </GlassPanel>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {filtered.map((ev) => (
            <GlassPanel key={ev.id} crisp className="p-4 flex flex-col justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-base font-bold text-[#223042]">
                      {ev.ticker}
                    </span>
                    <span className="text-xs font-medium text-[#617287]">
                      {ev.eventTypeLabel}
                    </span>
                  </div>
                  <span
                    className={cn(
                      'rounded-md border px-2 py-0.5 text-[11px] font-semibold',
                      statusClass(ev.announcementStatus)
                    )}
                  >
                    {statusLabelId(ev.announcementStatus)}
                  </span>
                </div>

                <h3 className="mt-1.5 text-sm font-semibold text-[#223042]">
                  {ev.title}
                </h3>
                <p className="mt-0.5 text-xs text-[#617287]">
                  {ev.companyName}
                </p>

                <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#355674]">
                  <span className="font-mono tabular-nums">
                    Tanggal utama: {formatDateId(ev.primaryDate)}
                  </span>
                  {ev.numericHighlights[0] && (
                    <span className="font-mono tabular-nums">
                      · {ev.numericHighlights[0].label}: {ev.numericHighlights[0].value}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-[#C8D8E8]/55 pt-2.5 text-xs">
                <span className="text-[#617287]">
                  {ev.assessmentLabel
                    ? assessmentLabelId(ev.assessmentLabel)
                    : 'Pemantauan Demo'}
                </span>
                <button
                  type="button"
                  onClick={() => onSelectEvent(ev)}
                  className="rounded-lg bg-[#DCE9F5] px-3 py-1.5 text-xs font-semibold text-[#223042] hover:bg-[#C8D8E8]"
                >
                  Lihat Detail
                </button>
              </div>
            </GlassPanel>
          ))}
        </div>
      )}
    </div>
  );
}
