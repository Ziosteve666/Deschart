import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Check,
  Clock,
  Crown,
  LogOut,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Timer,
  Trash2,
  UserX,
} from 'lucide-react';
import {
  DemoBadge,
  GlassPanel,
  RiskDisclaimerBox,
} from '../../components/glass/GlassPrimitives';
import { VipBadge } from '../../components/glass/VipBadge';
import { useAuth } from '../../context/AuthContext';
import { useMembership } from '../../context/MembershipContext';
import { usePreferences } from '../../context/PreferencesContext';
import { useWatchlist } from '../../context/WatchlistContext';
import { cn, formatDateTimeWib } from '../../lib/formatters';
import {
  formatMembershipSourceId,
  formatRemainingDurationId,
} from '../../lib/membership';
import type { DemoPresetAccountKey } from '../../services/contracts';
import { b4Enabled } from '../../services/b4/client';
import { importLegacyResearch } from '../../services/b4/research';
import { clearResearchLocalData } from '../../services/demo/storage';

export function AccountPage() {
  const navigate = useNavigate();
  const { session, loginDemoPreset, logout } = useAuth();
  const {
    profile,
    entitlement,
    membershipState,
    isVipActive,
    isDeveloperAdmin,
    hasMemberAccess,
    serviceError,
    refreshMembership,
  } = useMembership();
  const { preferences, updatePreferences, resetPreferences, refreshPreferences, preferencesError, preferencesReady } = usePreferences();
  const { refreshFromStorage } = useWatchlist();

  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [confirmResetData, setConfirmResetData] = useState(false);
  const [importing, setImporting] = useState(false);
  const [confirmImport, setConfirmImport] = useState(false);
  const [importStatus, setImportStatus] = useState('');
  const [switchingRole, setSwitchingRole] = useState(false);

  const showSaved = (msg: string) => {
    setSaveFeedback(msg);
    window.setTimeout(() => setSaveFeedback(null), 2600);
  };

  const handleTogglePref = async (
    key:
      | 'compactMode'
      | 'showMa20ByDefault'
      | 'showMa50ByDefault'
      | 'showVolumeByDefault'
      | 'showRsiByDefault'
      | 'showStochasticByDefault'
      | 'showTradeOverlaysByDefault'
  ) => {
    try {
      await updatePreferences({ [key]: !preferences[key] });
      showSaved(b4Enabled ? 'Preferensi tersimpan di akun.' : 'Preferensi tersimpan di penyimpanan lokal browser.');
    } catch (err) {
      showSaved(err instanceof Error ? err.message : 'Preferensi belum tersimpan.');
    }
  };

  const handleResetDefaults = async () => {
    try {
      await resetPreferences();
      showSaved('Preferensi dikembalikan ke pengaturan bawaan.');
    } catch (err) {
      showSaved(err instanceof Error ? err.message : 'Preferensi belum tersimpan.');
    }
  };

  const handleClearDemoData = () => {
    clearResearchLocalData();
    void resetPreferences();
    refreshFromStorage();
    setConfirmResetData(false);
    showSaved(
      'Watchlist, catatan, gambar chart, dan status notifikasi lokal telah dibersihkan.'
    );
  };

  const handleLogout = async () => {
    try {
      await logout();
      navigate('/', { replace: true });
    } catch (err) {
      showSaved(err instanceof Error ? err.message : 'Belum berhasil keluar.');
    }
  };

  const handleSwitchDemoPreset = async (preset: DemoPresetAccountKey) => {
    if (b4Enabled || !import.meta.env.DEV || switchingRole) return;
    setSwitchingRole(true);
    try {
      const next = await loginDemoPreset(preset);
      await refreshMembership();
      showSaved(`Berpindah ke akun demo: ${next.user.email}`);
    } catch (err) {
      showSaved(err instanceof Error ? err.message : 'Gagal mengganti peran demo.');
    } finally {
      setSwitchingRole(false);
    }
  };

  const handleImport = async () => {
    if (!confirmImport || !session || importing) return;
    setImporting(true);
    setImportStatus('');
    try {
      const result = await importLegacyResearch(session.user.id);
      setImportStatus(result.found ? `${result.inserted} entri disalin. ${result.found - result.inserted} entri sudah ada di akun.`
        : 'Tidak ada data lama yang bisa disalin.');
      setConfirmImport(false);
      refreshFromStorage();
      await refreshPreferences().catch(() => {});
    } catch (err) {
      setImportStatus(err instanceof Error ? err.message : 'Impor belum berhasil.');
    } finally {
      setImporting(false);
    }
  };

  const activeProfile = profile ?? session?.user;
  const authProviderLabel = (() => {
    switch (activeProfile?.authProvider) {
      case 'GOOGLE_OAUTH':
        return 'Google Login';
      case 'DEMO_PRESET':
        return 'Preset QA Demo';
      default:
        return b4Enabled ? 'Email & Kata Sandi' : 'Email & Kata Sandi (Demo)';
    }
  })();

  const accountStatusLabel = (() => {
    switch (activeProfile?.accountStatus) {
      case 'SUSPENDED':
        return 'Ditangguhkan';
      case 'DISABLED':
        return 'Dinonaktifkan';
      default:
        return 'Aktif';
    }
  })();

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-2xl font-bold tracking-tight text-[#223042]">
            Profile &amp; Settings
          </h1>
          {isVipActive && <VipBadge />}
        </div>
        {saveFeedback && (
          <span
            role="status"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#13856E]/35 bg-[#13856E]/10 px-3 py-1.5 text-xs font-semibold text-[#0F6956]"
          >
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{saveFeedback}</span>
          </span>
        )}
      </div>

      {/* 6.1 Basic Profile */}
      <GlassPanel strong className="p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-[#223042]">Profil Akun</h2>
            {isVipActive && <VipBadge size="xs" />}
          </div>
          {!b4Enabled && <DemoBadge label="SESI DEMO LOKAL" />}
        </div>
        <dl className="mt-4 divide-y divide-[#C8D8E8]/55 text-sm">
          <div className="flex flex-col gap-1 py-2.5 sm:flex-row sm:justify-between">
            <dt className="text-[#617287]">Nama Tampilan</dt>
            <dd className="font-semibold text-[#223042]">
              {activeProfile?.name ?? '—'}
            </dd>
          </div>
          <div className="flex flex-col gap-1 py-2.5 sm:flex-row sm:justify-between">
            <dt className="text-[#617287]">Email</dt>
            <dd className="font-mono text-[#223042]">
              {activeProfile?.email ?? '—'}
            </dd>
          </div>
          <div className="flex flex-col gap-1 py-2.5 sm:flex-row sm:justify-between">
            <dt className="text-[#617287]">Tanggal Pembuatan Akun</dt>
            <dd className="font-mono text-xs tabular-nums text-[#355674]">
              {activeProfile ? formatDateTimeWib(activeProfile.createdAt) : '—'}
            </dd>
          </div>
          <div className="flex flex-col gap-1 py-2.5 sm:flex-row sm:justify-between">
            <dt className="text-[#617287]">Metode Autentikasi</dt>
            <dd className="text-[#223042]">{authProviderLabel}</dd>
          </div>
          <div className="flex flex-col gap-1 py-2.5 sm:flex-row sm:justify-between">
            <dt className="text-[#617287]">Status Akun</dt>
            <dd
              className={cn(
                'font-semibold',
                activeProfile?.accountStatus === 'ACTIVE'
                  ? 'text-[#13856E]'
                  : 'text-[#C85D68]'
              )}
            >
              {accountStatusLabel}
            </dd>
          </div>
        </dl>
      </GlassPanel>

      {/* 6.2 Membership Card */}
      <GlassPanel strong className="p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-[#223042]">Status Keanggotaan</h2>
          {isVipActive ? (
            <VipBadge />
          ) : (
            <DemoBadge
              label={
                membershipState === 'OWNER_ACTIVE' ? 'PEMILIK' : membershipState === 'FREE' ? 'FREE' : membershipState === 'TRIAL_ACTIVE'
                  ? 'FREE TRIAL'
                  : membershipState === 'SUSPENDED' || membershipState === 'DISABLED'
                    ? 'AKUN DIBATASI'
                    : 'TIDAK AKTIF'
              }
            />
          )}
        </div>

        {membershipState === 'OWNER_ACTIVE' && (
          <p className="text-sm text-[#355674]">Akses riset pemilik aktif tanpa pembayaran.</p>
        )}

        {membershipState === 'FREE' && (
          <div className="flex flex-wrap items-center gap-3 text-sm text-[#355674]">
            <p>Akun Free dapat memulai trial 72 jam setelah konfirmasi email.</p>
            <Link to="/membership" className="font-semibold underline">Buka Keanggotaan</Link>
          </div>
        )}

        {membershipState === 'TRIAL_ACTIVE' && entitlement && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-[#4A7296]/25 bg-[#DCE9F5]/65 p-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-[#4A7296]" aria-hidden="true" />
                  <p className="text-base font-bold text-[#223042]">Free Trial</p>
                </div>
                <p className="text-xs text-[#355674]">
                  Akses penuh seluruh fitur riset DESCHART aktif selama 72 jam pertama.
                </p>
              </div>
              <span className="text-sm font-bold text-[#223042] tabular-nums">
                {formatRemainingDurationId(entitlement.trialExpiresAt)}
              </span>
            </div>

            <dl className="divide-y divide-[#C8D8E8]/55 text-sm">
              <div className="flex flex-col gap-1 py-2 sm:flex-row sm:justify-between">
                <dt className="text-[#617287]">Mulai Trial</dt>
                <dd className="font-mono text-xs tabular-nums text-[#223042]">
                  {formatDateTimeWib(entitlement.trialStartAt ?? '')}
                </dd>
              </div>
              <div className="flex flex-col gap-1 py-2 sm:flex-row sm:justify-between">
                <dt className="text-[#617287]">Berakhir Pada</dt>
                <dd className="font-mono text-xs tabular-nums text-[#223042]">
                  {formatDateTimeWib(entitlement.trialExpiresAt ?? '')}
                </dd>
              </div>
              <div className="flex flex-col gap-1 py-2 sm:flex-row sm:justify-between">
                <dt className="text-[#617287]">Status Fitur</dt>
                <dd className="font-semibold text-[#13856E]">
                  Akses Penuh (Screener, Trade Planner, Corporate Action, Watchlist)
                </dd>
              </div>
            </dl>

            <div className="pt-1">
              <Link
                to="/membership"
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#4A7296] px-4 py-2 text-sm font-semibold text-white hover:bg-[#355674]"
              >
                <Crown className="h-4 w-4" aria-hidden="true" />
                <span>Lihat Paket VIP</span>
              </Link>
            </div>
          </div>
        )}

        {membershipState === 'TRIAL_EXPIRED' && entitlement && (
          <div className="space-y-4">
            <div className="rounded-xl border border-[#C85D68]/35 bg-[#C85D68]/10 p-4 space-y-1.5">
              <p className="text-base font-bold text-[#6F262E]">Masa Trial Berakhir</p>
              <p className="text-xs text-[#6F262E]">
                Berakhir pada{' '}
                <span className="font-mono font-semibold tabular-nums">
                  {formatDateTimeWib(entitlement.trialExpiresAt ?? '')}
                </span>
                . Data watchlist, catatan saham, dan gambar chart yang sudah tersimpan tetap dijaga dan tidak dihapus.
              </p>
            </div>
            <Link
              to="/membership"
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#4A7296] px-4 py-2 text-sm font-semibold text-white hover:bg-[#355674]"
            >
              <Crown className="h-4 w-4" aria-hidden="true" />
              <span>Aktifkan VIP</span>
            </Link>
          </div>
        )}

        {membershipState === 'VIP_ACTIVE' && entitlement && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#C69C43]/45 bg-[#FAF1DA]/70 p-4">
              <div className="flex items-center gap-2.5">
                <VipBadge />
                <div>
                  <p className="text-base font-bold text-[#223042]">DESCHART VIP</p>
                  <p className="text-xs text-[#6B4A10]">
                    Akses penuh workspace riset saham aktif.
                  </p>
                </div>
              </div>
              <span className="text-sm font-bold text-[#6B4A10] tabular-nums">
                {formatRemainingDurationId(entitlement.vipExpiresAt)}
              </span>
            </div>

            <dl className="divide-y divide-[#C8D8E8]/55 text-sm">
              <div className="flex flex-col gap-1 py-2 sm:flex-row sm:justify-between">
                <dt className="text-[#617287]">Mulai Keanggotaan</dt>
                <dd className="font-mono text-xs tabular-nums text-[#223042]">
                  {formatDateTimeWib(entitlement.vipStartAt ?? '')}
                </dd>
              </div>
              <div className="flex flex-col gap-1 py-2 sm:flex-row sm:justify-between">
                <dt className="text-[#617287]">Tanggal Berakhir</dt>
                <dd className="font-mono text-xs tabular-nums text-[#223042]">
                  {formatDateTimeWib(entitlement.vipExpiresAt ?? '')}
                </dd>
              </div>
              <div className="flex flex-col gap-1 py-2 sm:flex-row sm:justify-between">
                <dt className="text-[#617287]">Sisa Waktu</dt>
                <dd className="font-semibold text-[#223042] tabular-nums">
                  {formatRemainingDurationId(entitlement.vipExpiresAt)}
                </dd>
              </div>
              <div className="flex flex-col gap-1 py-2 sm:flex-row sm:justify-between">
                <dt className="text-[#617287]">Sumber Aktivasi</dt>
                <dd className="font-medium text-[#355674]">
                  {formatMembershipSourceId(entitlement.source)}
                </dd>
              </div>
            </dl>

            <div className="pt-1">
              <Link
                to="/membership"
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#4A7296] px-4 py-2 text-sm font-semibold text-white hover:bg-[#355674]"
              >
                <Crown className="h-4 w-4" aria-hidden="true" />
                <span>Perpanjang VIP</span>
              </Link>
            </div>
          </div>
        )}

        {membershipState === 'VIP_EXPIRED' && entitlement && (
          <div className="space-y-4">
            <div className="rounded-xl border border-[#C85D68]/35 bg-[#C85D68]/10 p-4 space-y-1.5">
              <p className="text-base font-bold text-[#6F262E]">VIP Berakhir</p>
              <p className="text-xs text-[#6F262E]">
                Masa aktif VIP berakhir pada{' '}
                <span className="font-mono font-semibold tabular-nums">
                  {formatDateTimeWib(entitlement.vipExpiresAt ?? '')}
                </span>
                . Seluruh data watchlist, catatan, dan gambar chart Anda tetap tersimpan.
              </p>
            </div>
            <Link
              to="/membership"
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#4A7296] px-4 py-2 text-sm font-semibold text-white hover:bg-[#355674]"
            >
              <Crown className="h-4 w-4" aria-hidden="true" />
              <span>Perpanjang VIP</span>
            </Link>
          </div>
        )}

        {(membershipState === 'SUSPENDED' ||
          membershipState === 'DISABLED' ||
          membershipState === 'MEMBERSHIP_UNAVAILABLE') && (
          <div className="rounded-xl border border-[#C85D68]/35 bg-[#C85D68]/10 p-4 space-y-1.5">
            <div className="flex items-center gap-2 text-[#6F262E]">
              <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
              <p className="text-sm font-bold">
                {membershipState === 'SUSPENDED'
                  ? 'Akun Ditangguhkan'
                  : membershipState === 'DISABLED'
                    ? 'Akun Dinonaktifkan'
                    : 'Status Keanggotaan Tidak Tersedia'}
              </p>
            </div>
            <p className="text-xs text-[#6F262E]">
              {membershipState === 'SUSPENDED'
                ? 'Akses fitur riset ditangguhkan oleh administrator meskipun masih ada sisa periode pada catatan keanggotaan.'
                : membershipState === 'DISABLED'
                  ? 'Akun ini sedang dinonaktifkan.'
                  : serviceError ||
                    'Data keanggotaan tidak tersedia. Demi keamanan, akses VIP tidak diberikan otomatis.'}
            </p>
          </div>
        )}
      </GlassPanel>

      {/* Development-Only Demo Role Switcher (Tree-shaken out of production builds) */}
      {!b4Enabled && import.meta.env.DEV && (
        <GlassPanel className="p-5 sm:p-6 space-y-3 border border-[#4A7296]/35 bg-[#EDF4FA]/85">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#223042]">
                Simulasi Peran Demo (Khusus Development)
              </h2>
              <p className="mt-0.5 text-xs text-[#4E6178]">
                Gunakan kontrol khusus development ini untuk berpindah antara akun pengguna normal dan Demo Developer untuk menguji Headquarter. Kontrol ini otomatis dihapus pada build produksi.
              </p>
            </div>
            <DemoBadge label="DEV ONLY" />
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {(
              [
                {
                  key: 'TRIAL_ACTIVE',
                  label: 'Demo Trial Aktif (raka.trial)',
                  desc: 'Pengguna normal · Tanpa Headquarter',
                  icon: Timer,
                  activeMatch: activeProfile?.id === 'usr-trial-01',
                },
                {
                  key: 'VIP_ACTIVE',
                  label: 'Demo VIP Aktif (nadia.vip)',
                  desc: 'VIP normal · Tanpa Headquarter',
                  icon: Crown,
                  activeMatch: activeProfile?.id === 'usr-vip-01',
                },
                {
                  key: 'TRIAL_EXPIRED',
                  label: 'Demo Trial Berakhir (dimas.expired)',
                  desc: 'Akses riset terkunci · Tanpa Headquarter',
                  icon: UserX,
                  activeMatch: activeProfile?.id === 'usr-expired-01',
                },
                {
                  key: 'DEVELOPER_PREVIEW',
                  label: 'Demo Developer / Admin',
                  desc: 'Mengaktifkan menu Headquarter & /headquarter',
                  icon: ShieldCheck,
                  activeMatch: isDeveloperAdmin,
                },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              return (
                <button
                  key={opt.key}
                  type="button"
                  disabled={switchingRole}
                  onClick={() => void handleSwitchDemoPreset(opt.key)}
                  className={cn(
                    'flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-left transition-colors disabled:opacity-60',
                    opt.activeMatch
                      ? 'border-[#355674] bg-white shadow-xs'
                      : 'border-[#C8D8E8] bg-white/70 hover:bg-white'
                  )}
                >
                  <Icon
                    className="mt-0.5 h-4 w-4 shrink-0 text-[#4A7296]"
                    aria-hidden="true"
                  />
                  <span className="min-w-0">
                    <span className="block text-xs font-semibold text-[#223042]">
                      {opt.label}
                    </span>
                    <span className="block text-[11px] text-[#617287]">
                      {opt.desc}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          {isDeveloperAdmin && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#355674]/30 bg-white/85 px-4 py-3 text-xs">
              <span className="font-medium text-[#223042]">
                Mode Demo Developer aktif. Menu <span className="font-semibold">Headquarter</span> kini tampil di dropdown Account di bawah Settings.
              </span>
              <Link
                to="/headquarter"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#355674] px-3.5 py-1.5 font-semibold text-white hover:bg-[#223042] whitespace-nowrap"
              >
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Buka Headquarter</span>
              </Link>
            </div>
          )}
        </GlassPanel>
      )}

      {/* Appearance & Chart Preferences */}
      <GlassPanel className="p-5 sm:p-6 space-y-5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#223042]">
              Appearance &amp; Chart Preferences
            </h2>
            <p className="mt-0.5 text-xs text-[#617287]">
              Tema aktif: Arctic Blue Glass (Light).{' '}
              {hasMemberAccess
                ? 'Atur indikator bawaan saat membuka Stock Profile.'
                : 'Pengaturan riset terbatas saat keanggotaan berakhir; preferensi Anda tetap tersimpan.'}
            </p>
          </div>
          <button
            type="button"
            disabled={!hasMemberAccess || !preferencesReady}
            onClick={handleResetDefaults}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#C8D8E8] bg-white/80 px-3 py-1.5 text-xs font-semibold text-[#355674] hover:bg-white disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Default</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {(
            [
              { key: 'showMa20ByDefault', label: 'Tampilkan MA20 secara bawaan' },
              { key: 'showMa50ByDefault', label: 'Tampilkan MA50 secara bawaan' },
              { key: 'showVolumeByDefault', label: 'Tampilkan Volume secara bawaan' },
              { key: 'showRsiByDefault', label: b4Enabled ? 'Tampilkan pane RSI Wilder' : 'Tampilkan pane RSI(14)' },
              { key: 'showStochasticByDefault', label: 'Tampilkan pane Stochastic' },
              {
                key: 'showTradeOverlaysByDefault',
                label: 'Tampilkan overlay level Trade Planner',
              },
              { key: 'compactMode', label: 'Tampilan tabel ringkas (Compact)' },
            ] as const
          ).map((item) => {
            const checked = preferences[item.key];
            return (
              <label
                key={item.key}
                className={cn(
                  'flex items-center justify-between gap-3 rounded-xl border border-[#C8D8E8]/70 bg-white/65 px-3.5 py-3 text-xs font-medium text-[#223042]',
                  hasMemberAccess
                    ? 'cursor-pointer hover:bg-white/90'
                    : 'cursor-not-allowed opacity-60'
                )}
              >
                <span>{item.label}</span>
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={!hasMemberAccess || !preferencesReady}
                  onChange={() => handleTogglePref(item.key)}
                  className="h-4 w-4 accent-[#4A7296]"
                />
              </label>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#C8D8E8]/60 pt-4">
          <span className="text-xs font-semibold text-[#355674]">
            Skenario bawaan Trade Planner:
          </span>
          <div className="flex items-center gap-1.5">
            {(['BOW', 'BOB'] as const).map((sc) => (
              <button
                key={sc}
                type="button"
                disabled={!hasMemberAccess || !preferencesReady}
                onClick={async () => {
                  try {
                    await updatePreferences({ defaultPlannerScenario: sc });
                    showSaved(`Skenario bawaan diubah ke ${sc}.`);
                  } catch (err) {
                    showSaved(err instanceof Error ? err.message : 'Preferensi belum tersimpan.');
                  }
                }}
                className={cn(
                  'rounded-lg px-3.5 py-1.5 text-xs font-semibold disabled:opacity-50',
                  preferences.defaultPlannerScenario === sc
                    ? 'bg-[#4A7296] text-white'
                    : 'border border-[#C8D8E8] bg-white text-[#355674]'
                )}
              >
                {sc}
              </button>
            ))}
          </div>
        </div>
      </GlassPanel>

      {preferencesError && (
        <p role="alert" className="text-sm text-[#9B3B45]">
          {preferencesError} <button type="button" className="underline"
            onClick={() => void refreshPreferences().catch(() => {})}>Muat ulang</button>
        </p>
      )}

      {b4Enabled ? (
        <GlassPanel className="p-5 sm:p-6 space-y-4">
          <h2 className="text-base font-bold text-[#223042]">Salin Data Riset dari Browser</h2>
          <p className="text-sm text-[#4E6178]">
            Salin watchlist, preferensi, catatan, dan gambar lama ke {session?.user.email}. Entri yang sudah tersimpan di akun akan dilewati.
          </p>
          <label className="flex items-start gap-2 text-sm text-[#355674]">
            <input type="checkbox" checked={confirmImport} disabled={importing}
              onChange={(event) => setConfirmImport(event.target.checked)} />
            Data lama di browser ini milik saya dan boleh disalin ke akun tersebut.
          </label>
          <button type="button" disabled={!confirmImport || importing} onClick={() => void handleImport()}
            className="rounded-xl bg-[#4A7296] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50">
            {importing ? 'Menyalin...' : 'Salin Data Browser'}
          </button>
          {importStatus && <p role="status" className="text-sm text-[#355674]">{importStatus}</p>}
        </GlassPanel>
      ) : <GlassPanel className="p-5 sm:p-6 space-y-4">
        <h2 className="text-base font-bold text-[#223042]">Local Demo Data</h2>
        <RiskDisclaimerBox title="Penyimpanan Lokal Browser">
          Watchlist, catatan saham, gambar chart, dan status notifikasi hanya tersimpan di browser ini. Membersihkan data riset lokal tidak mereset masa trial atau status keanggotaan demo Anda.
        </RiskDisclaimerBox>

        {!confirmResetData ? (
          <button
            type="button"
            onClick={() => setConfirmResetData(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#C85D68]/35 bg-[#C85D68]/10 px-4 py-2 text-xs font-semibold text-[#9B3B45] hover:bg-[#C85D68]/20"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            <span>Hapus Data Riset Lokal</span>
          </button>
        ) : (
          <div
            role="alertdialog"
            aria-label="Konfirmasi hapus data riset lokal"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#C85D68]/40 bg-[#C85D68]/10 p-3.5 text-xs"
          >
            <span className="font-medium text-[#6F262E]">
              Yakin ingin menghapus seluruh Watchlist, Catatan, Gambar Chart, dan status baca notifikasi?
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmResetData(false)}
                className="rounded-lg border border-[#C8D8E8] bg-white px-3 py-1.5 font-semibold text-[#355674]"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleClearDemoData}
                className="rounded-lg bg-[#C85D68] px-3 py-1.5 font-semibold text-white hover:bg-[#A64852]"
              >
                Ya, Bersihkan
              </button>
            </div>
          </div>
        )}
      </GlassPanel>}

      {/* Account Logout */}
      <GlassPanel className="p-5 sm:p-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#223042]">Sesi Akun</h2>
          <p className="mt-0.5 text-xs text-[#617287]">
            Keluar akan menutup sesi lokal di browser ini dan mengembalikan Anda ke halaman publik.
          </p>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex items-center gap-2 rounded-xl bg-[#C85D68] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#A64852]"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          <span>Logout</span>
        </button>
      </GlassPanel>
    </div>
  );
}
