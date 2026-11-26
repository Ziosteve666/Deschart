import { useEffect, useState } from 'react';
import {
  DemoBadge,
  GlassPanel,
  RiskDisclaimerBox,
} from '../../components/glass/GlassPrimitives';
import { useAuth } from '../../context/AuthContext';
import { formatDateTimeWib } from '../../lib/formatters';
import { services } from '../../services';
import type { AdminAuditLogEntry } from '../../types/domain';

export function HqAuditLogTab() {
  const { session } = useAuth();
  const [logs, setLogs] = useState<AdminAuditLogEntry[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!session?.user.id) return;
    let cancelled = false;
    void services.adminHeadquarter
      .listAuditLogs(session.user.id)
      .then((list) => {
        if (!cancelled) setLogs(list);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : 'Gagal memuat log audit.'
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [session?.user.id]);

  return (
    <div className="space-y-4">
      <RiskDisclaimerBox title="Catatan Audit Simulasi Lokal" variant="warning">
        Log audit ini disimulasikan di browser untuk demonstrasi alur administrasi dan tidak bersifat permanen seperti tabel audit append-only di server produksi. Kata sandi dan kredensial pembayaran tidak pernah dicatat.
      </RiskDisclaimerBox>

      <GlassPanel strong className="p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-[#223042]">
            Audit Log Administrasi (Read-Only)
          </h2>
          <DemoBadge label="AUDIT SIMULASI" />
        </div>

        {error && <p className="text-xs font-medium text-[#9B3B45]">{error}</p>}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#C8D8E8]/70 text-[#617287]">
                <th className="py-2.5 pr-3 font-semibold">Waktu (WIB)</th>
                <th className="py-2.5 pr-3 font-semibold">Aksi</th>
                <th className="py-2.5 pr-3 font-semibold">Administrator</th>
                <th className="py-2.5 pr-3 font-semibold">Target</th>
                <th className="py-2.5 pr-3 font-semibold">Ringkasan Perubahan</th>
                <th className="py-2.5 pr-3 font-semibold">Alasan</th>
                <th className="py-2.5 font-semibold">Hasil</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#C8D8E8]/50">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-[#617287]">
                    Belum ada entri audit log.
                  </td>
                </tr>
              ) : (
                logs.map((entry) => (
                  <tr key={entry.id} className="hover:bg-white/45 align-top">
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-[#617287] tabular-nums whitespace-nowrap">
                      {formatDateTimeWib(entry.createdAt)}
                    </td>
                    <td className="py-2.5 pr-3 font-mono font-bold text-[#223042] whitespace-nowrap">
                      {entry.actionType}
                    </td>
                    <td className="py-2.5 pr-3">
                      <span className="block font-medium text-[#223042]">
                        {entry.adminEmail}
                      </span>
                      <span className="font-mono text-[10px] text-[#617287]">
                        {entry.adminUserId}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3">
                      <span className="block font-semibold text-[#223042]">
                        {entry.targetLabel}
                      </span>
                      <span className="font-mono text-[10px] text-[#617287]">
                        {entry.targetType} · {entry.targetId}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 text-[#4E6178] max-w-xs">
                      {entry.beforeSummary && (
                        <span className="block text-[11px] text-[#617287]">
                          Sebelum: {entry.beforeSummary}
                        </span>
                      )}
                      {entry.afterSummary && (
                        <span className="block text-[11px] font-medium text-[#223042]">
                          Sesudah: {entry.afterSummary}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 text-[#4E6178] max-w-xs">
                      {entry.reason ?? '—'}
                    </td>
                    <td className="py-2.5 whitespace-nowrap">
                      <span className="inline-flex rounded-md border border-[#13856E]/35 bg-[#13856E]/10 px-2 py-0.5 text-[11px] font-semibold text-[#0F6956]">
                        {entry.result}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </GlassPanel>
    </div>
  );
}
