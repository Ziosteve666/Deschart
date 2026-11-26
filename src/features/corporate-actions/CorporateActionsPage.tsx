import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { cn } from '../../lib/formatters';
import { services } from '../../services';
import type {
  CorporateActionEvent,
  CorporateNotificationItem,
  DividendWatchItem,
  OfficialDividendItem,
} from '../../types/domain';
import { CalendarTab } from './CalendarTab';
import { DividendTab } from './DividendTab';
import { EventDetailDrawer } from './EventDetailDrawer';
import { NotificationsTab } from './NotificationsTab';
import { OverviewTab } from './OverviewTab';

type CorporateTab = 'overview' | 'dividend' | 'calendar' | 'notifications';

export function CorporateActionsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');

  const activeTab: CorporateTab =
    tabParam === 'dividend' ||
    tabParam === 'calendar' ||
    tabParam === 'notifications'
      ? tabParam
      : 'overview';

  const [events, setEvents] = useState<CorporateActionEvent[]>([]);
  const [officialDividends, setOfficialDividends] = useState<
    OfficialDividendItem[]
  >([]);
  const [dividendWatch, setDividendWatch] = useState<DividendWatchItem[]>([]);
  const [notifications, setNotifications] = useState<
    CorporateNotificationItem[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [selectedEvent, setSelectedEvent] =
    useState<CorporateActionEvent | null>(null);

  useEffect(() => {
    let cancelled = false;
    const loadAll = async () => {
      setLoading(true);
      const [evList, offDiv, divWatch, notifList] = await Promise.all([
        services.corporateActions.listEvents(),
        services.corporateActions.listOfficialDividends(),
        services.dividendWatch.listDividendWatch(),
        services.notifications.listNotifications(),
      ]);
      if (!cancelled) {
        setEvents(evList);
        setOfficialDividends(offDiv);
        setDividendWatch(divWatch);
        setNotifications(notifList);
        setLoading(false);
      }
    };
    void loadAll();
    return () => {
      cancelled = true;
    };
  }, []);

  const selectTab = (tab: CorporateTab) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', tab);
    setSearchParams(next, { replace: true });
  };

  const handleMarkRead = async (id: string) => {
    const next = await services.notifications.markAsRead(id);
    setNotifications(next);
  };

  const handleMarkAllRead = async () => {
    const next = await services.notifications.markAllAsRead();
    setNotifications(next);
  };

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#223042]">
            Corporate Action
          </h1>
          <p className="mt-1 text-sm text-[#617287]">
            Pantau jadwal dividen resmi, Dividend Watch musiman, RUPS, dan aksi korporasi emiten BEI (simulasi demo).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 rounded-2xl glass-panel p-1.5">
          {(
            [
              { id: 'overview', label: 'Overview' },
              { id: 'dividend', label: 'Dividend' },
              { id: 'calendar', label: 'Calendar' },
              {
                id: 'notifications',
                label:
                  unreadCount > 0
                    ? `Notifications (${unreadCount})`
                    : 'Notifications',
              },
            ] as Array<{ id: CorporateTab; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => selectTab(t.id)}
              className={cn(
                'rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0',
                activeTab === t.id
                  ? 'bg-[#4A7296] text-white shadow-xs'
                  : 'text-[#355674] hover:bg-white/65'
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="rounded-2xl glass-panel p-8 text-center text-sm text-[#617287]">
          Memuat data Corporate Action demo...
        </div>
      ) : (
        <>
          {activeTab === 'overview' && (
            <OverviewTab events={events} onSelectEvent={setSelectedEvent} />
          )}
          {activeTab === 'dividend' && (
            <DividendTab
              officialDividends={officialDividends}
              dividendWatch={dividendWatch}
              allEvents={events}
              onSelectEvent={setSelectedEvent}
            />
          )}
          {activeTab === 'calendar' && (
            <CalendarTab events={events} onSelectEvent={setSelectedEvent} />
          )}
          {activeTab === 'notifications' && (
            <NotificationsTab
              notifications={notifications}
              allEvents={events}
              onMarkRead={handleMarkRead}
              onMarkAllRead={handleMarkAllRead}
              onOpenRelatedEvent={setSelectedEvent}
            />
          )}
        </>
      )}

      <EventDetailDrawer
        event={selectedEvent}
        onClose={() => setSelectedEvent(null)}
      />
    </div>
  );
}
