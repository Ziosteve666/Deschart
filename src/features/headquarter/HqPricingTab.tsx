import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Edit3, Eye, Save, X } from 'lucide-react';
import { DemoBadge, GlassPanel } from '../../components/glass/GlassPrimitives';
import { useAuth } from '../../context/AuthContext';
import { useMembership } from '../../context/MembershipContext';
import { formatDateTimeWib, formatIdr } from '../../lib/formatters';
import {
  formatPlanDurationLabel,
  validateIntegerIdr,
} from '../../lib/membership';
import { services } from '../../services';
import type { VipPlan } from '../../types/domain';

interface DraftPlanRow {
  planId: string;
  priceText: string;
  active: boolean;
}

export function HqPricingTab() {
  const { session } = useAuth();
  const { refreshPlans } = useMembership();

  const [plans, setPlans] = useState<VipPlan[]>([]);
  const [editing, setEditing] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, DraftPlanRow>>({});
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadPlans = useCallback(async () => {
    if (!session?.user.id) return;
    try {
      const list = await services.adminHeadquarter.listAllPlans(session.user.id);
      setPlans(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat daftar paket.');
    }
  }, [session?.user.id]);

  useEffect(() => {
    void loadPlans();
  }, [loadPlans]);

  const startEdit = () => {
    setError(null);
    setSuccess(null);
    const map: Record<string, DraftPlanRow> = {};
    for (const p of plans) {
      map[p.id] = {
        planId: p.id,
        priceText: p.priceIdr !== null ? String(p.priceIdr) : '',
        active: p.active,
      };
    }
    setDrafts(map);
    setEditing(true);
    setPreviewing(false);
  };

  const cancelEdit = () => {
    setEditing(false);
    setPreviewing(false);
    setError(null);
  };

  const validateAllDrafts = (): Array<{
    planId: string;
    priceIdr: number | null;
    active: boolean;
  }> | null => {
    setError(null);
    const updates: Array<{
      planId: string;
      priceIdr: number | null;
      active: boolean;
    }> = [];

    for (const plan of plans) {
      const row = drafts[plan.id];
      if (!row) continue;

      if (row.active || row.priceText.trim() !== '') {
        const check = validateIntegerIdr(row.priceText);
        if (!check.valid || check.value === null) {
          setError(`${plan.name}: ${check.error}`);
          return null;
        }
        updates.push({
          planId: plan.id,
          priceIdr: check.value,
          active: row.active,
        });
      } else {
        updates.push({
          planId: plan.id,
          priceIdr: null,
          active: false,
        });
      }
    }
    return updates;
  };

  const handlePreview = () => {
    const validated = validateAllDrafts();
    if (!validated) return;
    setPreviewing(true);
  };

  const handleSaveChanges = async () => {
    if (!session?.user.id || saving) return;
    const validated = validateAllDrafts();
    if (!validated) return;

    setSaving(true);
    setError(null);
    try {
      const updated = await services.adminHeadquarter.updatePlansPricing({
        actorUserId: session.user.id,
        updates: validated,
      });
      setPlans(updated);
      await refreshPlans();
      setEditing(false);
      setPreviewing(false);
      setSuccess(
        'Harga paket VIP diperbarui dan dicatat di Audit Log. Pesanan pembayaran yang sudah dibuat sebelumnya tetap mempertahankan snapshot harga aslinya.'
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal menyimpan pembaruan harga.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <GlassPanel strong className="p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#223042]">
            Manajemen Harga Paket VIP (4 Durasi)
          </h2>
          <p className="mt-0.5 text-xs text-[#617287]">
            Nilai mata uang menggunakan bilangan bulat IDR (tanpa desimal). Perubahan harga berlaku untuk pesanan baru dan langsung memperbarui halaman VIP Membership.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <DemoBadge label="PRICING CONFIG" />
          {!editing && (
            <button
              type="button"
              onClick={startEdit}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#4A7296] px-4 py-2 text-xs font-semibold text-white hover:bg-[#355674]"
            >
              <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Edit Harga</span>
            </button>
          )}
        </div>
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

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#C8D8E8]/70 text-[#617287]">
              <th className="py-2.5 pr-3 font-semibold">Nama Paket</th>
              <th className="py-2.5 pr-3 font-semibold">Durasi</th>
              <th className="py-2.5 pr-3 font-semibold">Harga (IDR)</th>
              <th className="py-2.5 pr-3 font-semibold">Status</th>
              <th className="py-2.5 pr-3 font-semibold">Revisi</th>
              <th className="py-2.5 font-semibold">Terakhir Diubah</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#C8D8E8]/50">
            {plans.map((plan) => {
              const draft = drafts[plan.id];
              return (
                <tr key={plan.id}>
                  <td className="py-3 pr-3 font-bold text-[#223042]">
                    {plan.name}
                  </td>
                  <td className="py-3 pr-3 text-[#4E6178]">
                    {formatPlanDurationLabel(plan.durationMonths)}
                  </td>
                  <td className="py-3 pr-3 tabular-nums">
                    {editing && !previewing && draft ? (
                      <div className="flex items-center gap-1.5">
                        <span className="text-[#617287]">Rp</span>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={draft.priceText}
                          aria-label={`Harga ${plan.name}`}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [plan.id]: {
                                ...prev[plan.id],
                                priceText: e.target.value,
                              },
                            }))
                          }
                          className="glass-input w-36 rounded-lg px-2.5 py-1.5 font-mono text-xs font-semibold text-[#223042]"
                        />
                      </div>
                    ) : (
                      <span className="font-mono font-semibold text-[#223042]">
                        {plan.priceIdr !== null
                          ? formatIdr(plan.priceIdr)
                          : 'Belum dikonfigurasi'}
                      </span>
                    )}
                  </td>
                  <td className="py-3 pr-3">
                    {editing && !previewing && draft ? (
                      <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-[#223042]">
                        <input
                          type="checkbox"
                          checked={draft.active}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [plan.id]: {
                                ...prev[plan.id],
                                active: e.target.checked,
                              },
                            }))
                          }
                          className="h-4 w-4 accent-[#4A7296]"
                        />
                        <span>{draft.active ? 'Aktif' : 'Nonaktif'}</span>
                      </label>
                    ) : (
                      <span
                        className={
                          plan.active
                            ? 'inline-flex rounded-md border border-[#13856E]/30 bg-[#13856E]/10 px-2 py-0.5 font-semibold text-[#0F6956]'
                            : 'inline-flex rounded-md border border-[#C85D68]/30 bg-[#C85D68]/10 px-2 py-0.5 font-semibold text-[#9B3B45]'
                        }
                      >
                        {plan.active ? 'Aktif' : 'Nonaktif'}
                      </span>
                    )}
                  </td>
                  <td className="py-3 pr-3 font-mono text-[#617287] tabular-nums">
                    rev.{plan.revision}
                  </td>
                  <td className="py-3 font-mono text-[#617287] tabular-nums">
                    {formatDateTimeWib(plan.updatedAt)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {editing && !previewing && (
        <div className="flex flex-wrap items-center gap-2 border-t border-[#C8D8E8]/60 pt-4">
          <button
            type="button"
            onClick={handlePreview}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#4A7296] px-4 py-2 text-xs font-semibold text-white hover:bg-[#355674]"
          >
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Pratinjau Perubahan</span>
          </button>
          <button
            type="button"
            onClick={cancelEdit}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#C8D8E8] bg-white px-4 py-2 text-xs font-semibold text-[#355674]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Batal</span>
          </button>
        </div>
      )}

      {editing && previewing && (
        <div
          role="alertdialog"
          aria-label="Pratinjau dan konfirmasi perubahan harga VIP"
          className="rounded-xl border border-[#4A7296]/35 bg-[#DCE9F5]/75 p-4 space-y-3 text-xs"
        >
          <p className="font-bold text-sm text-[#223042]">
            Pratinjau Harga Baru Sebelum Disimpan
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {plans.map((plan) => {
              const draft = drafts[plan.id];
              const parsed = draft ? validateIntegerIdr(draft.priceText) : null;
              return (
                <div
                  key={plan.id}
                  className="rounded-lg border border-[#C8D8E8] bg-white/90 p-3 space-y-1 tabular-nums"
                >
                  <p className="font-bold text-[#223042]">{plan.name}</p>
                  <p className="text-[#617287]">
                    Sebelumnya:{' '}
                    {plan.priceIdr !== null ? formatIdr(plan.priceIdr) : '—'}
                  </p>
                  <p className="font-semibold text-[#13856E]">
                    Baru:{' '}
                    {parsed?.valid && parsed.value !== null
                      ? formatIdr(parsed.value)
                      : 'Tidak dikonfigurasi'}{' '}
                    ({draft?.active ? 'Aktif' : 'Nonaktif'})
                  </p>
                </div>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveChanges()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#13856E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0F6956] disabled:opacity-60"
            >
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{saving ? 'Menyimpan...' : 'Konfirmasi & Simpan Perubahan'}</span>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => setPreviewing(false)}
              className="inline-flex min-h-[38px] items-center rounded-xl border border-[#C8D8E8] bg-white px-4 py-2 text-xs font-semibold text-[#355674]"
            >
              Kembali Edit
            </button>
          </div>
        </div>
      )}
    </GlassPanel>
  );
}
