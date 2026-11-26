import { useMemo, useState } from 'react';
import { Bookmark, Check, CheckCheck } from 'lucide-react';
import { DemoBadge, GlassPanel } from '../../components/glass/GlassPrimitives';
import { useWatchlist } from '../../context/WatchlistContext';
import { cn, formatDateTimeWib } from '../../lib/formatters';
import type {
  CorporateActionEvent,
  CorporateNotificationItem,
  NotificationCategory,
} from '../../types/domain';

export function NotificationsTab({
  notifications,
  allEvents,
  onMarkRead,
  onMarkAllRead,
  onOpenRelatedEvent,
}: {
  notifications: CorporateNotificationItem[];
  allEvents: CorporateActionEvent[];
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onOpenRelatedEvent: (ev: CorporateActionEvent) => void;
}) {
  const { isInWatchlist, toggleTicker } = useWatchlist();

  const [readFilter, setReadFilter] = useState<'ALL' | 'UNREAD'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<
    'ALL' | NotificationCategory
  >('ALL');

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications]
  );

  const filtered = useMemo(() => {
    return notifications.filter((n) => {
      if (readFilter === 'UNREAD' && n.isRead) return false;
      if (categoryFilter !== 'ALL' && n.category !== categoryFilter)
        return false;
      return true;
    });
  }, [notifications, readFilter, categoryFilter]);

  return (
    <div className="space-y-4">
      <GlassPanel className="p-4 sm:p-5 space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-[#223042]">
                Pusat Notifikasi Corporate Action
              </h2>
              <DemoBadge label="SIMULASI LOKAL" />
            </div>
            <p className="mt-1 text-xs text-[#617287]">
              Status baca/belum dibaca disimpan di browser lokal. Bukan notifikasi push backend real-time.
            </p>
          </div>

          <button
            type="button"
            disabled={unreadCount === 0}
            onClick={onMarkAllRead}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#C8D8E8] bg-white/80 px-3.5 py-2 text-xs font-semibold text-[#355674] hover:bg-white disabled:opacity-50 whitespace-nowrap self-start sm:self-auto"
          >
            <CheckCheck className="h-4 w-4" aria-hidden="true" />
            <span>Tandai Semua Dibaca ({unreadCount})</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setReadFilter('ALL')}
              className={cn(
                'rounded-lg px-3 py-1.5 text-xs font-semibold',
                readFilter === 'ALL'
                  ? 'bg-[#4A7296] text-white'
                  : 'bg-white/70 text-[#355674]'
              )}
            >
              Semua ({notifications.length})
            </button>
            <button
              type="button"
              onClick={() => setReadFilter('UNREAD')}
              className={cn(
                'rounded-lg px-3 py-1.5 text-xs font-semibold',
                readFilter === 'UNREAD'
                  ? 'bg-[#4A7296] text-white'
                  : 'bg-white/70 text-[#355674]'
              )}
            >
              Belum Dibaca ({unreadCount})
            </button>
          </div>

          <select
            aria-label="Filter kategori notifikasi"
            value={categoryFilter}
            onChange={(e) =>
              setCategoryFilter(
                e.target.value as 'ALL' | NotificationCategory
              )
            }
            className="glass-input rounded-xl px-3 py-2 text-xs font-semibold text-[#223042]"
          >
            <option value="ALL">Semua Kategori</option>
            <option value="OFFICIAL_DIVIDEND_ANNOUNCED">Dividen Resmi Diumumkan</option>
            <option value="UPCOMING_CUM_DATE">Cum Date Mendekat</option>
            <option value="REVISED_SCHEDULE">Revisi Jadwal</option>
            <option value="NEW_CORPORATE_EVENT">Corporate Action Baru</option>
            <option value="DIVIDEND_WATCH_UPDATE">Update Dividend Watch</option>
            <option value="CANCELLED_EVENT">Event Dibatalkan / Ditunda</option>
          </select>
        </div>
      </GlassPanel>

      {filtered.length === 0 ? (
        <GlassPanel crisp className="p-8 text-center text-sm text-[#617287]">
          Tidak ada notifikasi yang sesuai dengan filter saat ini.
        </GlassPanel>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => {
            const relatedEv = allEvents.find((e) => e.id === item.relatedEventId);
            const saved = isInWatchlist(item.ticker);

            return (
              <GlassPanel
                key={item.id}
                crisp
                className={cn(
                  'p-4 sm:p-5 transition-colors',
                  !item.isRead && 'ring-1 ring-[#4A7296]/35 bg-white/90'
                )}
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-[#4A7296]">
                        {item.categoryLabel}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-[#617287] tabular-nums">
                        {formatDateTimeWib(item.createdAt)}
                      </span>
                      {!item.isRead && (
                        <span className="rounded bg-[#4A7296] px-1.5 py-0.5 text-[10px] font-bold text-white">
                          BARU
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm font-bold text-[#223042]">
                      {item.title}
                    </h3>
                    <p className="text-xs leading-relaxed text-[#617287]">
                      {item.message}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {!item.isRead && (
                      <button
                        type="button"
                        onClick={() => onMarkRead(item.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#C8D8E8] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#355674] hover:bg-[#DCE9F5]/60"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Tandai Dibaca</span>
                      </button>
                    )}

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
                      <span>{saved ? 'Di Watchlist' : 'Watchlist'}</span>
                    </button>

                    {relatedEv && (
                      <button
                        type="button"
                        onClick={() => {
                          if (!item.isRead) onMarkRead(item.id);
                          onOpenRelatedEvent(relatedEv);
                        }}
                        className="rounded-lg bg-[#4A7296] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#355674]"
                      >
                        Buka Event
                      </button>
                    )}
                  </div>
                </div>
              </GlassPanel>
            );
          })}
        </div>
      )}
    </div>
  );
}
