import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  Crown,
  Search,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { DemoBadge, GlassPanel } from '../../components/glass/GlassPrimitives';
import { VipBadge } from '../../components/glass/VipBadge';
import { useAuth } from '../../context/AuthContext';
import { useMembership } from '../../context/MembershipContext';
import { cn, formatDateTimeWib, formatIdr } from '../../lib/formatters';
import {
  calculateExtendedVipPeriod,
  formatMembershipSourceId,
} from '../../lib/membership';
import { services } from '../../services';
import type {
  ManagedUserRecord,
  MembershipState,
  VipPlanDurationMonths,
} from '../../types/domain';

type UserFilterKey =
  | 'ALL'
  | 'TRIAL_ACTIVE'
  | 'TRIAL_EXPIRED'
  | 'VIP_ACTIVE'
  | 'VIP_EXPIRED'
  | 'SUSPENDED';

const FILTERS: Array<{ id: UserFilterKey; label: string }> = [
  { id: 'ALL', label: 'All Users' },
  { id: 'TRIAL_ACTIVE', label: 'Trial Active' },
  { id: 'TRIAL_EXPIRED', label: 'Trial Expired' },
  { id: 'VIP_ACTIVE', label: 'VIP Active' },
  { id: 'VIP_EXPIRED', label: 'VIP Expired' },
  { id: 'SUSPENDED', label: 'Suspended' },
];

function statePill(state: MembershipState): { label: string; cls: string } {
  switch (state) {
    case 'VIP_ACTIVE':
      return {
        label: 'VIP Aktif',
        cls: 'border-[#C69C43]/50 bg-[#FAF1DA] text-[#6B4A10]',
      };
    case 'TRIAL_ACTIVE':
      return {
        label: 'Trial Aktif',
        cls: 'border-[#4A7296]/35 bg-[#DCE9F5] text-[#223042]',
      };
    case 'TRIAL_EXPIRED':
      return {
        label: 'Trial Berakhir',
        cls: 'border-[#C85D68]/30 bg-[#C85D68]/10 text-[#9B3B45]',
      };
    case 'VIP_EXPIRED':
      return {
        label: 'VIP Berakhir',
        cls: 'border-[#D5A04A]/40 bg-[#D5A04A]/15 text-[#6D4B12]',
      };
    case 'SUSPENDED':
      return {
        label: 'Ditangguhkan',
        cls: 'border-[#C85D68]/45 bg-[#C85D68]/15 text-[#6F262E]',
      };
    default:
      return {
        label: state,
        cls: 'border-[#C8D8E8] bg-white text-[#617287]',
      };
  }
}

