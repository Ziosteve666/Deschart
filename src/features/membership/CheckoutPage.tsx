import { b4Enabled } from '../../services/b4/client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  CreditCard,
  QrCode,
  ShieldCheck,
  Smartphone,
  XCircle,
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
import { formatPlanDurationLabel } from '../../lib/membership';
import { services } from '../../services';
import type {
  CheckoutOrderStatus,
  MembershipOrder,
  PaymentMethodType,
  VoucherValidationResult,
} from '../../types/domain';

const PAYMENT_METHODS: Array<{
  id: PaymentMethodType;
  label: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'QRIS_DEMO',
    label: 'QRIS (Simulasi Demo)',
    desc: 'Kode QR adapter demo — belum terhubung gateway nyata',
    icon: QrCode,
  },
  {
    id: 'VIRTUAL_ACCOUNT_DEMO',
    label: 'Virtual Account Bank (Simulasi Demo)',
    desc: 'Nomor VA demonstrasi untuk alur verifikasi server',
    icon: CreditCard,
  },
  {
    id: 'EWALLET_DEMO',
    label: 'Dompet Digital (Simulasi Demo)',
    desc: 'Adapter pembayaran e-wallet prototype',
    icon: Smartphone,
  },
];

function orderStatusLabel(status: CheckoutOrderStatus): {
  label: string;
  tone: string;
} {
  switch (status) {
    case 'ORDER_CREATED':
      return {
        label: 'Pesanan Dibuat',
        tone: 'border-[#4A7296]/30 bg-[#DCE9F5]/80 text-[#355674]',
      };
    case 'AWAITING_PAYMENT':
      return {
        label: 'Menunggu Pembayaran',
        tone: 'border-[#D5A04A]/40 bg-[#D5A04A]/15 text-[#6D4B12]',
      };
    case 'PENDING_VERIFICATION':
      return {
        label: 'Menunggu Verifikasi Penyedia',
        tone: 'border-[#4A7296]/40 bg-[#DCE9F5] text-[#223042]',
      };
    case 'PAID':
      return {
        label: 'Pembayaran Terverifikasi (Lunas)',
        tone: 'border-[#13856E]/35 bg-[#13856E]/12 text-[#0F6956]',
      };
    case 'FAILED':
      return {
        label: 'Pembayaran Gagal',
        tone: 'border-[#C85D68]/35 bg-[#C85D68]/12 text-[#6F262E]',
      };
    case 'EXPIRED':
      return {
        label: 'Pesanan Kedaluwarsa',
        tone: 'border-[#C85D68]/35 bg-[#C85D68]/12 text-[#6F262E]',
      };
    case 'CANCELLED':
      return {
        label: 'Pesanan Dibatalkan',
        tone: 'border-[#617287]/35 bg-[#E2ECF5] text-[#4E6178]',
      };
  }
}

export function CheckoutPage() {
  if (!b4Enabled) return <DemoCheckoutPage />;
  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <header className="flex items-center gap-3">
        <Link to="/membership" aria-label="Kembali ke paket VIP"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#C8D8E8] bg-white/80 text-[#355674]">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        </Link>
        <h1 className="text-2xl font-bold tracking-tight text-[#223042]">Checkout Keanggotaan VIP</h1>
      </header>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <GlassPanel className="space-y-3 p-5 lg:col-span-7">
          <h2 className="font-bold text-[#223042]">Metode Pembayaran</h2>
          <p className="text-sm text-[#4E6178]">Pembayaran dan penukaran voucher VIP belum tersedia.</p>
        </GlassPanel>
        <GlassPanel strong className="space-y-3 p-5 lg:col-span-5">
          <h2 className="font-bold text-[#223042]">Ringkasan Pembayaran</h2>
          <p className="text-sm text-[#4E6178]">Belum ada tagihan.</p>
          <Link to="/membership" className="inline-flex rounded-xl bg-[#4A7296] px-4 py-2.5 text-sm font-semibold text-white">
            Kembali ke Keanggotaan
          </Link>
        </GlassPanel>
      </div>
    </div>
  );
}

function DemoCheckoutPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const planParam = searchParams.get('plan') ?? 'vip-3m';
  const voucherParam = searchParams.get('voucher') ?? '';
  const orderIdParam = searchParams.get('orderId');

  const { session } = useAuth();
  const { vipPlans, entitlement, isVipActive, refreshMembership } = useMembership();

  const [paymentMethod, setPaymentMethod] =
    useState<PaymentMethodType>('QRIS_DEMO');
  const [appliedDiscount, setAppliedDiscount] = useState<Extract<
    VoucherValidationResult,
    { valid: true; kind: 'DISCOUNT' }
  > | null>(null);
  const [activeOrder, setActiveOrder] = useState<MembershipOrder | null>(null);
  const [userOrders, setUserOrders] = useState<MembershipOrder[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoNotice, setInfoNotice] = useState<string | null>(null);

  const selectedPlan = useMemo(
    () => vipPlans.find((p) => p.id === planParam) ?? null,
    [vipPlans, planParam]
  );

  const loadOrders = useCallback(async () => {
    if (!session?.user.id) return;
    const list = await services.checkout.listUserOrders(session.user.id);
    setUserOrders(list);
    if (orderIdParam) {
      const matched = list.find((o) => o.id === orderIdParam) ?? null;
      if (matched) setActiveOrder(matched);
    }
  }, [session?.user.id, orderIdParam]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  // Pre-validate ?voucher= param on initial mount if no active order yet
  useEffect(() => {
    if (!voucherParam || !session?.user.id || activeOrder) return;
    let cancelled = false;
    void services.vouchers
      .validateVoucher({
        userId: session.user.id,
        code: voucherParam,
        planId: planParam,
      })
      .then((res) => {
        if (!cancelled && res.valid && res.kind === 'DISCOUNT') {
          setAppliedDiscount(res);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [voucherParam, planParam, session?.user.id, activeOrder]);

  const handleCreateOrder = async () => {
    if (!session?.user.id || !selectedPlan || busy) return;
    setError(null);
    setInfoNotice(null);
    setBusy(true);
    try {
      const order = await services.checkout.createOrder({
        userId: session.user.id,
        planId: selectedPlan.id,
        paymentMethod,
        voucherCode: appliedDiscount?.voucher.code ?? null,
      });
      setActiveOrder(order);
      setSearchParams({ plan: selectedPlan.id, orderId: order.id });
      await loadOrders();
      setInfoNotice(
        'Pesanan pembayaran dibuat dengan snapshot harga terkunci. Lanjutkan simulasi konfirmasi pembayaran di bawah.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat pesanan.');
    } finally {
      setBusy(false);
    }
  };

  const handleMethodChange = async (method: PaymentMethodType) => {
    setPaymentMethod(method);
    if (
      activeOrder &&
      session?.user.id &&
      (activeOrder.status === 'ORDER_CREATED' ||
        activeOrder.status === 'AWAITING_PAYMENT')
    ) {
      try {
        const updated = await services.checkout.updateOrderMethod(
          activeOrder.id,
          session.user.id,
          method
        );
        setActiveOrder(updated);
      } catch {
        // Ignore if status changed
      }
    }
  };

  const handleUserClaimPaid = async () => {
    if (!activeOrder || !session?.user.id || busy) return;
    setError(null);
    setBusy(true);
    try {
      const updated = await services.checkout.submitUserPaymentClaim(
        activeOrder.id,
        session.user.id
      );
      setActiveOrder(updated);
      await loadOrders();
      setInfoNotice(
        'Klaim pembayaran dicatat (PENDING_VERIFICATION). VIP belum aktif sebelum verifikasi resmi dari adapter penyedia pembayaran.'
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal mengirim konfirmasi pembayaran.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSimulateOutcome = async (
    outcome: Extract<
      CheckoutOrderStatus,
      'PAID' | 'FAILED' | 'EXPIRED' | 'CANCELLED'
    >
  ) => {
    if (!activeOrder || !session?.user.id || busy) return;
    setError(null);
    setBusy(true);
    try {
      const res = await services.checkout.simulateProviderVerification(
        activeOrder.id,
        session.user.id,
        outcome
      );
      setActiveOrder(res.order);
      await loadOrders();
      await refreshMembership();
      setInfoNotice(
        outcome === 'PAID'
          ? 'Simulasi verifikasi penyedia berhasil: Status order menjadi PAID dan keanggotaan VIP telah diperbarui.'
          : `Simulasi hasil pembayaran diperbarui menjadi ${outcome}. VIP tidak diaktifkan.`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal memproses simulasi verifikasi.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleStartNewCheckout = () => {
    setActiveOrder(null);
    setError(null);
    setInfoNotice(null);
    setSearchParams({ plan: planParam });
  };

  // Summary values: use frozen order snapshot if order already created, else live plan preview
  const summaryPlanName = activeOrder
    ? activeOrder.planNameSnapshot
    : selectedPlan?.name ?? 'Paket Tidak Ditemukan';
  const summaryDurationMonths = activeOrder
    ? activeOrder.durationMonthsSnapshot
    : selectedPlan?.durationMonths ?? 1;
  const summaryBasePrice = activeOrder
    ? activeOrder.priceSnapshotIdr
    : selectedPlan?.priceIdr ?? null;
  const summaryDiscount = activeOrder
    ? activeOrder.discountSnapshotIdr
    : appliedDiscount?.discountAmountIdr ?? 0;
  const summaryVoucherCode = activeOrder
    ? activeOrder.appliedVoucherCode
    : appliedDiscount?.voucher.code ?? null;
  const summaryPayable = activeOrder
    ? activeOrder.payableAmountIdr
    : summaryBasePrice !== null
      ? Math.max(0, summaryBasePrice - summaryDiscount)
      : null;

  const canCreateOrder = Boolean(
    !activeOrder &&
      selectedPlan &&
      selectedPlan.active &&
      selectedPlan.priceIdr !== null &&
      selectedPlan.priceIdr > 0
  );

  const statusMeta = activeOrder ? orderStatusLabel(activeOrder.status) : null;

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            to="/membership"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#C8D8E8] bg-white/80 text-[#355674] hover:bg-white"
            aria-label="Kembali ke paket VIP"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#223042]">
              Checkout Keanggotaan VIP
            </h1>
            <p className="text-xs text-[#617287]">
              Batasan Adapter Pembayaran · Mode Demonstrasi Tanpa Gateway Uang Asli
            </p>
          </div>
        </div>
        <DemoBadge label="CHECKOUT DEMO" />
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-[#C85D68]/35 bg-[#C85D68]/10 px-4 py-3 text-sm text-[#6F262E]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {infoNotice && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-[#4A7296]/30 bg-[#DCE9F5]/75 px-4 py-3 text-sm text-[#223042]"
        >
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#4A7296]" aria-hidden="true" />
          <span>{infoNotice}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left / Main Section */}
        <div className="lg:col-span-7 space-y-5">
          {/* Selected Plan */}
          <GlassPanel className="p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#223042]">
                Paket Dipilih
              </h2>
              {!activeOrder && (
                <Link
                  to="/membership"
                  className="text-xs font-semibold text-[#4A7296] hover:underline"
                >
                  Ganti Paket
                </Link>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#C8D8E8]/80 bg-white/75 px-4 py-3">
              <div>
                <p className="text-sm font-bold text-[#223042]">
                  {summaryPlanName}
                </p>
                <p className="text-xs text-[#617287]">
                  {formatPlanDurationLabel(summaryDurationMonths)}
                </p>
              </div>
              <p className="text-base font-bold text-[#223042] tabular-nums">
                {summaryBasePrice !== null
                  ? formatIdr(summaryBasePrice)
                  : 'Harga belum dikonfigurasi'}
              </p>
            </div>
          </GlassPanel>

          {/* Voucher Entry (before order creation) */}
          {!activeOrder && (
            <VoucherRedeemWidget
              selectedPlanId={planParam}
              initialCode={voucherParam}
              onDiscountApplied={(res) => setAppliedDiscount(res)}
            />
          )}

          {/* Payment Method Area */}
          <GlassPanel className="p-5 space-y-3">
            <h2 className="text-base font-bold text-[#223042]">
              Metode Pembayaran
            </h2>
            <div className="space-y-2.5">
              {PAYMENT_METHODS.map((method) => {
                const Icon = method.icon;
                const active =
                  (activeOrder ? activeOrder.paymentMethod : paymentMethod) ===
                  method.id;
                const locked = Boolean(
                  activeOrder &&
                    activeOrder.status !== 'ORDER_CREATED' &&
                    activeOrder.status !== 'AWAITING_PAYMENT'
                );
                return (
                  <button
                    key={method.id}
                    type="button"
                    disabled={locked}
                    onClick={() => void handleMethodChange(method.id)}
                    className={cn(
                      'flex w-full items-start gap-3 rounded-xl border px-4 py-3 text-left transition-colors',
                      active
                        ? 'border-[#2B82A6] bg-white/95 ring-1 ring-[#2B82A6]/25'
                        : 'border-[#C8D8E8]/80 bg-white/65 hover:bg-white/90',
                      locked && 'cursor-not-allowed opacity-70'
                    )}
                  >
                    <Icon
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#4A7296]"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="text-sm font-semibold text-[#223042]">
                        {method.label}
                      </p>
                      <p className="text-xs text-[#617287]">{method.desc}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </GlassPanel>

          {/* Order & Payment Instructions / State Machine */}
          <GlassPanel strong className="p-5 space-y-4">
            {!activeOrder ? (
              <div className="space-y-3">
                <h2 className="text-base font-bold text-[#223042]">
                  Konfirmasi Pembuatan Pesanan
                </h2>
                <p className="text-xs text-[#4E6178]">
                  Pesanan dibuat dengan mengunci harga paket dan diskon voucher saat ini (price snapshot). Perubahan harga di Headquarter setelah pesanan dibuat tidak akan mengubah total tagihan pesanan ini.
                </p>
                <button
                  type="button"
                  disabled={!canCreateOrder || busy}
                  onClick={() => void handleCreateOrder()}
                  className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[#4A7296] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#355674] disabled:opacity-50"
                >
                  {busy ? 'Membuat Pesanan...' : 'Buat Pesanan Pembayaran'}
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs text-[#617287]">ID Pesanan</p>
                    <p className="font-mono text-sm font-bold text-[#223042]">
                      {activeOrder.id}
                    </p>
                  </div>
                  {statusMeta && (
                    <span
                      className={cn(
                        'rounded-lg border px-2.5 py-1 text-xs font-semibold',
                        statusMeta.tone
                      )}
                    >
                      {statusMeta.label}
                    </span>
                  )}
                </div>

                {(activeOrder.status === 'ORDER_CREATED' ||
                  activeOrder.status === 'AWAITING_PAYMENT') && (
                  <div className="space-y-3 rounded-xl border border-[#C8D8E8]/80 bg-white/80 p-4 text-xs text-[#355674]">
                    <p className="font-semibold text-[#223042]">
                      Instruksi Pembayaran ({activeOrder.paymentProvider})
                    </p>
                    <p>
                      Referensi Adapter Demo:{' '}
                      <span className="font-mono font-bold text-[#223042]">
                        {activeOrder.providerReference}
                      </span>
                    </p>
                    <p className="tabular-nums">
                      Batas waktu pesanan:{' '}
                      <span className="font-semibold">
                        {formatDateTimeWib(activeOrder.expiresAt)}
                      </span>
                    </p>
                    <p className="text-[#617287]">
                      Catatan keamanan: Mengklik tombol &ldquo;Saya Sudah Bayar&rdquo; hanya menandai pesanan sebagai Menunggu Verifikasi dan tidak langsung mengaktifkan VIP.
                    </p>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleUserClaimPaid()}
                      className="inline-flex min-h-[40px] items-center rounded-xl bg-[#4A7296] px-4 py-2 text-xs font-semibold text-white hover:bg-[#355674] disabled:opacity-60"
                    >
                      Saya Sudah Bayar (Ajukan Verifikasi)
                    </button>
                  </div>
                )}

                {activeOrder.status === 'PENDING_VERIFICATION' && (
                  <div className="rounded-xl border border-[#4A7296]/35 bg-[#DCE9F5]/75 p-4 text-xs text-[#223042] space-y-1.5">
                    <div className="flex items-center gap-2 font-bold">
                      <Clock className="h-4 w-4 text-[#4A7296]" aria-hidden="true" />
                      <span>Menunggu Verifikasi Penyedia Pembayaran</span>
                    </div>
                    <p className="text-[#355674]">
                      Konfirmasi pengguna telah diterima. Pada sistem produksi, webhook penyedia pembayaran akan memverifikasi transaksi sebelum mengaktifkan keanggotaan VIP.
                    </p>
                  </div>
                )}

                {activeOrder.status === 'PAID' && (
                  <div className="rounded-xl border border-[#13856E]/35 bg-[#13856E]/10 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-[#0F5E4E]">
                        <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                        <p className="text-sm font-bold">
                          Pembayaran Terverifikasi &amp; VIP Aktif
                        </p>
                      </div>
                      {isVipActive && <VipBadge />}
                    </div>
                    <p className="text-xs text-[#0F5E4E] tabular-nums">
                      Akses VIP berlaku hingga:{' '}
                      <span className="font-mono font-bold">
                        {formatDateTimeWib(entitlement?.vipExpiresAt ?? '')}
                      </span>
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => navigate('/home')}
                        className="rounded-lg bg-[#13856E] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0F6956]"
                      >
                        Mulai Riset Saham
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate('/account')}
                        className="rounded-lg border border-[#C8D8E8] bg-white px-3.5 py-2 text-xs font-semibold text-[#223042]"
                      >
                        Lihat Profil
                      </button>
                    </div>
                  </div>
                )}

                {(activeOrder.status === 'FAILED' ||
                  activeOrder.status === 'EXPIRED' ||
                  activeOrder.status === 'CANCELLED') && (
                  <div className="rounded-xl border border-[#C85D68]/35 bg-[#C85D68]/10 p-4 space-y-3">
                    <div className="flex items-center gap-2 text-[#6F262E]">
                      <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <p className="text-sm font-bold">
                        {activeOrder.status === 'FAILED'
                          ? 'Pembayaran Gagal'
                          : activeOrder.status === 'EXPIRED'
                            ? 'Pesanan Kedaluwarsa'
                            : 'Pesanan Dibatalkan'}
                      </p>
                    </div>
                    <p className="text-xs text-[#6F262E]">
                      Keanggotaan VIP tidak diaktifkan. Silakan buat pesanan baru untuk mencoba lagi.
                    </p>
                    <button
                      type="button"
                      onClick={handleStartNewCheckout}
                      className="rounded-lg bg-[#4A7296] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#355674]"
                    >
                      Buat Pesanan Baru
                    </button>
                  </div>
                )}

                {/* Clearly labeled DEMO payment provider callback simulator */}
                {(activeOrder.status === 'ORDER_CREATED' ||
                  activeOrder.status === 'AWAITING_PAYMENT' ||
                  activeOrder.status === 'PENDING_VERIFICATION') && (
                  <div className="rounded-xl border border-dashed border-[#4A7296]/45 bg-[#EDF4FA]/85 p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-bold text-[#223042]">
                        Simulasi Callback Penyedia Pembayaran (Khusus Mode Demo)
                      </p>
                      <DemoBadge label="WEBHOOK SIMULASI" />
                    </div>
                    <p className="text-[11px] text-[#4E6178]">
                      Di lingkungan produksi, hanya webhook/verifikasi server gateway pembayaran yang boleh menandai pesanan menjadi PAID. Gunakan kontrol uji di bawah untuk mensimulasikan respons provider:
                    </p>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSimulateOutcome('PAID')}
                        className="rounded-lg bg-[#13856E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0F6956] disabled:opacity-50"
                      >
                        Simulasi Pembayaran Berhasil (PAID)
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSimulateOutcome('FAILED')}
                        className="rounded-lg border border-[#C85D68]/40 bg-white px-3 py-1.5 text-xs font-semibold text-[#9B3B45] hover:bg-[#C85D68]/10 disabled:opacity-50"
                      >
                        Simulasi Gagal
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSimulateOutcome('EXPIRED')}
                        className="rounded-lg border border-[#C8D8E8] bg-white px-3 py-1.5 text-xs font-semibold text-[#355674] hover:bg-[#DCE9F5]/40 disabled:opacity-50"
                      >
                        Simulasi Kedaluwarsa
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSimulateOutcome('CANCELLED')}
                        className="rounded-lg border border-[#C8D8E8] bg-white px-3 py-1.5 text-xs font-semibold text-[#617287] hover:bg-[#DCE9F5]/40 disabled:opacity-50"
                      >
                        Batalkan Pesanan
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </GlassPanel>
        </div>

        {/* Right / Summary Section */}
        <div className="lg:col-span-5 space-y-5">
          <GlassPanel strong className="p-5 sm:p-6 space-y-4">
            <h2 className="text-base font-bold text-[#223042]">
              Ringkasan Tagihan
            </h2>

            <dl className="divide-y divide-[#C8D8E8]/60 text-sm">
              <div className="flex justify-between gap-2 py-2.5">
                <dt className="text-[#617287]">Harga Paket</dt>
                <dd className="font-medium text-[#223042] tabular-nums">
                  {summaryBasePrice !== null ? formatIdr(summaryBasePrice) : '—'}
                </dd>
              </div>
              <div className="flex justify-between gap-2 py-2.5">
                <dt className="text-[#617287]">
                  Diskon{summaryVoucherCode ? ` (${summaryVoucherCode})` : ''}
                </dt>
                <dd
                  className={cn(
                    'tabular-nums',
                    summaryDiscount > 0
                      ? 'font-semibold text-[#13856E]'
                      : 'text-[#617287]'
                  )}
                >
                  {summaryDiscount > 0 ? `-${formatIdr(summaryDiscount)}` : 'Rp 0'}
                </dd>
              </div>
              <div className="flex justify-between gap-2 py-2.5">
                <dt className="text-[#617287]">Durasi Keanggotaan</dt>
                <dd className="font-medium text-[#223042]">
                  {formatPlanDurationLabel(summaryDurationMonths)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2 pt-3">
                <dt className="font-bold text-[#223042]">Total Pembayaran</dt>
                <dd className="text-xl font-bold text-[#223042] tabular-nums">
                  {summaryPayable !== null ? formatIdr(summaryPayable) : '—'}
                </dd>
              </div>
            </dl>

            <div className="rounded-xl border border-[#C8D8E8]/75 bg-white/65 p-3.5 text-xs text-[#4E6178] space-y-1.5">
              <p className="font-semibold text-[#223042]">Ketentuan Aktivasi</p>
              <p>
                Tidak ada biaya tersembunyi. Jika Trial atau VIP Anda masih aktif, sisa waktu yang ada tetap ditambahkan sesuai aturan perpanjangan kalender DESCHART.
              </p>
            </div>
          </GlassPanel>

          <RiskDisclaimerBox title="Keamanan Data Pembayaran">
            DESCHART tidak menyimpan nomor kartu atau kredensial pembayaran di frontend. Integrasi gateway pembayaran nyata akan ditempatkan di backend server-side.
          </RiskDisclaimerBox>
        </div>
      </div>

      {/* Recent User Orders */}
      {userOrders.length > 0 && (
        <GlassPanel className="p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#223042]">
            Riwayat Pesanan Akun Ini
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#C8D8E8]/70 text-[#617287]">
                  <th className="py-2 pr-3 font-semibold">Order ID</th>
                  <th className="py-2 pr-3 font-semibold">Paket</th>
                  <th className="py-2 pr-3 font-semibold">Tagihan Snapshot</th>
                  <th className="py-2 pr-3 font-semibold">Status</th>
                  <th className="py-2 font-semibold">Tanggal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#C8D8E8]/45">
                {userOrders.map((ord) => {
                  const st = orderStatusLabel(ord.status);
                  return (
                    <tr key={ord.id} className="hover:bg-white/40">
                      <td className="py-2.5 pr-3 font-mono font-semibold text-[#223042]">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveOrder(ord);
                            setSearchParams({ plan: ord.planId, orderId: ord.id });
                          }}
                          className="text-[#4A7296] hover:underline"
                        >
                          {ord.id}
                        </button>
                      </td>
                      <td className="py-2.5 pr-3 text-[#223042]">
                        {ord.planNameSnapshot}
                        {ord.appliedVoucherCode ? ` · ${ord.appliedVoucherCode}` : ''}
                      </td>
                      <td className="py-2.5 pr-3 font-semibold text-[#223042] tabular-nums">
                        {formatIdr(ord.payableAmountIdr)}
                      </td>
                      <td className="py-2.5 pr-3">
                        <span
                          className={cn(
                            'inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold',
                            st.tone
                          )}
                        >
                          {st.label}
                        </span>
                      </td>
                      <td className="py-2.5 font-mono text-[#617287] tabular-nums">
                        {formatDateTimeWib(ord.createdAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </GlassPanel>
      )}
    </div>
  );
}
