import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Ban,
  Check,
  CheckCircle2,
  Copy,
  History,
  Plus,
  Shuffle,
} from 'lucide-react';
import { DemoBadge, GlassPanel } from '../../components/glass/GlassPrimitives';
import { useAuth } from '../../context/AuthContext';
import { cn, formatDateTimeWib } from '../../lib/formatters';
import { services } from '../../services';
import type {
  VipPlanDurationMonths,
  Voucher,
  VoucherRedemption,
} from '../../types/domain';

type VoucherFilter = 'ALL' | 'ACTIVE' | 'EXPIRED' | 'DISABLED';

export function HqFreeVouchersTab() {
  const { session } = useAuth();

  const [vouchers, setVouchers] = useState<Voucher[]>([]);
  const [redemptions, setRedemptions] = useState<VoucherRedemption[]>([]);
  const [filter, setFilter] = useState<VoucherFilter>('ALL');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [inspectVoucherId, setInspectVoucherId] = useState<string | null>(null);
  const [confirmToggleVoucher, setConfirmToggleVoucher] =
    useState<Voucher | null>(null);

  const [code, setCode] = useState(() =>
    services.adminHeadquarter.generateVoucherCode()
  );
  const [description, setDescription] = useState('');
  const [durationMonths, setDurationMonths] =
    useState<VipPlanDurationMonths>(1);
  const [eligibleUserEmail, setEligibleUserEmail] = useState('');
  const [startsDate, setStartsDate] = useState(() =>
    new Date().toISOString().slice(0, 16)
  );
  const [expiresDate, setExpiresDate] = useState(() =>
    new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 16)
  );
  const [usageLimit, setUsageLimit] = useState('1');
  const [perUserLimit, setPerUserLimit] = useState('1');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!session?.user.id) return;
    try {
      const [allVouchers, allRedemptions] = await Promise.all([
        services.adminHeadquarter.listVouchers(session.user.id),
        services.adminHeadquarter.listVoucherRedemptions(session.user.id),
      ]);
      setVouchers(allVouchers.filter((v) => v.voucherType === 'FREE_VIP'));
      setRedemptions(allRedemptions.filter((r) => r.voucherType === 'FREE_VIP'));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal memuat voucher VIP gratis.'
      );
    }
  }, [session?.user.id]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredVouchers = useMemo(() => {
    const nowMs = Date.now();
    return vouchers.filter((v) => {
      const expired = Date.parse(v.expiresAt) <= nowMs;
      if (filter === 'ACTIVE') return v.active && !expired;
      if (filter === 'EXPIRED') return expired;
      if (filter === 'DISABLED') return !v.active;
      return true;
    });
  }, [vouchers, filter]);

  const handleGenerateCode = () => {
    setCode(services.adminHeadquarter.generateVoucherCode());
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCode(text);
      window.setTimeout(() => setCopiedCode(null), 1800);
    } catch {
      // Ignore clipboard denials
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session?.user.id || busy) return;
    setError(null);
    setSuccess(null);

    const parsedUsage = usageLimit.trim() ? Number(usageLimit) : null;
    const parsedPerUser = Number(perUserLimit);

    setBusy(true);
    try {
      const created = await services.adminHeadquarter.createFreeVipVoucher({
        actorUserId: session.user.id,
        code,
        description,
        durationMonths,
        startsAt: new Date(startsDate).toISOString(),
        expiresAt: new Date(expiresDate).toISOString(),
        usageLimit: parsedUsage,
        perUserLimit: parsedPerUser,
        eligibleUserEmail: eligibleUserEmail.trim() || null,
      });
      setCode(services.adminHeadquarter.generateVoucherCode());
      setDescription('');
      setEligibleUserEmail('');
      setSuccess(
        `Voucher VIP Gratis ${created.code} (${created.durationMonths} bulan) berhasil dibuat.`
      );
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal membuat voucher VIP gratis.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleToggleVoucher = async (v: Voucher) => {
    if (!session?.user.id || busy) return;
    setBusy(true);
    setError(null);
    try {
      await services.adminHeadquarter.toggleVoucherActive({
        actorUserId: session.user.id,
        voucherId: v.id,
        active: !v.active,
      });
      setConfirmToggleVoucher(null);
      setSuccess(
        `Voucher ${v.code} berhasil ${v.active ? 'dinonaktifkan' : 'diaktifkan'}.`
      );
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal memperbarui status voucher.'
      );
    } finally {
      setBusy(false);
    }
  };

  const inspectedRedemptions = useMemo(() => {
    if (!inspectVoucherId) return [];
    return redemptions.filter((r) => r.voucherId === inspectVoucherId);
  }, [inspectVoucherId, redemptions]);

  return (
    <div className="space-y-5">
      <GlassPanel strong className="p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#223042]">
              Buat Voucher VIP Gratis (Entitlement Tanpa Pembayaran)
            </h2>
            <p className="mt-0.5 text-xs text-[#617287]">
              Mekanisme pemberian durasi VIP secara langsung untuk 1, 3, 6, atau 12 bulan kalender. Generator kode memakai keacakan CSPRNG browser (produksi memakai server RNG).
            </p>
          </div>
          <DemoBadge label="FREE VIP ENTITLEMENT" />
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-[#C85D68]/35 bg-[#C85D68]/10 px-3.5 py-2.5 text-xs text-[#6F262E]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-xl border border-[#13856E]/35 bg-[#13856E]/10 px-3.5 py-2.5 text-xs text-[#0F5E4E]"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{success}</span>
          </div>
        )}

        <form onSubmit={handleCreate} className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className="block text-[11px] font-semibold text-[#355674]">
              Kode Voucher
            </label>
            <div className="mt-1 flex gap-1.5">
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                className="glass-input flex-1 rounded-xl px-3 py-2 font-mono text-xs uppercase text-[#223042]"
                required
              />
              <button
                type="button"
                onClick={handleGenerateCode}
                aria-label="Buat kode acak baru"
                className="inline-flex items-center gap-1 rounded-xl border border-[#C8D8E8] bg-white px-2.5 py-2 text-xs font-semibold text-[#355674] hover:bg-[#DCE9F5]/60 whitespace-nowrap"
              >
                <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Acak</span>
              </button>
            </div>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold text-[#355674]">
              Deskripsi Voucher
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Contoh: Undangan akses VIP 3 bulan untuk mitra riset"
              className="glass-input mt-1 w-full rounded-xl px-3 py-2 text-xs text-[#223042]"
              required
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#355674]">
              Durasi VIP Diberikan
            </label>
            <select
              value={durationMonths}
              onChange={(e) =>
                setDurationMonths(Number(e.target.value) as VipPlanDurationMonths)
              }
              className="glass-input mt-1 w-full rounded-xl px-3 py-2 text-xs font-semibold text-[#223042]"
            >
              <option value={1}>1 Bulan Kalender</option>
              <option value={3}>3 Bulan Kalender</option>
              <option value={6}>6 Bulan Kalender</option>
              <option value={12}>12 Bulan (1 Tahun)</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#355674]">
              Batasi untuk Email Tertentu (Opsional)
            </label>
            <input
              type="email"
              value={eligibleUserEmail}
              onChange={(e) => setEligibleUserEmail(e.target.value)}
              placeholder="Kosong = semua akun berhak"
              className="glass-input mt-1 w-full rounded-xl px-3 py-2 text-xs text-[#223042]"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-[#355674]">
                Maks Total Penukaran
              </label>
              <input
                type="number"
                min={1}
                step={1}
                value={usageLimit}
                onChange={(e) => setUsageLimit(e.target.value)}
                className="glass-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-xs text-[#223042]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#355674]">
                Maks / Akun
              </label>
              <input
                type="number"
                min={1}
                step={1}
                value={perUserLimit}
                onChange={(e) => setPerUserLimit(e.target.value)}
                className="glass-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-xs text-[#223042]"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#355674]">
              Mulai Berlaku
            </label>
            <input
              type="datetime-local"
              value={startsDate}
              onChange={(e) => setStartsDate(e.target.value)}
              className="glass-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-xs text-[#223042]"
              required
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#355674]">
              Kedaluwarsa
            </label>
            <input
              type="datetime-local"
              value={expiresDate}
              onChange={(e) => setExpiresDate(e.target.value)}
              className="glass-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-xs text-[#223042]"
              required
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <button
              type="submit"
              disabled={busy}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#4A7296] px-4 py-2 text-xs font-semibold text-white hover:bg-[#355674] disabled:opacity-50"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{busy ? 'Menyimpan...' : 'Buat Voucher VIP Gratis'}</span>
            </button>
          </div>
        </form>
      </GlassPanel>

      {/* Free VIP Vouchers Table */}
      <GlassPanel strong className="p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-[#223042]">
            Daftar Voucher VIP Gratis
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'ALL', label: 'Semua' },
                { id: 'ACTIVE', label: 'Aktif' },
                { id: 'EXPIRED', label: 'Kedaluwarsa' },
                { id: 'DISABLED', label: 'Nonaktif' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={cn(
                  'rounded-lg px-2.5 py-1.5 text-xs font-semibold',
                  filter === f.id
                    ? 'bg-[#355674] text-white'
                    : 'border border-[#C8D8E8] bg-white/80 text-[#355674]'
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#C8D8E8]/70 text-[#617287]">
                <th className="py-2 pr-3 font-semibold">Kode</th>
                <th className="py-2 pr-3 font-semibold">Durasi</th>
                <th className="py-2 pr-3 font-semibold">Khusus Email</th>
                <th className="py-2 pr-3 font-semibold">Pemakaian</th>
                <th className="py-2 pr-3 font-semibold">Kedaluwarsa (WIB)</th>
                <th className="py-2 pr-3 font-semibold">Status</th>
                <th className="py-2 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#C8D8E8]/50">
              {filteredVouchers.map((v) => {
                const expired = Date.parse(v.expiresAt) <= Date.now();
                return (
                  <tr key={v.id} className="hover:bg-white/45">
                    <td className="py-2.5 pr-3">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-bold text-[#223042]">
                          {v.code}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopy(v.code)}
                          aria-label={`Salin kode ${v.code}`}
                          className="rounded p-1 text-[#4A7296] hover:bg-[#DCE9F5]"
                        >
                          {copiedCode === v.code ? (
                            <Check className="h-3.5 w-3.5 text-[#13856E]" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                      <p className="text-[11px] text-[#617287]">{v.description}</p>
                    </td>
                    <td className="py-2.5 pr-3 font-semibold text-[#223042] whitespace-nowrap">
                      {v.durationMonths === 12
                        ? '12 Bulan (1 Tahun)'
                        : `${v.durationMonths} Bulan`}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-[#4E6178]">
                      {v.eligibleUserEmail ?? 'Terbuka (Umum)'}
                    </td>
                    <td className="py-2.5 pr-3 font-mono tabular-nums text-[#223042]">
                      {v.usageCount} / {v.usageLimit ?? '∞'}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-[#617287] tabular-nums whitespace-nowrap">
                      {formatDateTimeWib(v.expiresAt)}
                    </td>
                    <td className="py-2.5 pr-3 whitespace-nowrap">
                      <span
                        className={cn(
                          'inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold',
                          !v.active
                            ? 'border-[#C8D8E8] bg-white text-[#617287]'
                            : expired
                              ? 'border-[#C85D68]/35 bg-[#C85D68]/10 text-[#9B3B45]'
                              : 'border-[#13856E]/35 bg-[#13856E]/10 text-[#0F6956]'
                        )}
                      >
                        {!v.active
                          ? 'Nonaktif'
                          : expired
                            ? 'Kedaluwarsa'
                            : 'Aktif'}
                      </span>
                    </td>
                    <td className="py-2.5 text-right whitespace-nowrap space-x-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setInspectVoucherId(
                            inspectVoucherId === v.id ? null : v.id
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-[#C8D8E8] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#355674]"
                      >
                        <History className="h-3 w-3" aria-hidden="true" />
                        <span>Penerima</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmToggleVoucher(v)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#C85D68]/35 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#9B3B45]"
                      >
                        <Ban className="h-3 w-3" aria-hidden="true" />
                        <span>{v.active ? 'Nonaktifkan' : 'Aktifkan'}</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {confirmToggleVoucher && (
          <div
            role="alertdialog"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#C85D68]/40 bg-[#C85D68]/10 p-3.5 text-xs"
          >
            <span className="font-semibold text-[#6F262E]">
              Konfirmasi {confirmToggleVoucher.active ? 'penonaktifan' : 'pengaktifan kembali'}{' '}
              voucher VIP gratis <span className="font-mono">{confirmToggleVoucher.code}</span>?
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void handleToggleVoucher(confirmToggleVoucher)}
                className="rounded-lg bg-[#C85D68] px-3 py-1.5 font-semibold text-white"
              >
                Ya, Lanjutkan
              </button>
              <button
                type="button"
                onClick={() => setConfirmToggleVoucher(null)}
                className="rounded-lg border border-[#C8D8E8] bg-white px-3 py-1.5 font-semibold text-[#355674]"
              >
                Batal
              </button>
            </div>
          </div>
        )}

        {inspectVoucherId && (
          <div className="rounded-xl border border-[#C8D8E8] bg-white/80 p-4 space-y-2 text-xs">
            <p className="font-bold text-[#223042]">
              Penerima Penukaran Voucher ({inspectedRedemptions.length})
            </p>
            {inspectedRedemptions.length === 0 ? (
              <p className="text-[#617287]">Belum ada akun yang menukarkan kode ini.</p>
            ) : (
              <div className="divide-y divide-[#C8D8E8]/55">
                {inspectedRedemptions.map((r) => (
                  <div key={r.id} className="flex flex-wrap justify-between gap-2 py-1.5">
                    <span className="font-mono font-semibold text-[#223042]">
                      {r.userEmail}
                    </span>
                    <span className="font-mono text-[#13856E] tabular-nums">
                      +{r.durationMonthsGranted} bulan · {formatDateTimeWib(r.redeemedAt)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </GlassPanel>
    </div>
  );
}
