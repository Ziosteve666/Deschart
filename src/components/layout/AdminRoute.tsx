import React from 'react';
import { Link } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { b4Enabled } from '../../services/b4/client';
import { useMembership } from '../../context/MembershipContext';
import { GlassPanel, RiskDisclaimerBox } from '../glass/GlassPrimitives';

export function AdminRoute({ children }: { children: React.ReactNode }) {
  const { isDeveloperAdmin, loading } = useMembership();

  if (loading) {
    return (
      <GlassPanel className="mx-auto max-w-xl p-8 text-center text-sm text-[#617287]">
        Memverifikasi otorisasi Headquarter...
      </GlassPanel>
    );
  }

  if (!isDeveloperAdmin) {
    return (
      <div className="mx-auto max-w-xl py-8">
        <GlassPanel strong className="p-6 sm:p-8 space-y-4">
          <div className="inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-[#C85D68]/35 bg-[#C85D68]/10 text-[#9B3B45]">
            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[#223042]">
              Akses Ditolak — Headquarter Terbatas
            </h1>
            <p className="mt-1.5 text-sm text-[#4E6178]">
              Halaman <span className="font-mono">/headquarter</span> hanya dapat diakses oleh akun dengan peran administrator developer yang terverifikasi. Keanggotaan VIP reguler tidak memberikan akses ke area ini.
            </p>
          </div>
          {!b4Enabled && <RiskDisclaimerBox title="Catatan Arsitektur Keamanan" variant="warning">
            Pada versi prototype frontend ini, otorisasi diperiksa melalui peran sesi demo. Sebelum rilis produksi, seluruh endpoint admin dan tabel sensitif wajib dilindungi otorisasi server-side dan RLS Supabase.
          </RiskDisclaimerBox>}
          <div className="pt-1">
            <Link
              to="/home"
              className="inline-flex min-h-[40px] items-center rounded-xl bg-[#4A7296] px-4 py-2 text-sm font-semibold text-white hover:bg-[#355674]"
            >
              Kembali ke Workspace
            </Link>
          </div>
        </GlassPanel>
      </div>
    );
  }

  return <>{children}</>;
}
