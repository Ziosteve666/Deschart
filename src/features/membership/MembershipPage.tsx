import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Clock,
  Crown,
  ShieldCheck,
} from 'lucide-react';
import {
  DemoBadge,
  GlassPanel,
  RiskDisclaimerBox,
} from '../../components/glass/GlassPrimitives';
import { VipBadge } from '../../components/glass/VipBadge';
import { VoucherRedeemWidget } from '../../components/voucher/VoucherRedeemWidget';
import { useAuth } from '../../context/AuthContext';
import { useMembership } from '../../context/MembershipContext';
import { cn, formatDateTimeWib, formatIdr } from '../../lib/formatters';
import {
  formatPlanDurationLabel,
  formatRemainingDurationId,
} from '../../lib/membership';
import { services } from '../../services';
import { b4Enabled } from '../../services/b4/client';
import { claimTrial } from '../../services/b4/membership';
import type { VoucherValidationResult } from '../../types/domain';

const MEMBERSHIP_FAQS = [
  {
    q: 'Apakah fitur analisis VIP berbeda dari masa Free Trial 3 Hari?',
    a: 'Tidak. Free Trial 72 jam dan keanggotaan VIP membuka ruang kerja riset DESCHART yang sama persis — Screener Stochastic & RSI Divergence, Stock Profile, Trade Planner, Corporate Actions, Watchlist, serta Catatan & Gambar Chart. Perbedaannya hanya pada durasi akses.',
  },
  {
    q: 'Bagaimana perhitungan durasi jika saya membeli VIP saat Trial atau VIP masih aktif?',
    a: 'Jika Free Trial masih aktif, sisa waktu trial yang berhak Anda terima tetap ditambahkan di atas durasi VIP yang dibeli. Jika VIP sudah aktif, durasi baru ditambahkan dari tanggal berakhir VIP saat ini menggunakan penambahan bulan kalender (bukan perkiraan 30 hari).',
  },
  {
    q: 'Apakah data Watchlist dan Catatan saya hilang ketika Trial atau VIP berakhir?',
    a: 'Tidak. Seluruh watchlist, catatan saham, dan gambar chart Anda tetap tersimpan dan langsung dapat diakses kembali setelah keanggotaan VIP aktif.',
  },
  {
    q: 'Apakah pembayaran di halaman ini memproses transaksi uang asli?',
    a: 'Belum. Pada versi prototype frontend ini, proses checkout dan penukaran voucher berjalan pada mode demonstrasi lokal tanpa gateway pembayaran atau penagihan kartu sungguhan.',
  },
];

