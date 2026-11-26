import { useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { DemoBadge, GlassPanel } from '../../components/glass/GlassPrimitives';
import { useAuth } from '../../context/AuthContext';
import { cn, formatDateTimeWib, formatIdr } from '../../lib/formatters';
import { services } from '../../services';
import type { CheckoutOrderStatus, MembershipOrder } from '../../types/domain';

export function HqPaymentsTab() {
  const { session } = useAuth();
  const [orders, setOrders] = useState<MembershipOrder[]>([]);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | CheckoutOrderStatus>('ALL');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!session?.user.id) return;
    let cancelled = false;
    void services.adminHeadquarter
      .listAllOrders(session.user.id)
      .then((list) => {
        if (!cancelled) setOrders(list);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : 'Gagal memuat catatan pembayaran.'
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [session?.user.id]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== 'ALL' && o.status !== statusFilter) return false;
      if (!q) return true;
      return (
        o.id.toLowerCase().includes(q) ||
        o.userEmail.toLowerCase().includes(q) ||
        o.userName.toLowerCase().includes(q) ||
        (o.appliedVoucherCode ?? '').toLowerCase().includes(q)
      );
    });
  }, [orders, query, statusFilter]);

  return (
    <GlassPanel strong className="p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-[#223042]">
            Catatan Pembayaran (Read-Only)
          </h2>
          <p className="mt-0.5 text-xs text-[#617287]">
            Integritas transaksi dijaga: status pesanan tidak dapat diubah manual menjadi lunas dari tabel ini. Pemberian VIP manual harus melalui tab Users &amp; Memberships yang diaudit.
          </p>
        </div>
        <DemoBadge label="READ-ONLY RECORDS" />
      </div>

      {error && (
        <p className="text-xs font-medium text-[#9B3B45]">{error}</p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#617287]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari Order ID, email pengguna, atau kode voucher..."
            className="glass-input w-full rounded-xl py-2 pl-9 pr-3 text-xs text-[#223042]"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) =>
            setStatusFilter(e.target.value as 'ALL' | CheckoutOrderStatus)
          }
          aria-label="Filter status pembayaran"
          className="glass-input rounded-xl px-3 py-2 text-xs font-medium text-[#223042]"
        >
          <option value="ALL">Semua Status</option>
          <option value="PAID">PAID</option>
          <option value="PENDING_VERIFICATION">PENDING_VERIFICATION</option>
          <option value="AWAITING_PAYMENT">AWAITING_PAYMENT</option>
          <option value="FAILED">FAILED</option>
          <option value="EXPIRED">EXPIRED</option>
          <option value="CANCELLED">CANCELLED</option>
        </select>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#C8D8E8]/70 text-[#617287]">
              <th className="py-2.5 pr-3 font-semibold">Order ID</th>
              <th className="py-2.5 pr-3 font-semibold">Pengguna</th>
              <th className="py-2.5 pr-3 font-semibold">Paket</th>
              <th className="py-2.5 pr-3 font-semibold">Harga Dasar</th>
              <th className="py-2.5 pr-3 font-semibold">Voucher / Diskon</th>
              <th className="py-2.5 pr-3 font-semibold">Total Akhir</th>
              <th className="py-2.5 pr-3 font-semibold">Status</th>
              <th className="py-2.5 pr-3 font-semibold">Provider Ref</th>
              <th className="py-2.5 pr-3 font-semibold">Dibuat / Verifikasi</th>
              <th className="py-2.5 font-semibold">Aktivasi VIP</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#C8D8E8]/50">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={10} className="py-6 text-center text-[#617287]">
                  Tidak ada catatan pembayaran yang sesuai filter.
                </td>
              </tr>
            ) : (
              filtered.map((ord) => (
                <tr key={ord.id} className="hover:bg-white/45">
                  <td className="py-2.5 pr-3 font-mono font-semibold text-[#223042] whitespace-nowrap">
                    {ord.id}
                  </td>
                  <td className="py-2.5 pr-3">
                    <span className="block font-semibold text-[#223042]">
                      {ord.userName}
                    </span>
                    <span className="font-mono text-[11px] text-[#617287]">
                      {ord.userEmail}
                    </span>
                  </td>
                  <td className="py-2.5 pr-3 text-[#223042] whitespace-nowrap">
                    {ord.planNameSnapshot}
                  </td>
                  <td className="py-2.5 pr-3 font-mono tabular-nums text-[#4E6178] whitespace-nowrap">
                    {formatIdr(ord.priceSnapshotIdr)}
                  </td>
                  <td className="py-2.5 pr-3 tabular-nums whitespace-nowrap">
                    {ord.appliedVoucherCode ? (
                      <span className="font-mono text-[#13856E]">
                        {ord.appliedVoucherCode} (-{formatIdr(ord.discountSnapshotIdr)})
                      </span>
                    ) : (
                      <span className="text-[#617287]">—</span>
                    )}
                  </td>
                  <td className="py-2.5 pr-3 font-mono font-bold text-[#223042] tabular-nums whitespace-nowrap">
                    {formatIdr(ord.payableAmountIdr)}
                  </td>
                  <td className="py-2.5 pr-3 whitespace-nowrap">
                    <span
                      className={cn(
                        'inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold',
                        ord.status === 'PAID'
                          ? 'border-[#13856E]/35 bg-[#13856E]/10 text-[#0F6956]'
                          : ord.status === 'PENDING_VERIFICATION'
                            ? 'border-[#4A7296]/35 bg-[#DCE9F5] text-[#223042]'
                            : 'border-[#C8D8E8] bg-white text-[#617287]'
                      )}
                    >
                      {ord.status}
                    </span>
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-[11px] text-[#4E6178]">
                    <span className="block">{ord.providerReference}</span>
                    <span className="text-[#617287]">{ord.paymentProvider}</span>
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-[11px] text-[#617287] tabular-nums whitespace-nowrap">
                    <span className="block">{formatDateTimeWib(ord.createdAt)}</span>
                    {ord.paidAt && (
                      <span className="text-[#13856E]">
                        Lunas: {formatDateTimeWib(ord.paidAt)}
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 whitespace-nowrap">
                    {ord.entitlementActivated ? (
                      <span className="font-semibold text-[#13856E]">Aktif</span>
                    ) : (
                      <span className="text-[#617287]">Belum</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </GlassPanel>
  );
}
