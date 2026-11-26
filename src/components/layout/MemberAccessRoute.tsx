import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Crown, Lock, ShieldAlert, Ticket } from 'lucide-react';
import { useMembership } from '../../context/MembershipContext';
import { DemoBadge, GlassPanel, RiskDisclaimerBox } from '../glass/GlassPrimitives';
import { b4Enabled } from '../../services/b4/client';
import { VoucherRedeemWidget } from '../voucher/VoucherRedeemWidget';

export function MemberAccessRoute({ children }: { children: React.ReactNode }) {
  const {
    hasMemberAccess,
    membershipState,
    loading,
    serviceError,
    refreshMembership,
  } = useMembership();
  const [showVoucherForm, setShowVoucherForm] = useState(false);

  if (loading && !hasMemberAccess && membershipState === 'MEMBERSHIP_UNAVAILABLE') {
    return (
      <GlassPanel className="mx-auto max-w-2xl p-8 text-center text-sm text-[#617287]">
        Memeriksa status keanggotaan DESCHART...
      </GlassPanel>
    );
  }

  if (hasMemberAccess) {
    return <>{children}</>;
  }

  const isOperationalBlock =
    membershipState === 'SUSPENDED' ||
    membershipState === 'DISABLED' ||
    membershipState === 'MEMBERSHIP_UNAVAILABLE';

  return (
    <div className="mx-auto max-w-2xl py-6">
      <GlassPanel strong className="p-6 sm:p-8 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-[#4A7296]/25 bg-[#DCE9F5]/80 text-[#355674]">
            {isOperationalBlock ? (
              <ShieldAlert className="h-5 w-5 text-[#C85D68]" aria-hidden="true" />
            ) : (
              <Lock className="h-5 w-5" aria-hidden="true" />
            )}
          </div>
          {!b4Enabled && <DemoBadge label="PROTEKSI AKSES" />}
        </div>

        {isOperationalBlock ? (
          <>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-[#223042]">
                {membershipState === 'SUSPENDED'
                  ? 'Akun Sedang Ditangguhkan'
                  : membershipState === 'DISABLED'
                    ? 'Akun Dinonaktifkan'
                    : 'Status Keanggotaan Tidak Tersedia'}
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-[#4E6178]">
                {membershipState === 'SUSPENDED'
                  ? 'Akun Anda berstatus ditangguhkan sehingga akses ke Screener, Trade Planner, Corporate Actions, dan Watchlist sementara dibekukan meskipun masih terdapat sisa durasi VIP.'
                  : membershipState === 'DISABLED'
                    ? 'Akun ini dinonaktifkan. Hubungi administrator untuk informasi pemulihan akun.'
                    : serviceError ||
                      'Layanan verifikasi keanggotaan sedang tidak dapat dijangkau. Demi keamanan, fitur riset tidak dibuka secara otomatis.'}
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link
                to="/account"
                className="inline-flex min-h-[42px] items-center rounded-xl bg-[#4A7296] px-4 py-2 text-sm font-semibold text-white hover:bg-[#355674]"
              >
                Lihat Status Akun
              </Link>
              {membershipState === 'MEMBERSHIP_UNAVAILABLE' && (
                <button
                  type="button"
                  onClick={() => void refreshMembership()}
                  className="inline-flex min-h-[42px] items-center rounded-xl border border-[#C8D8E8] bg-white px-4 py-2 text-sm font-semibold text-[#355674] hover:bg-[#DCE9F5]/40"
                >
                  Coba Muat Ulang
                </button>
              )}
            </div>
          </>
        ) : (
          <>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-[#223042]">
                {membershipState === 'FREE' ? 'Riset DESCHART' : 'Akses DESCHART Telah Berakhir'}
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-[#4E6178]">
                {membershipState === 'FREE' ? 'Mulai trial 72 jam dari halaman Keanggotaan untuk membuka ruang riset.' : b4Enabled ? 'Status akses riset dapat dilihat di halaman Keanggotaan.' : 'Aktifkan VIP untuk kembali menggunakan Screener, Trade Planner, Corporate Actions, Watchlist, dan fitur analisis lainnya. Data yang kamu simpan tetap tersedia setelah akses diaktifkan kembali.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Link
                to="/membership"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#4A7296] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#355674]"
              >
                <Crown className="h-4 w-4" aria-hidden="true" />
                <span>{b4Enabled ? 'Lihat Keanggotaan' : 'Lihat Paket VIP'}</span>
              </Link>
              {!b4Enabled && <button
                type="button"
                onClick={() => setShowVoucherForm((prev) => !prev)}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#4A7296]/35 bg-white/85 px-4 py-2.5 text-sm font-semibold text-[#355674] transition-colors hover:bg-white"
              >
                <Ticket className="h-4 w-4" aria-hidden="true" />
                <span>Masukkan Voucher</span>
              </button>}
            </div>

            {showVoucherForm && (
              <div className="pt-1">
                <VoucherRedeemWidget compact />
              </div>
            )}

            <RiskDisclaimerBox title="Data Tersimpan Tetap Aman">
              Watchlist saham, catatan analisis, dan garis/zona gambar chart yang sudah kamu buat tidak dihapus saat masa trial atau VIP berakhir. Anda tetap dapat mengakses halaman Profile, Settings, dan VIP Membership.
            </RiskDisclaimerBox>
          </>
        )}
      </GlassPanel>
    </div>
  );
}