export function MembershipPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialVoucher = searchParams.get('voucher') ?? '';

  const { session } = useAuth();
  const {
    profile,
    entitlement,
    membershipState,
    isVipActive,
    vipPlans,
    refreshPlans,
    refreshMembership,
  } = useMembership();

  const [selectedPlanId, setSelectedPlanId] = useState<string>('vip-3m');
  const [appliedDiscount, setAppliedDiscount] = useState<Extract<
    VoucherValidationResult,
    { valid: true; kind: 'DISCOUNT' }
  > | null>(null);
  const [trialPending, setTrialPending] = useState(false);
  const [trialError, setTrialError] = useState('');
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  useEffect(() => {
    void refreshPlans();
  }, [refreshPlans]);

  // Re-validate applied discount if user switches selected plan
  useEffect(() => {
    if (b4Enabled || !appliedDiscount || !session?.user.id) return;
    let cancelled = false;
    void services.vouchers
      .validateVoucher({
        userId: session.user.id,
        code: appliedDiscount.voucher.code,
        planId: selectedPlanId,
      })
      .then((res) => {
        if (cancelled) return;
        if (res.valid && res.kind === 'DISCOUNT') {
          setAppliedDiscount(res);
        } else {
          setAppliedDiscount(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [selectedPlanId, session?.user.id]);

  // Ensure selectedPlanId points to an active configured plan if current one isn't
  useEffect(() => {
    const current = vipPlans.find((p) => p.id === selectedPlanId);
    if (
      current &&
      current.active &&
      current.priceIdr !== null &&
      current.priceIdr > 0
    ) {
      return;
    }
    const firstAvailable = vipPlans.find(
      (p) => p.active && p.priceIdr !== null && p.priceIdr > 0
    );
    if (firstAvailable) {
      setSelectedPlanId(firstAvailable.id);
    }
  }, [vipPlans, selectedPlanId]);

  const oneMonthPlan = useMemo(
    () => vipPlans.find((p) => p.durationMonths === 1),
    [vipPlans]
  );

  const selectedPlan = useMemo(
    () => vipPlans.find((p) => p.id === selectedPlanId) ?? null,
    [vipPlans, selectedPlanId]
  );

  const isSelectedPlanPurchasable = Boolean(
    selectedPlan &&
      selectedPlan.active &&
      selectedPlan.priceIdr !== null &&
      selectedPlan.priceIdr > 0
  );

  const basePrice = isSelectedPlanPurchasable ? selectedPlan!.priceIdr! : 0;
  const discountAmount = appliedDiscount ? appliedDiscount.discountAmountIdr : 0;
  const finalPayable = Math.max(0, basePrice - discountAmount);

  const isAccountSuspended =
    profile?.accountStatus === 'SUSPENDED' ||
    profile?.accountStatus === 'DISABLED';

  const handleProceedCheckout = () => {
    if (b4Enabled || !isSelectedPlanPurchasable || !selectedPlan || isAccountSuspended) return;
    const params = new URLSearchParams({ plan: selectedPlan.id });
    if (appliedDiscount) {
      params.set('voucher', appliedDiscount.voucher.code);
    }
    navigate(`/membership/checkout?${params.toString()}`);
  };

  const activateTrial = async () => {
    if (trialPending) return;
    setTrialPending(true);
    setTrialError('');
    try {
      await claimTrial();
      await refreshMembership();
    } catch (err) {
      setTrialError(err instanceof Error ? err.message : 'Trial belum dapat diaktifkan.');
    } finally {
      setTrialPending(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* 1. Page Heading */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#223042]">
              Buka Semua Fitur DESCHART
            </h1>
            {isVipActive && <VipBadge />}
          </div>
          <p className="mt-1.5 max-w-2xl text-sm text-[#4E6178]">
            {b4Enabled ? 'Lihat status akses riset dan pilihan durasi VIP. Pembayaran belum tersedia.' : 'Pilih durasi VIP untuk melanjutkan akses ke Screener, Trade Planner, Corporate Actions, Watchlist, dan fitur analisis lainnya.'}
          </p>
        </div>
        {!b4Enabled && <DemoBadge label="KATALOG & PEMBAYARAN DEMO" />}
      </div>

      {/* 2. Current Membership Summary */}
      <GlassPanel className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#4A7296]/25 bg-[#DCE9F5]/75 text-[#355674]">
            {isVipActive ? (
              <Crown className="h-5 w-5 text-[#9B7018]" aria-hidden="true" />
            ) : (
              <Clock className="h-5 w-5" aria-hidden="true" />
            )}
          </div>
          <div>
            <p className="text-xs font-medium text-[#617287]">
              Status Keanggotaan Saat Ini
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-bold text-[#223042]">
                {membershipState === 'OWNER_ACTIVE' ? 'Pemilik' : membershipState === 'FREE' ? 'Free' : membershipState === 'VIP_ACTIVE'
                  ? 'DESCHART VIP Aktif'
                  : membershipState === 'TRIAL_ACTIVE'
                    ? 'Free Trial 72 Jam Aktif'
                    : membershipState === 'TRIAL_EXPIRED'
                      ? 'Masa Trial Berakhir'
                      : membershipState === 'VIP_EXPIRED'
                        ? 'Masa VIP Berakhir'
                        : membershipState === 'SUSPENDED'
                          ? 'Akun Ditangguhkan'
                          : 'Status Tidak Tersedia'}
              </p>
              {isVipActive && <VipBadge size="xs" />}
            </div>
          </div>
        </div>
        <div className="text-left sm:text-right text-xs text-[#355674] tabular-nums">
          {membershipState === 'VIP_ACTIVE' && entitlement?.vipExpiresAt && (
            <>
              <p className="font-semibold">
                {formatRemainingDurationId(entitlement.vipExpiresAt)}
              </p>
              <p className="text-[#617287]">
                Berlaku hingga {formatDateTimeWib(entitlement.vipExpiresAt)}
              </p>
            </>
          )}
          {membershipState === 'TRIAL_ACTIVE' && entitlement?.trialExpiresAt && (
            <>
              <p className="font-semibold">
                {formatRemainingDurationId(entitlement.trialExpiresAt)}
              </p>
              <p className="text-[#617287]">
                {b4Enabled ? `Berlaku hingga ${formatDateTimeWib(entitlement.trialExpiresAt)}` : 'Sisa waktu trial otomatis terakumulasi jika aktivasi VIP sekarang'}
              </p>
            </>
          )}
          {(membershipState === 'TRIAL_EXPIRED' ||
            membershipState === 'VIP_EXPIRED') && (
            <p className="font-medium text-[#9B3B45]">
              {b4Enabled ? 'Aktivasi VIP belum tersedia.' : 'Pilih paket di bawah atau tukarkan voucher untuk mengaktifkan akses kembali'}
            </p>
          )}
          {b4Enabled && membershipState === 'FREE' && (
            <button type="button" disabled={trialPending} onClick={() => void activateTrial()}
              className="rounded-xl bg-[#4A7296] px-4 py-2.5 font-semibold text-white disabled:opacity-50">
              {trialPending ? 'Memproses...' : 'Mulai Trial 72 Jam'}
            </button>
          )}
          {trialError && <p role="alert" className="mt-2 text-[#9B3B45]">{trialError}</p>}
        </div>
      </GlassPanel>

      {/* 3. Four Configurable VIP Plan Cards */}
      <section aria-labelledby="vip-plans-heading" className="space-y-3">
        <h2 id="vip-plans-heading" className="text-base font-bold text-[#223042]">
          Pilihan Paket VIP
        </h2>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {vipPlans.map((plan) => {
            const configured =
              plan.active && plan.priceIdr !== null && plan.priceIdr > 0;
            const isSelected = selectedPlanId === plan.id;
            const monthlyEq =
              configured && plan.priceIdr
                ? Math.round(plan.priceIdr / plan.durationMonths)
                : null;

            let savingsPct: number | null = null;
            if (
              configured &&
              plan.durationMonths > 1 &&
              oneMonthPlan?.active &&
              oneMonthPlan.priceIdr &&
              oneMonthPlan.priceIdr > 0 &&
              monthlyEq !== null &&
              monthlyEq < oneMonthPlan.priceIdr
            ) {
              const baseline = oneMonthPlan.priceIdr * plan.durationMonths;
              const diff = baseline - plan.priceIdr!;
              const pct = Math.floor((diff / baseline) * 100);
              if (pct >= 1) savingsPct = pct;
            }

            return (
              <div
                key={plan.id}
                className={cn(
                  'flex flex-col justify-between rounded-2xl p-5 transition-all glass-panel-strong',
                  isSelected
                    ? 'border-2 border-[#2B82A6] ring-2 ring-[#2B82A6]/20 bg-white/90'
                    : 'border border-white/75 hover:border-[#4A7296]/45',
                  !configured && 'opacity-75'
                )}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-base font-bold text-[#223042]">
                        {plan.name}
                      </h3>
                      <p className="text-xs text-[#617287]">
                        {formatPlanDurationLabel(plan.durationMonths)}
                      </p>
                    </div>
                    {savingsPct !== null && (
                      <span className="rounded-md border border-[#13856E]/30 bg-[#13856E]/10 px-2 py-0.5 text-[11px] font-semibold text-[#0F6956] whitespace-nowrap shrink-0 tabular-nums">
                        Hemat {savingsPct}%
                      </span>
                    )}
                  </div>

                  {configured ? (
                    <div className="pt-1">
                      <p className="text-2xl font-bold tracking-tight text-[#223042] tabular-nums">
                        {formatIdr(plan.priceIdr)}
                      </p>
                      <p className="mt-0.5 text-xs text-[#617287] tabular-nums">
                        Setara {formatIdr(monthlyEq)} / bulan
                      </p>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-[#D5A04A]/35 bg-[#D5A04A]/10 px-3 py-2 text-xs font-medium text-[#6D4B12]">
                      {!plan.active
                        ? 'Paket sementara dinonaktifkan oleh admin.'
                        : 'Harga belum dikonfigurasi di Headquarter.'}
                    </div>
                  )}

                  <ul className="space-y-1.5 pt-2 text-xs text-[#355674]">
                    <li className="flex items-center gap-2">
                      <Check className="h-3.5 w-3.5 shrink-0 text-[#13856E]" aria-hidden="true" />
                      <span>Semua Screener, Chart &amp; Trade Planner</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="h-3.5 w-3.5 shrink-0 text-[#13856E]" aria-hidden="true" />
                      <span>Corporate Actions &amp; Smart Watchlist</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="h-3.5 w-3.5 shrink-0 text-[#13856E]" aria-hidden="true" />
                      <span>Pembaruan bulan kalender eksak</span>
                    </li>
                  </ul>
                </div>

                <button
                  type="button"
                  disabled={!configured}
                  onClick={() => setSelectedPlanId(plan.id)}
                  className={cn(
                    'mt-5 inline-flex min-h-[42px] w-full items-center justify-center rounded-xl px-4 py-2 text-sm font-semibold transition-colors',
                    isSelected
                      ? 'bg-[#2B82A6] text-white'
                      : configured
                        ? 'border border-[#4A7296]/35 bg-white/85 text-[#223042] hover:bg-[#DCE9F5]/75'
                        : 'cursor-not-allowed bg-[#E2ECF5] text-[#617287]'
                  )}
                >
                  {!configured
                    ? 'Tidak Tersedia'
                    : isSelected
                      ? 'Paket Dipilih'
                      : 'Pilih Paket'}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* 4 & 5. Voucher Entry + Payment Summary */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7 space-y-4">
          {!b4Enabled && <VoucherRedeemWidget
            selectedPlanId={selectedPlanId}
            initialCode={initialVoucher}
            onDiscountApplied={(res) => setAppliedDiscount(res)}
          />}
          <RiskDisclaimerBox title={b4Enabled ? "Pembayaran Belum Tersedia" : "Catatan Simulasi Pembayaran"}>
            {b4Enabled ? "Checkout dan voucher belum dibuka untuk akun DESCHART." : "Harga paket dikelola melalui Headquarter dan divalidasi ulang saat pembuatan pesanan. Dalam mode demo, tidak ada tagihan uang asli yang diproses."}
          </RiskDisclaimerBox>
        </div>

        <GlassPanel strong className="lg:col-span-5 p-5 sm:p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#223042]">
                Ringkasan Pembayaran
              </h2>
              <ShieldCheck className="h-4 w-4 text-[#4A7296]" aria-hidden="true" />
            </div>

            {isSelectedPlanPurchasable && selectedPlan ? (
              <dl className="divide-y divide-[#C8D8E8]/60 text-sm">
                <div className="flex justify-between gap-2 py-2">
                  <dt className="text-[#617287]">Paket Dipilih</dt>
                  <dd className="font-semibold text-[#223042]">
                    {selectedPlan.name}
                  </dd>
                </div>
                <div className="flex justify-between gap-2 py-2">
                  <dt className="text-[#617287]">Durasi</dt>
                  <dd className="text-[#223042]">
                    {formatPlanDurationLabel(selectedPlan.durationMonths)}
                  </dd>
                </div>
                <div className="flex justify-between gap-2 py-2 tabular-nums">
                  <dt className="text-[#617287]">Harga Dasar</dt>
                  <dd className="font-medium text-[#223042]">
                    {formatIdr(basePrice)}
                  </dd>
                </div>
                <div className="flex justify-between gap-2 py-2 tabular-nums">
                  <dt className="text-[#617287]">
                    Diskon Voucher{' '}
                    {appliedDiscount ? `(${appliedDiscount.voucher.code})` : ''}
                  </dt>
                  <dd
                    className={
                      discountAmount > 0
                        ? 'font-semibold text-[#13856E]'
                        : 'text-[#617287]'
                    }
                  >
                    {discountAmount > 0 ? `-${formatIdr(discountAmount)}` : 'Rp 0'}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2 pt-3 tabular-nums">
                  <dt className="font-bold text-[#223042]">Total Tagihan</dt>
                  <dd className="text-xl font-bold text-[#223042]">
                    {formatIdr(finalPayable)}
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="rounded-xl border border-[#D5A04A]/35 bg-[#D5A04A]/10 p-3 text-xs text-[#6D4B12]">
                {b4Enabled ? 'Harga dan pembayaran belum tersedia.' : 'Pilih paket VIP aktif dengan harga terkonfigurasi untuk melanjutkan ke halaman pembayaran.'}
              </p>
            )}
          </div>

          <div className="space-y-2">
            {isAccountSuspended && (
              <p className="text-xs font-medium text-[#9B3B45]">
                Akun berstatus {profile?.accountStatus} tidak dapat membuat transaksi baru.
              </p>
            )}
            <button
              type="button"
              disabled={b4Enabled || !isSelectedPlanPurchasable || isAccountSuspended}
              onClick={handleProceedCheckout}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#4A7296] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#355674] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span>Lanjut ke Pembayaran</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </GlassPanel>
      </div>

      {/* 6. FAQ */}
      <GlassPanel className="p-5 sm:p-6 space-y-3">
        <h2 className="text-base font-bold text-[#223042]">
          Informasi Keanggotaan &amp; FAQ
        </h2>
        <div className="divide-y divide-[#C8D8E8]/60">
          {MEMBERSHIP_FAQS.filter((_, index) => !b4Enabled || index === 2).map((item, idx) => {
            const isOpen = openFaqIdx === idx;
            return (
              <div key={item.q} className="py-3">
                <button
                  type="button"
                  onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                  aria-expanded={isOpen}
                  className="flex w-full items-center justify-between gap-3 text-left text-sm font-semibold text-[#223042]"
                >
                  <span>{item.q}</span>
                  <ChevronDown
                    className={cn(
                      'h-4 w-4 shrink-0 text-[#4A7296] transition-transform',
                      isOpen && 'rotate-180'
                    )}
                    aria-hidden="true"
                  />
                </button>
                {isOpen && (
                  <p className="mt-2 text-xs leading-relaxed text-[#4E6178]">
                    {item.a}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </GlassPanel>
    </div>
  );
}