export function HqUsersTab() {
  const { session } = useAuth();
  const { refreshMembership } = useMembership();

  const [users, setUsers] = useState<ManagedUserRecord[]>([]);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<UserFilterKey>('ALL');

  const [grantDuration, setGrantDuration] = useState<VipPlanDurationMonths>(1);
  const [grantReason, setGrantReason] = useState('');
  const [revokeReason, setRevokeReason] = useState('');
  const [suspendReason, setSuspendReason] = useState('');

  const [pendingConfirm, setPendingConfirm] = useState<
    | { type: 'GRANT_VIP' }
    | { type: 'REVOKE_VIP' }
    | { type: 'SUSPEND_TOGGLE'; nextStatus: 'ACTIVE' | 'SUSPENDED' }
    | null
  >(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    if (!session?.user.id) return;
    try {
      const list = await services.adminHeadquarter.listUsers(session.user.id);
      setUsers(list);
      setSelectedUserId((prev) => prev ?? list[0]?.profile.id ?? null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal memuat daftar pengguna.'
      );
    }
  }, [session?.user.id]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const filteredUsers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return users.filter((u) => {
      if (filter !== 'ALL' && u.derivedState !== filter) return false;
      if (!q) return true;
      return (
        u.profile.email.toLowerCase().includes(q) ||
        u.profile.name.toLowerCase().includes(q) ||
        u.profile.id.toLowerCase().includes(q)
      );
    });
  }, [users, query, filter]);

  const selectedRecord = useMemo(
    () => users.find((u) => u.profile.id === selectedUserId) ?? null,
    [users, selectedUserId]
  );

  const projectedGrant = useMemo(() => {
    if (!selectedRecord) return null;
    return calculateExtendedVipPeriod(selectedRecord.entitlement, grantDuration);
  }, [selectedRecord, grantDuration]);

  const handleOpenGrantConfirm = () => {
    setError(null);
    setFeedback(null);
    if (grantReason.trim().length < 3) {
      setError('Masukkan alasan/catatan pemberian VIP minimal 3 karakter.');
      return;
    }
    setPendingConfirm({ type: 'GRANT_VIP' });
  };

  const handleOpenRevokeConfirm = () => {
    setError(null);
    setFeedback(null);
    if (revokeReason.trim().length < 3) {
      setError('Masukkan alasan pencabutan VIP minimal 3 karakter.');
      return;
    }
    setPendingConfirm({ type: 'REVOKE_VIP' });
  };

  const handleOpenSuspendConfirm = (nextStatus: 'ACTIVE' | 'SUSPENDED') => {
    setError(null);
    setFeedback(null);
    if (suspendReason.trim().length < 3) {
      setError('Masukkan alasan perubahan status akun minimal 3 karakter.');
      return;
    }
    setPendingConfirm({ type: 'SUSPEND_TOGGLE', nextStatus });
  };

  const handleConfirmAction = async () => {
    if (!session?.user.id || !selectedRecord || !pendingConfirm || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (pendingConfirm.type === 'GRANT_VIP') {
        await services.adminHeadquarter.grantVip({
          actorUserId: session.user.id,
          targetUserId: selectedRecord.profile.id,
          durationMonths: grantDuration,
          reason: grantReason,
        });
        setGrantReason('');
        setFeedback(
          `VIP ${grantDuration} bulan berhasil diberikan kepada ${selectedRecord.profile.email} dan dicatat di Audit Log.`
        );
      } else if (pendingConfirm.type === 'REVOKE_VIP') {
        await services.adminHeadquarter.revokeVip({
          actorUserId: session.user.id,
          targetUserId: selectedRecord.profile.id,
          reason: revokeReason,
        });
        setRevokeReason('');
        setFeedback(
          `VIP ${selectedRecord.profile.email} telah dicabut dan dicatat di Audit Log.`
        );
      } else if (pendingConfirm.type === 'SUSPEND_TOGGLE') {
        await services.adminHeadquarter.setAccountStatus({
          actorUserId: session.user.id,
          targetUserId: selectedRecord.profile.id,
          status: pendingConfirm.nextStatus,
          reason: suspendReason,
        });
        setSuspendReason('');
        setFeedback(
          `Status akun ${selectedRecord.profile.email} diperbarui ke ${pendingConfirm.nextStatus}.`
        );
      }
      setPendingConfirm(null);
      await loadUsers();
      if (selectedRecord.profile.id === session.user.id) {
        await refreshMembership();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menjalankan aksi admin.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <GlassPanel strong className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#223042]">
              Users &amp; Memberships
            </h2>
            <p className="mt-0.5 text-xs text-[#617287]">
              Cari pengguna, tinjau riwayat trial/VIP, atau berikan/perpanjang/cabut VIP dengan konfirmasi eksplisit.
            </p>
          </div>
          <DemoBadge label={`${filteredUsers.length} PENGGUNA`} />
        </div>

        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#617287]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari berdasarkan email, nama tampilan, atau ID akun..."
              className="glass-input w-full rounded-xl py-2 pl-9 pr-3 text-xs text-[#223042]"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={cn(
                  'rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap',
                  filter === f.id
                    ? 'bg-[#355674] text-white'
                    : 'border border-[#C8D8E8] bg-white/80 text-[#355674] hover:bg-white'
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#C8D8E8]/70 text-[#617287]">
                <th className="py-2.5 pr-3 font-semibold">Pengguna</th>
                <th className="py-2.5 pr-3 font-semibold">ID Akun</th>
                <th className="py-2.5 pr-3 font-semibold">Status</th>
                <th className="py-2.5 pr-3 font-semibold">Berakhir Pada</th>
                <th className="py-2.5 pr-3 font-semibold">Sumber</th>
                <th className="py-2.5 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#C8D8E8]/50">
              {filteredUsers.map((rec) => {
                const pill = statePill(rec.derivedState);
                const isSelected = rec.profile.id === selectedUserId;
                const activeExpiry =
                  rec.derivedState === 'VIP_ACTIVE' || rec.derivedState === 'VIP_EXPIRED'
                    ? rec.entitlement.vipExpiresAt
                    : rec.entitlement.trialExpiresAt;
                return (
                  <tr
                    key={rec.profile.id}
                    className={cn(
                      'transition-colors',
                      isSelected ? 'bg-[#DCE9F5]/65' : 'hover:bg-white/45'
                    )}
                  >
                    <td className="py-2.5 pr-3">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-[#223042]">
                          {rec.profile.name}
                        </span>
                        {rec.profile.adminRole === 'DEVELOPER_ADMIN' && (
                          <span className="rounded bg-[#355674]/10 px-1.5 py-0.5 text-[10px] font-bold text-[#355674]">
                            DEV
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-[11px] text-[#617287]">
                        {rec.profile.email}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-[#617287]">
                      {rec.profile.id}
                    </td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={cn(
                          'inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold',
                          pill.cls
                        )}
                      >
                        {pill.label}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-[#4E6178] tabular-nums">
                      {activeExpiry ? formatDateTimeWib(activeExpiry) : '—'}
                    </td>
                    <td className="py-2.5 pr-3 text-[#4E6178]">
                      {formatMembershipSourceId(rec.entitlement.source)}
                    </td>
                    <td className="py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedUserId(rec.profile.id);
                          setPendingConfirm(null);
                          setError(null);
                          setFeedback(null);
                        }}
                        className="rounded-lg border border-[#4A7296]/35 bg-white px-3 py-1.5 text-xs font-semibold text-[#355674] hover:bg-[#DCE9F5]/60"
                      >
                        Detail / Kelola
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Mobile Cards */}
        <div className="space-y-2.5 md:hidden">
          {filteredUsers.map((rec) => {
            const pill = statePill(rec.derivedState);
            return (
              <div
                key={rec.profile.id}
                className={cn(
                  'rounded-xl border p-3.5 text-xs space-y-2',
                  rec.profile.id === selectedUserId
                    ? 'border-[#4A7296] bg-[#DCE9F5]/60'
                    : 'border-[#C8D8E8]/80 bg-white/75'
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold text-[#223042] truncate">
                      {rec.profile.name}
                    </p>
                    <p className="font-mono text-[11px] text-[#617287] truncate">
                      {rec.profile.email}
                    </p>
                  </div>
                  <span
                    className={cn(
                      'rounded-md border px-2 py-0.5 text-[11px] font-semibold shrink-0',
                      pill.cls
                    )}
                  >
                    {pill.label}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedUserId(rec.profile.id);
                    setPendingConfirm(null);
                  }}
                  className="w-full rounded-lg border border-[#4A7296]/35 bg-white py-2 font-semibold text-[#355674]"
                >
                  Detail / Kelola
                </button>
              </div>
            );
          })}
        </div>
      </GlassPanel>

      {/* Selected User Detail & Admin Actions */}
      {selectedRecord && (
        <GlassPanel strong className="p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#C8D8E8]/60 pb-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-lg font-bold text-[#223042]">
                  {selectedRecord.profile.name}
                </h3>
                {selectedRecord.derivedState === 'VIP_ACTIVE' && <VipBadge size="xs" />}
                {selectedRecord.profile.adminRole === 'DEVELOPER_ADMIN' && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-[#355674]/30 bg-[#355674]/10 px-2 py-0.5 text-[11px] font-semibold text-[#355674]">
                    <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                    DEVELOPER_ADMIN
                  </span>
                )}
              </div>
              <p className="mt-0.5 font-mono text-xs text-[#617287]">
                {selectedRecord.profile.email} · ID: {selectedRecord.profile.id}
              </p>
            </div>
            <span
              className={cn(
                'rounded-lg border px-2.5 py-1 text-xs font-semibold',
                statePill(selectedRecord.derivedState).cls
              )}
            >
              {statePill(selectedRecord.derivedState).label}
            </span>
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

          {feedback && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-xl border border-[#13856E]/35 bg-[#13856E]/10 px-3.5 py-2.5 text-xs text-[#0F5E4E]"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{feedback}</span>
            </div>
          )}

          {/* Details grid */}
          <dl className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-[#C8D8E8]/70 bg-white/70 p-3">
              <dt className="text-[#617287]">Tanggal Daftar</dt>
              <dd className="mt-1 font-mono font-semibold text-[#223042] tabular-nums">
                {formatDateTimeWib(selectedRecord.profile.createdAt)}
              </dd>
            </div>
            <div className="rounded-xl border border-[#C8D8E8]/70 bg-white/70 p-3">
              <dt className="text-[#617287]">Trial Berakhir</dt>
              <dd className="mt-1 font-mono font-semibold text-[#223042] tabular-nums">
                {selectedRecord.entitlement.trialExpiresAt
                  ? formatDateTimeWib(selectedRecord.entitlement.trialExpiresAt)
                  : '—'}
              </dd>
            </div>
            <div className="rounded-xl border border-[#C8D8E8]/70 bg-white/70 p-3">
              <dt className="text-[#617287]">VIP Berakhir</dt>
              <dd className="mt-1 font-mono font-semibold text-[#223042] tabular-nums">
                {selectedRecord.entitlement.vipExpiresAt
                  ? formatDateTimeWib(selectedRecord.entitlement.vipExpiresAt)
                  : 'Belum ada VIP'}
              </dd>
            </div>
            <div className="rounded-xl border border-[#C8D8E8]/70 bg-white/70 p-3">
              <dt className="text-[#617287]">Sumber Entitlement</dt>
              <dd className="mt-1 font-semibold text-[#223042]">
                {formatMembershipSourceId(selectedRecord.entitlement.source)}
              </dd>
            </div>
          </dl>

          {/* Grant / Extend VIP */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-[#C8D8E8]/80 bg-white/75 p-4 space-y-3">
              <div className="flex items-center gap-2">
                <Crown className="h-4 w-4 text-[#9B7018]" aria-hidden="true" />
                <h4 className="text-sm font-bold text-[#223042]">
                  {selectedRecord.derivedState === 'VIP_ACTIVE'
                    ? 'Perpanjang VIP Manual'
                    : 'Berikan VIP Manual'}
                </h4>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {([1, 3, 6, 12] as VipPlanDurationMonths[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setGrantDuration(m)}
                    className={cn(
                      'rounded-lg px-3 py-1.5 text-xs font-semibold',
                      grantDuration === m
                        ? 'bg-[#4A7296] text-white'
                        : 'border border-[#C8D8E8] bg-white text-[#355674]'
                    )}
                  >
                    {m === 12 ? '12 Bulan (1 Tahun)' : `${m} Bulan`}
                  </button>
                ))}
              </div>
              <div>
                <label
                  htmlFor="hq-grant-reason"
                  className="block text-[11px] font-semibold text-[#355674]"
                >
                  Alasan / Catatan Admin (Wajib)
                </label>
                <input
                  id="hq-grant-reason"
                  type="text"
                  value={grantReason}
                  onChange={(e) => setGrantReason(e.target.value)}
                  placeholder="Contoh: Kompensasi kendala teknis / akses kontributor"
                  className="glass-input mt-1 w-full rounded-lg px-3 py-2 text-xs text-[#223042]"
                />
              </div>
              <button
                type="button"
                onClick={handleOpenGrantConfirm}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#4A7296] px-4 py-2 text-xs font-semibold text-white hover:bg-[#355674]"
              >
                <Crown className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {selectedRecord.derivedState === 'VIP_ACTIVE'
                    ? 'Perpanjang VIP'
                    : 'Berikan VIP'}
                </span>
              </button>
            </div>

            {/* Revoke VIP & Suspend Account */}
            <div className="rounded-xl border border-[#C8D8E8]/80 bg-white/75 p-4 space-y-4">
              <div className="space-y-2">
                <h4 className="text-sm font-bold text-[#223042]">Cabut VIP</h4>
                <input
                  type="text"
                  value={revokeReason}
                  onChange={(e) => setRevokeReason(e.target.value)}
                  placeholder="Alasan pencabutan VIP (wajib)"
                  className="glass-input w-full rounded-lg px-3 py-2 text-xs text-[#223042]"
                />
                <button
                  type="button"
                  disabled={selectedRecord.derivedState !== 'VIP_ACTIVE'}
                  onClick={handleOpenRevokeConfirm}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[#C85D68]/40 bg-[#C85D68]/10 px-3.5 py-1.5 text-xs font-semibold text-[#9B3B45] hover:bg-[#C85D68]/20 disabled:opacity-45"
                >
                  <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Cabut VIP</span>
                </button>
              </div>

              <div className="border-t border-[#C8D8E8]/60 pt-3 space-y-2">
                <h4 className="text-sm font-bold text-[#223042]">
                  Status Operasional Akun
                </h4>
                <input
                  type="text"
                  value={suspendReason}
                  onChange={(e) => setSuspendReason(e.target.value)}
                  placeholder="Alasan penangguhan / reaktivasi (wajib)"
                  className="glass-input w-full rounded-lg px-3 py-2 text-xs text-[#223042]"
                />
                {selectedRecord.profile.accountStatus === 'ACTIVE' ? (
                  <button
                    type="button"
                    onClick={() => handleOpenSuspendConfirm('SUSPENDED')}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[#C85D68]/40 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#9B3B45] hover:bg-[#C85D68]/10"
                  >
                    <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Tangguhkan Akun</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleOpenSuspendConfirm('ACTIVE')}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#13856E] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#0F6956]"
                  >
                    <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Aktifkan Kembali Akun</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Explicit Confirmation Dialog */}
          {pendingConfirm && (
            <div
              role="alertdialog"
              aria-label="Konfirmasi tindakan administrasi keanggotaan"
              className="rounded-xl border-2 border-[#4A7296] bg-[#EDF4FA] p-4 space-y-3 text-xs"
            >
              <p className="text-sm font-bold text-[#223042]">
                Konfirmasi Tindakan Administrasi
              </p>
              <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div>
                  <dt className="text-[#617287]">Email Pengguna</dt>
                  <dd className="font-mono font-bold text-[#223042]">
                    {selectedRecord.profile.email}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#617287]">Administrator Pelaksana</dt>
                  <dd className="font-mono font-bold text-[#223042]">
                    {session?.user.email}
                  </dd>
                </div>
                {pendingConfirm.type === 'GRANT_VIP' && projectedGrant && (
                  <>
                    <div>
                      <dt className="text-[#617287]">Durasi Dipilih</dt>
                      <dd className="font-bold text-[#223042]">
                        {grantDuration} bulan kalender
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#617287]">Masa Berlaku Saat Ini</dt>
                      <dd className="font-mono tabular-nums text-[#4E6178]">
                        {projectedGrant.previousExpiration
                          ? formatDateTimeWib(projectedGrant.previousExpiration)
                          : 'Belum ada'}
                      </dd>
                    </div>
                    <div className="sm:col-span-2">
                      <dt className="text-[#617287]">
                        Masa Berlaku Baru (Terhitung Otomatis)
                      </dt>
                      <dd className="font-mono font-bold text-[#13856E] tabular-nums">
                        {formatDateTimeWib(projectedGrant.vipExpiresAt)}
                      </dd>
                    </div>
                  </>
                )}
                {pendingConfirm.type === 'REVOKE_VIP' && (
                  <div className="sm:col-span-2">
                    <dt className="text-[#617287]">Tindakan</dt>
                    <dd className="font-bold text-[#9B3B45]">
                      Mencabut akses VIP seketika · Alasan: {revokeReason}
                    </dd>
                  </div>
                )}
                {pendingConfirm.type === 'SUSPEND_TOGGLE' && (
                  <div className="sm:col-span-2">
                    <dt className="text-[#617287]">Perubahan Status Akun</dt>
                    <dd className="font-bold text-[#223042]">
                      {selectedRecord.profile.accountStatus} →{' '}
                      {pendingConfirm.nextStatus} · Alasan: {suspendReason}
                    </dd>
                  </div>
                )}
              </dl>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleConfirmAction()}
                  className="inline-flex min-h-[38px] items-center rounded-xl bg-[#355674] px-4 py-2 font-semibold text-white hover:bg-[#223042] disabled:opacity-50"
                >
                  {busy ? 'Menyimpan...' : 'Konfirmasi & Simpan'}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setPendingConfirm(null)}
                  className="inline-flex min-h-[38px] items-center rounded-xl border border-[#C8D8E8] bg-white px-4 py-2 font-semibold text-[#355674]"
                >
                  Batal
                </button>
              </div>
            </div>
          )}

          {/* User Orders & Membership Events */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 pt-2">
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-[#223042]">
                Riwayat Pesanan ({selectedRecord.orders.length})
              </h4>
              {selectedRecord.orders.length === 0 ? (
                <p className="text-xs text-[#617287]">Belum ada pesanan.</p>
              ) : (
                <div className="space-y-2">
                  {selectedRecord.orders.map((ord) => (
                    <div
                      key={ord.id}
                      className="rounded-xl border border-[#C8D8E8]/70 bg-white/65 p-3 text-xs tabular-nums"
                    >
                      <div className="flex justify-between gap-2 font-semibold text-[#223042]">
                        <span className="font-mono">{ord.id}</span>
                        <span>{formatIdr(ord.payableAmountIdr)}</span>
                      </div>
                      <p className="text-[#4E6178]">
                        {ord.planNameSnapshot} · Status: {ord.status}
                      </p>
                      <p className="font-mono text-[11px] text-[#617287]">
                        {formatDateTimeWib(ord.createdAt)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <h4 className="text-xs font-bold text-[#223042]">
                Riwayat Entitlement &amp; Admin ({selectedRecord.events.length})
              </h4>
              {selectedRecord.events.length === 0 ? (
                <p className="text-xs text-[#617287]">Belum ada event.</p>
              ) : (
                <div className="space-y-2">
                  {selectedRecord.events.map((evt) => (
                    <div
                      key={evt.id}
                      className="rounded-xl border border-[#C8D8E8]/70 bg-white/65 p-3 text-xs"
                    >
                      <div className="flex justify-between gap-2">
                        <span className="font-mono font-bold text-[#223042]">
                          {evt.eventType}
                        </span>
                        <span className="font-mono text-[11px] text-[#617287] tabular-nums">
                          {formatDateTimeWib(evt.createdAt)}
                        </span>
                      </div>
                      <p className="text-[#4E6178]">
                        Sumber: {evt.source} · Aktor: {evt.actorId}
                      </p>
                      {evt.reason && (
                        <p className="text-[#617287]">{evt.reason}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </GlassPanel>
      )}
    </div>
  );
}
