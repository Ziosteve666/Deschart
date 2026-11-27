import { useState } from 'react';
import { Activity, Banknote, CalendarClock, Crown, FileSpreadsheet, LayoutDashboard, ShieldCheck, SlidersHorizontal, Ticket, Users } from 'lucide-react';
import { HqRsiSettings } from './HqRsiSettings';
import { HqUsers } from './live/HqUsers';
import { HqAudit, HqOverview, HqPayments } from './live/HqRecords';
import { HqPlans, HqVouchers } from './live/HqCatalog';
import { HqOperations } from './live/HqOperations';

const tabs = [
  { id: 'overview', label: 'Ringkasan', icon: LayoutDashboard },
  { id: 'users', label: 'Pengguna & Keanggotaan', icon: Users },
  { id: 'pricing', label: 'Harga VIP', icon: Banknote },
  { id: 'discount', label: 'Voucher Diskon', icon: Ticket },
  { id: 'free', label: 'Voucher VIP Gratis', icon: Crown },
  { id: 'payments', label: 'Pembayaran', icon: FileSpreadsheet },
  { id: 'audit', label: 'Log Audit', icon: Activity },
  { id: 'rsi', label: 'Pengaturan RSI', icon: SlidersHorizontal },
  { id: 'operations', label: 'Scan & Data', icon: CalendarClock },
] as const;
type Tab = (typeof tabs)[number]['id'];

export function LiveHeadquarter() {
  const [tab, setTab] = useState<Tab>('overview');
  return <div className="mx-auto max-w-6xl space-y-5 text-[#223042]">
    <header className="flex items-center gap-3">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl border border-[#4a7296]/30 bg-white/80 text-[#355674]">
        <ShieldCheck className="h-5 w-5" aria-hidden="true" />
      </span>
      <h1 className="text-2xl font-bold tracking-tight">Developer Headquarter</h1>
    </header>
    <nav aria-label="Navigasi Headquarter" className="glass-panel flex flex-wrap gap-1.5 rounded-2xl p-2">
      {tabs.map(({ id, label, icon: Icon }) => <button key={id} type="button"
        aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}
        className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold ${tab === id ? 'bg-[#355674] text-white' : 'text-[#355674] hover:bg-white/80'}`}>
        <Icon className="h-4 w-4" aria-hidden="true" />{label}
      </button>)}
    </nav>
    {tab === 'overview' && <HqOverview />}
    {tab === 'users' && <HqUsers />}
    {tab === 'pricing' && <HqPlans />}
    {tab === 'discount' && <HqVouchers key="discount" kind="discount" />}
    {tab === 'free' && <HqVouchers key="free" kind="free" />}
    {tab === 'payments' && <HqPayments />}
    {tab === 'audit' && <HqAudit />}
    {tab === 'rsi' && <HqRsiSettings />}
    {tab === 'operations' && <HqOperations />}
  </div>;
}
