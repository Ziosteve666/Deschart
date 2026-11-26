import { useState } from 'react';
import {
  Activity,
  Banknote,
  Crown,
  FileSpreadsheet,
  LayoutDashboard,
  ShieldCheck,
  Ticket,
  Users,
} from 'lucide-react';
import { DemoBadge, RiskDisclaimerBox } from '../../components/glass/GlassPrimitives';
import { cn } from '../../lib/formatters';
import { HqAuditLogTab } from './HqAuditLogTab';
import { HqDiscountVouchersTab } from './HqDiscountVouchersTab';
import { HqFreeVouchersTab } from './HqFreeVouchersTab';
import { HqOverviewTab } from './HqOverviewTab';
import { HqPaymentsTab } from './HqPaymentsTab';
import { HqPricingTab } from './HqPricingTab';
import { b4Enabled } from '../../services/b4/client';
import { HqRsiSettings } from './HqRsiSettings';
import { HqUsersTab } from './HqUsersTab';

type HqTab =
  | 'overview'
  | 'users'
  | 'pricing'
  | 'discount-vouchers'
  | 'free-vouchers'
  | 'payments'
  | 'audit';

const HQ_TABS: Array<{
  id: HqTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'users', label: 'Users & Memberships', icon: Users },
  { id: 'pricing', label: 'VIP Pricing', icon: Banknote },
  { id: 'discount-vouchers', label: 'Discount Vouchers', icon: Ticket },
  { id: 'free-vouchers', label: 'Free VIP Vouchers', icon: Crown },
  { id: 'payments', label: 'Payment Records', icon: FileSpreadsheet },
  { id: 'audit', label: 'Audit Log', icon: Activity },
];

export function HeadquarterPage() {
  return b4Enabled ? <HqRsiSettings /> : <DemoHeadquarterPage />;
}

function DemoHeadquarterPage() {
  const [activeTab, setActiveTab] = useState<HqTab>('overview');

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[#4A7296]/30 bg-white/80 text-[#355674]">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#223042]">
              Developer Headquarter
            </h1>
            <p className="mt-0.5 text-sm text-[#617287]">
              Panel administrasi keanggotaan VIP, konfigurasi harga paket, voucher, dan catatan audit.
            </p>
          </div>
        </div>
        <DemoBadge label="ADMIN PREVIEW · DEMO LOKAL" />
      </div>

      <RiskDisclaimerBox title="Batasan Mode Demo Headquarter" variant="warning">
        Seluruh perubahan di Headquarter saat ini tersimpan di penyimpanan lokal browser untuk keperluan uji coba antarmuka. Produksi wajib menggunakan otorisasi admin server-side, Supabase RLS, serta audit log database yang tidak dapat diubah klien.
      </RiskDisclaimerBox>

      {/* Secondary Navigation */}
      <nav
        aria-label="Navigasi Headquarter"
        className="flex flex-wrap gap-1.5 rounded-2xl glass-panel p-2"
      >
        {HQ_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'inline-flex min-h-[40px] items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0',
                active
                  ? 'bg-[#355674] text-white shadow-xs'
                  : 'text-[#355674] hover:bg-white/75 hover:text-[#223042]'
              )}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Active Module */}
      {activeTab === 'overview' && <HqOverviewTab />}
      {activeTab === 'users' && <HqUsersTab />}
      {activeTab === 'pricing' && <HqPricingTab />}
      {activeTab === 'discount-vouchers' && <HqDiscountVouchersTab />}
      {activeTab === 'free-vouchers' && <HqFreeVouchersTab />}
      {activeTab === 'payments' && <HqPaymentsTab />}
      {activeTab === 'audit' && <HqAuditLogTab />}
    </div>
  );
}
