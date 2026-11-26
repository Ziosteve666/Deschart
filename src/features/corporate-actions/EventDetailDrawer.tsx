import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, Bookmark, X } from 'lucide-react';
import {
  DemoBadge,
  RiskDisclaimerBox,
} from '../../components/glass/GlassPrimitives';
import { useWatchlist } from '../../context/WatchlistContext';
import { cn, formatDateId, formatDateTimeWib } from '../../lib/formatters';
import type {
  CorporateActionAnnouncementStatus,
  CorporateActionAssessmentLabel,
  CorporateActionEvent,
} from '../../types/domain';

export function statusLabelId(status: CorporateActionAnnouncementStatus): string {
  switch (status) {
    case 'OFFICIAL':
      return 'Resmi (Demo)';
    case 'ANTICIPATED':
      return 'Antisipasi Musiman';
    case 'REVISED':
      return 'Revisi Jadwal';
    case 'CANCELLED':
      return 'Dibatalkan / Ditunda';
    case 'UNVERIFIED':
      return 'Belum Terverifikasi';
  }
}

export function statusClass(status: CorporateActionAnnouncementStatus): string {
  switch (status) {
    case 'OFFICIAL':
      return 'border-[#13856E]/30 bg-[#13856E]/10 text-[#0F6956]';
    case 'REVISED':
      return 'border-[#D5A04A]/45 bg-[#D5A04A]/14 text-[#8A6118]';
    case 'CANCELLED':
      return 'border-[#C85D68]/35 bg-[#C85D68]/10 text-[#9B3B45]';
    case 'ANTICIPATED':
      return 'border-[#4A7296]/30 bg-[#DCE9F5]/80 text-[#355674]';
    case 'UNVERIFIED':
      return 'border-[#C8D8E8] bg-white text-[#617287]';
  }
}

export function assessmentLabelId(
  label?: CorporateActionAssessmentLabel
): string {
  switch (label) {
    case 'WORTH_MONITORING':
      return 'Worth Monitoring';
    case 'FAVORABLE_CONDITIONS':
      return 'Favorable Conditions';
    case 'CAUTION':
      return 'Caution';
    case 'HIGH_RISK':
      return 'High Risk';
    case 'INSUFFICIENT_DATA':
      return 'Insufficient Data';
    default:
      return 'Belum Dinilai';
  }
}

export function EventDetailDrawer({
  event,
  onClose,
}: {
  event: CorporateActionEvent | null;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const { isInWatchlist, toggleTicker } = useWatchlist();

  useEffect(() => {
    if (!event) return;
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [event, onClose]);

  if (!event) return null;

  const saved = isInWatchlist(event.ticker);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#223042]/25 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={`Detail Corporate Action ${event.ticker}`}
      onClick={onClose}
    >
      <div
        className="h-full w-full max-w-lg overflow-y-auto glass-popover p-5 sm:p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#C8D8E8]/70 pb-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-lg font-bold text-[#223042]">
                {event.ticker}
              </span>
              <span
                className={cn(
                  'rounded-md border px-2 py-0.5 text-xs font-semibold',
                  statusClass(event.announcementStatus)
                )}
              >
                {statusLabelId(event.announcementStatus)}
              </span>
              <DemoBadge label="DATA DEMO" />
            </div>
            <p className="mt-1 text-xs text-[#617287]">
              {event.companyName} · {event.eventTypeLabel}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup detail event"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#C8D8E8] bg-white/80 text-[#355674] hover:bg-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 space-y-5">
          <div>
            <h2 className="text-base font-bold text-[#223042]">{event.title}</h2>
            <p className="mt-1 font-mono text-xs text-[#617287] tabular-nums">
              Diperbarui: {formatDateTimeWib(event.updatedAt)}
            </p>
          </div>

          {/* Important Dates */}
          <div className="rounded-xl arctic-crisp-surface p-4">
            <h3 className="text-xs font-bold text-[#355674]">Tanggal Penting</h3>
            <dl className="mt-2.5 divide-y divide-[#C8D8E8]/50 text-xs">
              {event.importantDates.map((d) => (
                <div
                  key={d.label}
                  className="flex items-center justify-between gap-3 py-2"
                >
                  <dt className="text-[#617287]">{d.label}</dt>
                  <dd className="font-mono font-semibold tabular-nums text-[#223042]">
                    {formatDateId(d.date)}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          {/* Numeric Highlights */}
          <div className="rounded-xl arctic-crisp-surface p-4">
            <h3 className="text-xs font-bold text-[#355674]">Rincian Data</h3>
            <dl className="mt-2.5 divide-y divide-[#C8D8E8]/50 text-xs">
              {event.numericHighlights.map((num) => (
                <div
                  key={num.label}
                  className="flex items-center justify-between gap-3 py-2"
                >
                  <dt className="text-[#617287]">{num.label}</dt>
                  <dd className="font-mono font-semibold tabular-nums text-[#223042]">
                    {num.value}
                  </dd>
                </div>
              ))}
              <div className="flex items-center justify-between gap-3 py-2">
                <dt className="text-[#617287]">Sumber Referensi</dt>
                <dd className="text-right font-medium text-[#355674]">
                  {event.sourceReference}
                </dd>
              </div>
              {event.assessmentLabel && (
                <div className="flex items-center justify-between gap-3 py-2">
                  <dt className="text-[#617287]">Penilaian Berbasis Aturan (Demo)</dt>
                  <dd className="font-semibold text-[#223042]">
                    {assessmentLabelId(event.assessmentLabel)}
                  </dd>
                </div>
              )}
            </dl>
            {event.assessmentSummary && (
              <p className="mt-2 border-t border-[#C8D8E8]/50 pt-2 text-xs text-[#617287]">
                {event.assessmentSummary}
              </p>
            )}
          </div>

          {/* Risks */}
          <RiskDisclaimerBox title="Risiko & Catatan Penting" variant="warning">
            <ul className="list-disc pl-4 text-xs space-y-1">
              {event.riskNotes.map((r) => (
                <li key={r}>{r}</li>
              ))}
              <li>
                Aksi korporasi tidak otomatis menyebabkan kenaikan harga saham.
              </li>
            </ul>
          </RiskDisclaimerBox>

          {/* Actions */}
          <div className="flex flex-wrap items-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => toggleTicker(event.ticker)}
              className={cn(
                'inline-flex flex-1 min-h-[42px] items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap',
                saved
                  ? 'border border-[#4A7296]/35 bg-[#DCE9F5] text-[#223042]'
                  : 'border border-[#C8D8E8] bg-white text-[#355674] hover:bg-[#DCE9F5]/50'
              )}
            >
              <Bookmark
                className={cn('h-4 w-4', saved && 'fill-current')}
                aria-hidden="true"
              />
              <span>{saved ? 'Di Watchlist' : 'Tambah Watchlist'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                navigate(`/stocks/${event.ticker}`);
              }}
              className="inline-flex flex-1 min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#4A7296] px-4 py-2 text-xs font-semibold text-white hover:bg-[#355674] whitespace-nowrap"
            >
              <span>Buka Profil Saham</span>
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
