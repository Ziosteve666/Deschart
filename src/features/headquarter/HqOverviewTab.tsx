import { useEffect, useState } from 'react';
import { DemoBadge, GlassPanel } from '../../components/glass/GlassPrimitives';
import { useAuth } from '../../context/AuthContext';
import { formatDateTimeWib } from '../../lib/formatters';
import { services } from '../../services';
import type { HqOverviewMetrics } from '../../types/domain';

export function HqOverviewTab() {
  const { session } = useAuth();
  const [metrics, setMetrics] = useState<HqOverviewMetrics | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!session?.user.id) return;
    let cancelled = false;
    void services.adminHeadquarter
      .getOverview(session.user.id)
      .then((res) => {
        if (!cancelled) setMetrics(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : 'Gagal memuat ringkasan Headquarter.'
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [session?.user.id]);

  if (error) {
    return (
      <GlassPanel className="p-6 text-sm text-[#9B3B45]">{error}</GlassPanel>
    );
  }

  if (!metrics) {
    return (
      <GlassPanel className="p-6 text-sm text-[#617287]">
        Memuat ringkasan administrasi...
      </GlassPanel>
    );
  }

  const statCards = [
    { label: 'Total Pengguna Terdaftar', value: metrics.totalUsers },
    { label: 'Trial Aktif', value: metrics.activeTrials },
    { label: 'Trial Berakhir', value: metrics.expiredTrials },
    { label: 'VIP Aktif', value: metrics.activeVipMembers },
    { label: 'VIP Berakhir', value: metrics.expiredVipMembers },
    { label: 'Pembelian VIP Lunas', value: metrics.paidVipPurchases },
    { label: 'Voucher Aktif', value: metrics.activeVouchers },
    { label: 'Akun Ditangguhkan', value: metrics.suspendedUsers },
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {statCards.map((card) => (
          <GlassPanel key={card.label} strong className="p-4">
            <p className="text-xs font-medium text-[#617287]">{card.label}</p>
            <p className="mt-1.5 text-2xl font-bold text-[#223042] tabular-nums">
              {card.value}
            </p>
          </GlassPanel>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <GlassPanel className="p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[#223042]">
              Aktivitas Keanggotaan Terbaru
            </h2>
            <DemoBadge label="EVENT DEMO" />
          </div>
          {metrics.recentEvents.length === 0 ? (
            <p className="text-xs text-[#617287]">Belum ada aktivitas tercatat.</p>
          ) : (
            <div className="divide-y divide-[#C8D8E8]/55 text-xs">
              {metrics.recentEvents.map((evt) => (
                <div key={evt.id} className="py-2.5 space-y-0.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-[#223042]">
                      {evt.eventType}
                    </span>
                    <span className="font-mono text-[11px] text-[#617287] tabular-nums">
                      {formatDateTimeWib(evt.createdAt)}
                    </span>
                  </div>
                  <p className="text-[#4E6178]">
                    User: <span className="font-mono">{evt.userId}</span> · Sumber:{' '}
                    {evt.source}
                  </p>
                  {evt.reason && (
                    <p className="text-[#617287]">{evt.reason}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </GlassPanel>

        <GlassPanel className="p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[#223042]">
              Aksi Administrasi Terbaru
            </h2>
            <DemoBadge label="AUDIT SIMULASI" />
          </div>
          {metrics.recentActions.length === 0 ? (
            <p className="text-xs text-[#617287]">Belum ada aksi admin tercatat.</p>
          ) : (
            <div className="divide-y divide-[#C8D8E8]/55 text-xs">
              {metrics.recentActions.map((log) => (
                <div key={log.id} className="py-2.5 space-y-0.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-[#223042]">
                      {log.actionType}
                    </span>
                    <span className="font-mono text-[11px] text-[#617287] tabular-nums">
                      {formatDateTimeWib(log.createdAt)}
                    </span>
                  </div>
                  <p className="text-[#4E6178]">
                    Target: <span className="font-semibold">{log.targetLabel}</span> · Oleh:{' '}
                    {log.adminEmail}
                  </p>
                  {log.afterSummary && (
                    <p className="text-[#617287]">{log.afterSummary}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </GlassPanel>
      </div>
    </div>
  );
}
