import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Ticket } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useMembership } from '../../context/MembershipContext';
import { formatDateTimeWib, formatIdr } from '../../lib/formatters';
import { services } from '../../services';
import type { VoucherValidationResult } from '../../types/domain';
import { DemoBadge } from '../glass/GlassPrimitives';

export function VoucherRedeemWidget({
  selectedPlanId = null,
  initialCode = '',
  onDiscountApplied,
  onFreeVipRedeemed,
  compact = false,
}: {
  selectedPlanId?: string | null;
  initialCode?: string;
  onDiscountApplied?: (
    result: Extract<VoucherValidationResult, { valid: true; kind: 'DISCOUNT' }>
  ) => void;
  onFreeVipRedeemed?: () => void;
  compact?: boolean;
}) {
  const { session } = useAuth();
  const { refreshMembership } = useMembership();
  const navigate = useNavigate();

  const [code, setCode] = useState(initialCode);
  const [validating, setValidating] = useState(false);
  const [redeeming, setRedeeming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingFreeConfirm, setPendingFreeConfirm] = useState<
    Extract<VoucherValidationResult, { valid: true; kind: 'FREE_VIP' }> | null
  >(null);
  const [validatedDiscount, setValidatedDiscount] = useState<
    Extract<VoucherValidationResult, { valid: true; kind: 'DISCOUNT' }> | null
  >(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleValidate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session?.user.id || validating || redeeming) return;
    setError(null);
    setSuccessMsg(null);
    setPendingFreeConfirm(null);
    setValidatedDiscount(null);
    setValidating(true);

    try {
      const res = await services.vouchers.validateVoucher({
        userId: session.user.id,
        code,
        planId: selectedPlanId,
      });
      if (!res.valid) {
        setError(res.message);
        return;
      }
      if (res.kind === 'FREE_VIP') {
        setPendingFreeConfirm(res);
      } else {
        setValidatedDiscount(res);
        if (selectedPlanId && onDiscountApplied) {
          onDiscountApplied(res);
        }
      }
    } catch {
      setError('Voucher sementara tidak dapat diverifikasi.');
    } finally {
      setValidating(false);
    }
  };

  const handleConfirmFreeVip = async () => {
    if (!session?.user.id || !pendingFreeConfirm || redeeming) return;
    setError(null);
    setRedeeming(true);
    try {
      const res = await services.vouchers.redeemFreeVipVoucher({
        userId: session.user.id,
        code: pendingFreeConfirm.voucher.code,
      });
      await refreshMembership();
      setPendingFreeConfirm(null);
      setCode('');
      setSuccessMsg(
        `${res.message} Berlaku hingga ${formatDateTimeWib(res.entitlement.vipExpiresAt ?? '')}.`
      );
      if (onFreeVipRedeemed) onFreeVipRedeemed();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal menukar voucher VIP gratis.'
      );
    } finally {
      setRedeeming(false);
    }
  };

  return (
    <div
      className={
        compact
          ? 'rounded-xl border border-[#C8D8E8]/80 bg-white/70 p-4'
          : 'rounded-2xl glass-panel p-5 sm:p-6'
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Ticket className="h-4 w-4 text-[#4A7296]" aria-hidden="true" />
          <h3 className="text-sm font-bold text-[#223042]">Punya Voucher?</h3>
        </div>
        <DemoBadge label="VOUCHER DEMO" />
      </div>
      <p className="mt-1 text-xs text-[#617287]">
        Masukkan kode voucher diskon pembelian atau voucher VIP gratis.
      </p>

      <form
        onSubmit={handleValidate}
        className="mt-3 flex flex-col gap-2 sm:flex-row"
      >
        <input
          type="text"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder="Masukkan kode voucher"
          aria-label="Masukkan kode voucher"
          className="glass-input flex-1 rounded-xl px-3.5 py-2 text-sm font-mono uppercase text-[#223042]"
          disabled={validating || redeeming}
        />
        <button
          type="submit"
          disabled={validating || redeeming || !code.trim()}
          className="inline-flex min-h-[40px] items-center justify-center rounded-xl bg-[#4A7296] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#355674] disabled:opacity-55 whitespace-nowrap shrink-0"
        >
          {validating ? 'Memeriksa...' : 'Gunakan Voucher'}
        </button>
      </form>

      {error && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-xl border border-[#C85D68]/35 bg-[#C85D68]/10 px-3 py-2.5 text-xs text-[#6F262E]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div
          role="status"
          className="mt-3 flex items-start gap-2 rounded-xl border border-[#13856E]/35 bg-[#13856E]/10 px-3 py-2.5 text-xs text-[#0F5E4E]"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{successMsg}</span>
        </div>
      )}

      {validatedDiscount && (
        <div className="mt-3 rounded-xl border border-[#4A7296]/30 bg-[#DCE9F5]/65 p-3.5 text-xs text-[#223042] space-y-2">
          <p className="font-semibold">{validatedDiscount.message}</p>
          {selectedPlanId ? (
            <div className="grid grid-cols-3 gap-2 pt-1 tabular-nums">
              <div>
                <span className="block text-[11px] text-[#617287]">Diskon</span>
                <span className="font-semibold text-[#13856E]">
                  -{formatIdr(validatedDiscount.discountAmountIdr)}
                </span>
              </div>
              <div className="col-span-2">
                <span className="block text-[11px] text-[#617287]">
                  Total Setelah Diskon
                </span>
                <span className="font-bold text-[#223042]">
                  {formatIdr(validatedDiscount.finalPayableIdr)}
                </span>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() =>
                navigate(
                  `/membership?voucher=${encodeURIComponent(validatedDiscount.voucher.code)}`
                )
              }
              className="inline-flex items-center rounded-lg bg-[#4A7296] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#355674]"
            >
              Pilih Paket VIP dengan Voucher Ini
            </button>
          )}
        </div>
      )}

      {pendingFreeConfirm && (
        <div
          role="alertdialog"
          aria-label="Konfirmasi penukaran voucher VIP gratis"
          className="mt-3 rounded-xl border border-[#C69C43]/45 bg-[#FAF1DA]/75 p-4 text-xs text-[#4C350B] space-y-3"
        >
          <div>
            <p className="font-bold text-sm text-[#223042]">
              Konfirmasi Penukaran Voucher VIP Gratis
            </p>
            <p className="mt-1">
              Kode <span className="font-mono font-bold">{pendingFreeConfirm.voucher.code}</span>{' '}
              memberikan akses <span className="font-semibold">DESCHART VIP</span> selama{' '}
              <span className="font-semibold">
                {pendingFreeConfirm.durationMonths === 12
                  ? '1 Tahun (12 bulan kalender)'
                  : `${pendingFreeConfirm.durationMonths} Bulan kalender`}
              </span>
              .
            </p>
            <p className="mt-1 tabular-nums">
              Perkiraan masa berlaku baru:{' '}
              <span className="font-semibold">
                {formatDateTimeWib(pendingFreeConfirm.projectedVipExpiresAt)}
              </span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={redeeming}
              onClick={handleConfirmFreeVip}
              className="inline-flex min-h-[36px] items-center rounded-lg bg-[#4A7296] px-3.5 py-1.5 font-semibold text-white hover:bg-[#355674] disabled:opacity-60"
            >
              {redeeming ? 'Mengaktifkan...' : 'Konfirmasi & Aktifkan VIP'}
            </button>
            <button
              type="button"
              disabled={redeeming}
              onClick={() => setPendingFreeConfirm(null)}
              className="inline-flex min-h-[36px] items-center rounded-lg border border-[#C8D8E8] bg-white px-3 py-1.5 font-semibold text-[#355674]"
            >
              Batal
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
