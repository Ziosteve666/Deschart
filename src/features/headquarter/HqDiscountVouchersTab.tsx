import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Ban,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  History,
  Plus,
} from 'lucide-react';
import { DemoBadge, GlassPanel } from '../../components/glass/GlassPrimitives';
import { useAuth } from '../../context/AuthContext';
import { useMembership } from '../../context/MembershipContext';
import { cn, formatDateTimeWib, formatIdr } from '../../lib/formatters';
import { services } from '../../services';
import type {
  DiscountType,
  Voucher,
  VoucherRedemption,
} from '../../types/domain';

type VoucherFilter = 'ALL' | 'ACTIVE' | 'EXPIRED' | 'DISABLED';

export function HqDiscountVouchersTab() {
  const { session } = useAuth();
  const { vipPlans } = useMembership();

  const [vouchers, setVouchers] = useState<Voucher[]>([]);
  const [redemptions, setRedemptions] = useState<VoucherRedemption[]>([]);
  const [filter, setFilter] = useState<VoucherFilter>('ALL');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [inspectVoucherId, setInspectVoucherId] = useState<string | null>(null);
  const [confirmDisableVoucher, setConfirmDisableVoucher] =
    useState<Voucher | null>(null);
  const [editingVoucher, setEditingVoucher] = useState<Voucher | null>(null);
  const [editDesc, setEditDesc] = useState('');
  const [editExpiresDate, setEditExpiresDate] = useState('');
  const [editUsageLimit, setEditUsageLimit] = useState('');
  const [editActive, setEditActive] = useState(true);

  // Create form state
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [discountType, setDiscountType] = useState<DiscountType>('FIXED_IDR');
  const [discountValue, setDiscountValue] = useState('50000');
  const [eligiblePlanIds, setEligiblePlanIds] = useState<string[]>([
    'vip-1m',
    'vip-3m',
    'vip-6m',
    'vip-12m',
  ]);
  const [startsDate, setStartsDate] = useState(() =>
    new Date().toISOString().slice(0, 16)
  );
  const [expiresDate, setExpiresDate] = useState(() =>
    new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 16)
  );
  const [usageLimit, setUsageLimit] = useState('50');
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
      setVouchers(allVouchers.filter((v) => v.voucherType === 'DISCOUNT'));
      setRedemptions(allRedemptions.filter((r) => r.voucherType === 'DISCOUNT'));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal memuat daftar voucher diskon.'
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

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCode(text);
      window.setTimeout(() => setCopiedCode(null), 1800);
    } catch {
      // Ignore clipboard permission denials
    }
  };

  const togglePlanSelection = (planId: string) => {
    setEligiblePlanIds((prev) =>
      prev.includes(planId)
        ? prev.filter((id) => id !== planId)
        : [...prev, planId]
    );
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session?.user.id || busy) return;
    setError(null);
    setSuccess(null);

    const parsedValue = Number(discountValue.replace(/[.,\s]/g, ''));
    const parsedUsage = usageLimit.trim() ? Number(usageLimit) : null;
    const parsedPerUser = Number(perUserLimit);

    setBusy(true);
    try {
      const created = await services.adminHeadquarter.createDiscountVoucher({
        actorUserId: session.user.id,
        code,
        description,
        discountType,
        discountValue: parsedValue,
        eligiblePlanIds,
        startsAt: new Date(startsDate).toISOString(),
        expiresAt: new Date(expiresDate).toISOString(),
        usageLimit: parsedUsage,
        perUserLimit: parsedPerUser,
      });
      setCode('');
      setDescription('');
      setSuccess(`Voucher diskon ${created.code} berhasil dibuat.`);
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal membuat voucher diskon.'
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
      setConfirmDisableVoucher(null);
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

  const startEditingVoucher = (v: Voucher) => {
    setError(null);
    setSuccess(null);
    setEditingVoucher(v);
    setEditDesc(v.description);
    setEditExpiresDate(new Date(v.expiresAt).toISOString().slice(0, 16));
    setEditUsageLimit(v.usageLimit !== null ? String(v.usageLimit) : '');
    setEditActive(v.active);
  };

  const handleSaveEditVoucher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session?.user.id || !editingVoucher || busy) return;
    setError(null);
    setSuccess(null);
    setBusy(true);
    try {
      const parsedLimit = editUsageLimit.trim()
        ? Number(editUsageLimit)
        : null;
      await services.adminHeadquarter.updateVoucher({
        actorUserId: session.user.id,
        voucherId: editingVoucher.id,
        description: editDesc,
        active: editActive,
        expiresAt: new Date(editExpiresDate).toISOString(),
        usageLimit: parsedLimit,
      });
      setSuccess(`Voucher ${editingVoucher.code} berhasil diperbarui.`);
      setEditingVoucher(null);
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal memperbarui voucher.'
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
      {/* Create Discount Voucher */}
      <GlassPanel strong className="p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#223042]">
              Buat Voucher Diskon Pembelian
            </h2>
            <p className="mt-0.5 text-xs text-[#617287]">
              Potongan harga tetap (IDR) atau persentase (1–100%) untuk paket VIP terpilih. Maksimal 1 voucher per checkout.
            </p>
          </div>
          <DemoBadge label="DISCOUNT VOUCHER" />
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
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="Contoh: PROMO100K"
              className="glass-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-xs uppercase text-[#223042]"
              required
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold text-[#355674]">
              Nama / Deskripsi Voucher
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Contoh: Potongan akhir tahun untuk paket 6 & 12 bulan"
              className="glass-input mt-1 w-full rounded-xl px-3 py-2 text-xs text-[#223042]"
              required
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#355674]">
              Tipe Diskon
            </label>
            <select
              value={discountType}
              onChange={(e) => setDiscountType(e.target.value as DiscountType)}
              className="glass-input mt-1 w-full rounded-xl px-3 py-2 text-xs font-medium text-[#223042]"
            >
              <option value="FIXED_IDR">Nominal Tetap (IDR)</option>
              <option value="PERCENTAGE">Persentase (%)</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#355674]">
              Nilai Diskon ({discountType === 'FIXED_IDR' ? 'IDR bulat' : '1–100%'})
            </label>
            <input
              type="number"
              min={1}
              max={discountType === 'PERCENTAGE' ? 100 : undefined}
              step={1}
              value={discountValue}
              onChange={(e) => setDiscountValue(e.target.value)}
              className="glass-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-xs text-[#223042]"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-[#355674]">
                Maks Total Pakai
              </label>
              <input
                type="number"
                min={1}
                step={1}
                value={usageLimit}
                onChange={(e) => setUsageLimit(e.target.value)}
                placeholder="Kosong = bebas"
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

          <div className="sm:col-span-2 lg:col-span-3 space-y-1.5">
            <span className="block text-[11px] font-semibold text-[#355674]">
              Paket VIP yang Memenuhi Syarat
            </span>
            <div className="flex flex-wrap gap-2">
              {vipPlans.map((p) => {
                const checked = eligiblePlanIds.includes(p.id);
                return (
                  <label
                    key={p.id}
                    className={cn(
                      'inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-medium',
                      checked
                        ? 'border-[#4A7296] bg-[#DCE9F5]/80 text-[#223042]'
                        : 'border-[#C8D8E8] bg-white/70 text-[#617287]'
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => togglePlanSelection(p.id)}
                      className="h-3.5 w-3.5 accent-[#4A7296]"
                    />
                    <span>{p.name}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <button
              type="submit"
              disabled={busy}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#4A7296] px-4 py-2 text-xs font-semibold text-white hover:bg-[#355674] disabled:opacity-50"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{busy ? 'Menyimpan...' : 'Buat Voucher Diskon'}</span>
            </button>
          </div>
        </form>
      </GlassPanel>

      {/* Voucher List */}
      <GlassPanel strong className="p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-[#223042]">
            Daftar Voucher Diskon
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
                <th className="py-2 pr-3 font-semibold">Diskon</th>
                <th className="py-2 pr-3 font-semibold">Paket Berlaku</th>
                <th className="py-2 pr-3 font-semibold">Pemakaian</th>
                <th className="py-2 pr-3 font-semibold">Berakhir (WIB)</th>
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
                    <td className="py-2.5 pr-3 font-mono font-semibold text-[#223042] tabular-nums whitespace-nowrap">
                      {v.discountType === 'PERCENTAGE'
                        ? `${v.discountValue}%`
                        : formatIdr(v.discountValue)}
                    </td>
                    <td className="py-2.5 pr-3 text-[11px] text-[#4E6178]">
                      {v.eligiblePlanIds.join(', ')}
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
                        onClick={() => startEditingVoucher(v)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#C8D8E8] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#355674]"
                      >
                        <Edit3 className="h-3 w-3" aria-hidden="true" />
                        <span>Edit</span>
                      </button>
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
                        <span>Riwayat</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDisableVoucher(v)}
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

        {editingVoucher && (
          <form
            onSubmit={handleSaveEditVoucher}
            className="rounded-xl border border-[#4A7296]/35 bg-[#EDF4FA]/85 p-4 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="font-bold text-[#223042]">
                Edit Voucher <span className="font-mono">{editingVoucher.code}</span>
              </p>
              <span className="text-[11px] text-[#617287]">
                Terpakai: {editingVoucher.usageCount} kali (tipe &amp; nilai diskon terkunci)
              </span>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-semibold text-[#355674]">
                  Deskripsi
                </label>
                <input
                  type="text"
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  className="glass-input mt-1 w-full rounded-lg px-3 py-1.5 text-xs text-[#223042]"
                  required
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#355674]">
                  Kedaluwarsa
                </label>
                <input
                  type="datetime-local"
                  value={editExpiresDate}
                  onChange={(e) => setEditExpiresDate(e.target.value)}
                  className="glass-input mt-1 w-full rounded-lg px-3 py-1.5 font-mono text-xs text-[#223042]"
                  required
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#355674]">
                  Maks Total Pakai
                </label>
                <input
                  type="number"
                  min={Math.max(1, editingVoucher.usageCount)}
                  step={1}
                  value={editUsageLimit}
                  onChange={(e) => setEditUsageLimit(e.target.value)}
                  placeholder="Kosong = bebas"
                  className="glass-input mt-1 w-full rounded-lg px-3 py-1.5 font-mono text-xs text-[#223042]"
                />
              </div>
              <div className="flex items-end pb-1">
                <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-[#223042]">
                  <input
                    type="checkbox"
                    checked={editActive}
                    onChange={(e) => setEditActive(e.target.checked)}
                    className="h-4 w-4 accent-[#4A7296]"
                  />
                  <span>Voucher Aktif</span>
                </label>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-[#4A7296] px-3.5 py-1.5 font-semibold text-white hover:bg-[#355674]"
              >
                Simpan Perubahan
              </button>
              <button
                type="button"
                onClick={() => setEditingVoucher(null)}
                className="rounded-lg border border-[#C8D8E8] bg-white px-3.5 py-1.5 font-semibold text-[#355674]"
              >
                Batal
              </button>
            </div>
          </form>
        )}

        {confirmDisableVoucher && (
          <div
            role="alertdialog"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#C85D68]/40 bg-[#C85D68]/10 p-3.5 text-xs"
          >
            <span className="font-semibold text-[#6F262E]">
              Konfirmasi {confirmDisableVoucher.active ? 'penonaktifan' : 'pengaktifan kembali'}{' '}
              voucher <span className="font-mono">{confirmDisableVoucher.code}</span>?
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void handleToggleVoucher(confirmDisableVoucher)}
                className="rounded-lg bg-[#C85D68] px-3 py-1.5 font-semibold text-white"
              >
                Ya, Lanjutkan
              </button>
              <button
                type="button"
                onClick={() => setConfirmDisableVoucher(null)}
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
              Riwayat Pemakaian Voucher ({inspectedRedemptions.length})
            </p>
            {inspectedRedemptions.length === 0 ? (
              <p className="text-[#617287]">Belum ada transaksi yang memakai voucher ini.</p>
            ) : (
              <div className="divide-y divide-[#C8D8E8]/55">
                {inspectedRedemptions.map((r) => (
                  <div key={r.id} className="flex flex-wrap justify-between gap-2 py-1.5">
                    <span>
                      <span className="font-mono font-semibold">{r.userEmail}</span> · Order{' '}
                      <span className="font-mono">{r.orderId ?? '—'}</span>
                    </span>
                    <span className="font-mono text-[#13856E] tabular-nums">
                      -{formatIdr(r.discountAmountIdr)} · {formatDateTimeWib(r.redeemedAt)}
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
