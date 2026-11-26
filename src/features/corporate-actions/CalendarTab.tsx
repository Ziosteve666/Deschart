import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarDays, ChevronLeft, ChevronRight, List } from 'lucide-react';
import { DemoBadge, GlassPanel } from '../../components/glass/GlassPrimitives';
import { cn, formatDateId } from '../../lib/formatters';
import type {
  CorporateActionEvent,
  CorporateActionType,
} from '../../types/domain';
import { statusClass, statusLabelId } from './EventDetailDrawer';

const DAY_HEADERS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

function parseYearMonth(ym: string): { year: number; month: number } {
  const parts = ym.split('-').map(Number);
  if (parts.length === 2 && !Number.isNaN(parts[0]) && !Number.isNaN(parts[1])) {
    return { year: parts[0], month: parts[1] };
  }
  return { year: 2026, month: 11 };
}

function formatYearMonth(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`;
}

function monthTitleId(year: number, month: number): string {
  const dt = new Date(year, month - 1, 1);
  return dt.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
}

export function CalendarTab({
  events,
  onSelectEvent,
}: {
  events: CorporateActionEvent[];
  onSelectEvent: (ev: CorporateActionEvent) => void;
}) {
  const [searchParams, setSearchParams] = useSearchParams();

  const currentMonthStr = searchParams.get('month') || '2026-11';
  const selectedDate = searchParams.get('date') || '2026-11-28';
  const viewMode = (searchParams.get('cview') === 'agenda' ? 'agenda' : 'grid') as
    | 'grid'
    | 'agenda';
  const typeFilter = (searchParams.get('ctype') || 'ALL') as
    | 'ALL'
    | CorporateActionType;
  const scopeFilter = (searchParams.get('cscope') || 'ALL') as
    | 'ALL'
    | 'OFFICIAL'
    | 'ESTIMATED';

  const updateParam = (patch: Record<string, string>) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(patch).forEach(([k, v]) => {
      next.set(k, v);
    });
    setSearchParams(next, { replace: true });
  };

  const { year, month } = parseYearMonth(currentMonthStr);

  const shiftMonth = (delta: number) => {
    const d = new Date(year, month - 1 + delta, 1);
    updateParam({ month: formatYearMonth(d.getFullYear(), d.getMonth() + 1) });
  };

  const goToday = () => {
    updateParam({ month: '2026-11', date: '2026-11-26' });
  };

  const filteredEvents = useMemo(() => {
    return events.filter((ev) => {
      if (typeFilter !== 'ALL' && ev.eventType !== typeFilter) return false;
      if (
        scopeFilter === 'OFFICIAL' &&
        ev.announcementStatus !== 'OFFICIAL' &&
        ev.announcementStatus !== 'REVISED'
      ) {
        return false;
      }
      if (
        scopeFilter === 'ESTIMATED' &&
        ev.announcementStatus !== 'ANTICIPATED' &&
        ev.announcementStatus !== 'UNVERIFIED'
      ) {
        return false;
      }
      return true;
    });
  }, [events, typeFilter, scopeFilter]);

  const eventsByDate = useMemo(() => {
    const map: Record<string, CorporateActionEvent[]> = {};
    filteredEvents.forEach((ev) => {
      if (!map[ev.primaryDate]) map[ev.primaryDate] = [];
      map[ev.primaryDate].push(ev);
    });
    return map;
  }, [filteredEvents]);

  const monthCells = useMemo(() => {
    const firstDayOfMonth = new Date(year, month - 1, 1);
    const daysInMonth = new Date(year, month, 0).getDate();
    // Convert JS Sunday=0..Saturday=6 to Monday=0..Sunday=6
    const startOffset = (firstDayOfMonth.getDay() + 6) % 7;

    const cells: Array<{ dateStr: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < startOffset; i += 1) {
      cells.push({ dateStr: null, dayNum: null });
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      const dateStr = `${currentMonthStr}-${String(d).padStart(2, '0')}`;
      cells.push({ dateStr, dayNum: d });
    }
    return cells;
  }, [year, month, currentMonthStr]);

  const selectedDateEvents = eventsByDate[selectedDate] ?? [];

  const monthAgendaEvents = useMemo(() => {
    return filteredEvents
      .filter((ev) => ev.primaryDate.startsWith(currentMonthStr))
      .sort((a, b) => a.primaryDate.localeCompare(b.primaryDate));
  }, [filteredEvents, currentMonthStr]);

  return (
    <div className="space-y-4">
      <GlassPanel className="p-4 sm:p-5 space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-base font-bold text-[#223042]">
              Kalender Corporate Action
            </h2>
            <DemoBadge label="DATA DEMO" />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              aria-label="Bulan sebelumnya"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#C8D8E8] bg-white/80 text-[#355674] hover:bg-white"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>

            <span className="min-w-[140px] text-center text-sm font-bold text-[#223042]">
              {monthTitleId(year, month)}
            </span>

            <button
              type="button"
              onClick={() => shiftMonth(1)}
              aria-label="Bulan berikutnya"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#C8D8E8] bg-white/80 text-[#355674] hover:bg-white"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={goToday}
              className="rounded-xl border border-[#C8D8E8] bg-white/80 px-3 py-1.5 text-xs font-semibold text-[#355674] hover:bg-white whitespace-nowrap"
            >
              Hari Ini
            </button>

            <div className="flex items-center rounded-xl bg-white/65 p-1">
              <button
                type="button"
                onClick={() => updateParam({ cview: 'grid' })}
                className={cn(
                  'inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold',
                  viewMode === 'grid'
                    ? 'bg-[#4A7296] text-white'
                    : 'text-[#355674]'
                )}
              >
                <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Kalender</span>
              </button>
              <button
                type="button"
                onClick={() => updateParam({ cview: 'agenda' })}
                className={cn(
                  'inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold',
                  viewMode === 'agenda'
                    ? 'bg-[#4A7296] text-white'
                    : 'text-[#355674]'
                )}
              >
                <List className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Agenda</span>
              </button>
            </div>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter tipe event kalender"
            value={typeFilter}
            onChange={(e) => updateParam({ ctype: e.target.value })}
            className="glass-input rounded-xl px-3 py-2 text-xs font-semibold text-[#223042]"
          >
            <option value="ALL">Semua Jenis Event</option>
            <option value="CASH_DIVIDEND">Dividen Tunai</option>
            <option value="RUPS">RUPS / RUPSLB</option>
            <option value="SHARE_BUYBACK">Buyback</option>
            <option value="STOCK_SPLIT">Stock Split</option>
            <option value="RIGHTS_ISSUE">Rights Issue</option>
            <option value="WARRANT">Waran</option>
            <option value="STOCK_DIVIDEND">Dividen Saham</option>
          </select>

          {(
            [
              { id: 'ALL', label: 'Semua Status' },
              { id: 'OFFICIAL', label: 'Resmi' },
              { id: 'ESTIMATED', label: 'Estimasi / Pantauan' },
            ] as const
          ).map((sc) => (
            <button
              key={sc.id}
              type="button"
              onClick={() => updateParam({ cscope: sc.id })}
              className={cn(
                'rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap',
                scopeFilter === sc.id
                  ? 'bg-[#355674] text-white'
                  : 'bg-white/70 text-[#355674] hover:bg-white'
              )}
            >
              {sc.label}
            </button>
          ))}
        </div>
      </GlassPanel>

      {viewMode === 'grid' ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Desktop Calendar Grid */}
          <GlassPanel crisp className="p-4 lg:col-span-8">
            <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-bold text-[#617287] pb-2">
              {DAY_HEADERS.map((d) => (
                <div key={d}>{d}</div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1.5">
              {monthCells.map((cell, idx) => {
                if (!cell.dateStr || !cell.dayNum) {
                  return <div key={`empty-${idx}`} className="h-16 sm:h-24" />;
                }
                const dayEvents = eventsByDate[cell.dateStr] ?? [];
                const isSelected = selectedDate === cell.dateStr;
                const isToday = cell.dateStr === '2026-11-26';

                return (
                  <button
                    key={cell.dateStr}
                    type="button"
                    onClick={() => updateParam({ date: cell.dateStr! })}
                    className={cn(
                      'flex h-16 sm:h-24 flex-col items-start justify-between rounded-xl border p-1.5 sm:p-2 text-left transition-colors',
                      isSelected
                        ? 'border-[#4A7296] bg-[#DCE9F5]/85 shadow-xs'
                        : 'border-[#C8D8E8]/55 bg-white/65 hover:bg-white'
                    )}
                  >
                    <div className="flex w-full items-center justify-between">
                      <span
                        className={cn(
                          'font-mono text-xs font-bold tabular-nums',
                          isToday ? 'text-[#4A7296] underline' : 'text-[#223042]'
                        )}
                      >
                        {cell.dayNum}
                      </span>
                      {dayEvents.length > 0 && (
                        <span className="font-mono text-[10px] font-semibold text-[#4A7296]">
                          {dayEvents.length}
                        </span>
                      )}
                    </div>

                    <div className="w-full space-y-0.5 overflow-hidden">
                      {dayEvents.slice(0, 2).map((ev) => (
                        <div
                          key={ev.id}
                          className="truncate rounded bg-[#4A7296]/12 px-1 py-0.5 font-mono text-[10px] font-semibold text-[#223042]"
                        >
                          {ev.ticker}
                        </div>
                      ))}
                      {dayEvents.length > 2 && (
                        <div className="text-[10px] text-[#617287]">
                          +{dayEvents.length - 2} lagi
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </GlassPanel>

          {/* Selected Date Events Panel */}
          <GlassPanel crisp className="p-4 sm:p-5 lg:col-span-4 space-y-3">
            <div>
              <p className="text-xs font-medium text-[#617287]">
                Agenda Tanggal Terpilih
              </p>
              <h3 className="mt-0.5 text-base font-bold text-[#223042]">
                {formatDateId(selectedDate)}
              </h3>
            </div>

            {selectedDateEvents.length === 0 ? (
              <div className="rounded-xl border border-[#C8D8E8]/60 bg-[#EEF3F8]/60 p-4 text-xs text-[#617287]">
                Tidak ada event corporate action pada tanggal ini sesuai filter aktif.
              </div>
            ) : (
              <div className="space-y-2.5">
                {selectedDateEvents.map((ev) => (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => onSelectEvent(ev)}
                    className="w-full rounded-xl border border-[#C8D8E8]/75 bg-white/85 p-3.5 text-left transition-colors hover:bg-[#DCE9F5]/60"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-sm font-bold text-[#223042]">
                        {ev.ticker} · {ev.eventTypeLabel}
                      </span>
                      <span
                        className={cn(
                          'rounded-md border px-2 py-0.5 text-[10px] font-semibold',
                          statusClass(ev.announcementStatus)
                        )}
                      >
                        {statusLabelId(ev.announcementStatus)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-medium text-[#355674]">
                      {ev.title}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </GlassPanel>
        </div>
      ) : (
        /* Accessible Agenda List Mode */
        <GlassPanel crisp className="p-4 sm:p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#223042]">
            Daftar Agenda · {monthTitleId(year, month)}
          </h3>
          {monthAgendaEvents.length === 0 ? (
            <p className="py-6 text-center text-sm text-[#617287]">
              Tidak ada agenda pada bulan ini sesuai filter aktif.
            </p>
          ) : (
            <div className="divide-y divide-[#C8D8E8]/55">
              {monthAgendaEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold tabular-nums text-[#4A7296]">
                        {formatDateId(ev.primaryDate)}
                      </span>
                      <span className="font-mono text-sm font-bold text-[#223042]">
                        {ev.ticker}
                      </span>
                      <span
                        className={cn(
                          'rounded-md border px-2 py-0.5 text-[11px] font-semibold',
                          statusClass(ev.announcementStatus)
                        )}
                      >
                        {statusLabelId(ev.announcementStatus)}
                      </span>
                    </div>
                    <p className="mt-1 text-sm font-medium text-[#223042]">
                      {ev.title}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectEvent(ev)}
                    className="self-start sm:self-auto rounded-lg bg-[#DCE9F5] px-3 py-1.5 text-xs font-semibold text-[#223042] hover:bg-[#C8D8E8]"
                  >
                    Buka Detail
                  </button>
                </div>
              ))}
            </div>
          )}
        </GlassPanel>
      )}
    </div>
  );
}
