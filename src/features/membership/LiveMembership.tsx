import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Crown } from 'lucide-react';
import { GlassPanel } from '../../components/glass/GlassPrimitives';
import { useMembership } from '../../context/MembershipContext';
import { formatDateTimeWib, formatIdr } from '../../lib/formatters';
import { formatRemainingDurationId } from '../../lib/membership';
import { claimTrial } from '../../services/b4/membership';
import { membershipLabels, paymentLabels, request, type Catalog, type Order } from '../../services/b7/client';
import { useApi } from '../../services/b7/useApi';

export const primary = 'inline-flex min-h-11 items-center justify-center rounded-xl bg-[#355674] px-4 py-2 text-sm font-semibold text-white hover:bg-[#29465f] disabled:opacity-50';
export const secondary = 'inline-flex min-h-11 items-center justify-center rounded-xl border border-[#4a7296]/35 bg-white/70 px-4 py-2 text-sm font-semibold text-[#355674] hover:bg-white disabled:opacity-50';
export const inputClass = 'glass-input min-h-11 w-full px-3 py-2 text-sm text-[#223042]';
const panel = 'space-y-4 p-4 sm:p-6';

export function Feedback({ error, status }: { error?: string; status?: string }) {
  return <>
    {error && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-900">{error}</p>}
    {status && <p role="status" className="text-sm font-medium text-[#275e50]">{status}</p>}
  </>;
}

export function LiveMembership() {
  const { membershipState, entitlement, refreshMembership, loading, serviceError } = useMembership();
  const [params] = useSearchParams();
  const catalog = useApi<Catalog>('/catalog');
  const orders = useApi<Order[]>('/orders');
  const [voucher, setVoucher] = useState(params.get('voucher') ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const expiry = membershipState === 'VIP_ACTIVE' ? entitlement?.vipExpiresAt : entitlement?.trialExpiresAt;
  const eligible = !['SUSPENDED', 'DISABLED', 'MEMBERSHIP_UNAVAILABLE', 'OWNER_ACTIVE'].includes(membershipState);

  async function change(kind: 'trial' | 'voucher') {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      if (kind === 'trial') await claimTrial();
      else {
        await request('/redeem', { method: 'POST', body: { code: voucher.trim().toUpperCase() } });
        setVoucher('');
        setStatus('Voucher VIP berhasil ditukarkan.');
      }
      await refreshMembership();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Permintaan belum dapat diselesaikan.');
    } finally {
      setBusy(false);
    }
  }

  function redeem(event: FormEvent) {
    event.preventDefault();
    if (!busy && voucher.trim()) void change('voucher');
  }

  return <div className="mx-auto max-w-5xl space-y-5 text-[#223042]">
    <header className="space-y-1">
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Keanggotaan DESCHART</h1>
      <p className="text-sm text-[#4E6178]">Kelola akses riset dan riwayat pembayaran Anda.</p>
    </header>
    <GlassPanel strong className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Crown className="h-6 w-6 text-[#8A6118]" aria-hidden="true" />
          <div>
            <h2 className="text-xs font-medium text-[#617287]">Status keanggotaan</h2>
            <p className="font-semibold">{loading ? 'Memverifikasi keanggotaan…' : membershipLabels[membershipState]}</p>
          </div>
        </div>
        {membershipState === 'FREE' && <button type="button" className={primary} disabled={busy} onClick={() => void change('trial')}>Mulai Trial 72 Jam</button>}
      </div>
      {expiry && ['VIP_ACTIVE', 'TRIAL_ACTIVE'].includes(membershipState) &&
        <p className="text-sm text-[#355674]">Berakhir {formatDateTimeWib(expiry)} · Sisa {formatRemainingDurationId(expiry)}</p>}
      {serviceError && <button type="button" className={secondary} onClick={() => void refreshMembership()}>Periksa ulang keanggotaan</button>}
      <Feedback error={serviceError ?? error} status={status} />
    </GlassPanel>

    <GlassPanel className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Paket VIP</h2>
        {catalog.data && <span className="text-xs font-semibold text-[#355674]">{catalog.data.mode === 'SANDBOX' ? 'Midtrans Sandbox' : 'Pembayaran nonaktif'}</span>}
      </div>
      {catalog.loading && <p role="status" className="text-sm">Memuat paket VIP…</p>}
      {catalog.error && <><Feedback error={catalog.error} /><button type="button" className={secondary} onClick={catalog.reload}>Muat ulang paket</button></>}
      {catalog.data?.payment_notice && <p className="text-sm text-[#4e6178]">{catalog.data.payment_notice}</p>}
      {catalog.data && catalog.data.plans.length === 0 && <p className="text-sm text-[#4e6178]">Belum ada paket VIP yang tersedia.</p>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {catalog.data?.plans.map(plan => <div key={plan.id} className="space-y-2 rounded-xl border border-[#4a7296]/20 bg-white/70 p-4">
          <h3 className="break-words text-sm font-semibold">{plan.name}</h3>
          <p className="text-xl font-bold tabular-nums">{formatIdr(plan.price)}</p>
          <p className="text-sm text-[#4e6178]">{plan.duration} bulan</p>
          {eligible && catalog.data?.mode === 'SANDBOX' && <Link className={secondary} to={`/membership/checkout?plan=${plan.id}`}>Pilih paket</Link>}
        </div>)}
      </div>
      <p className="text-sm text-[#4e6178]">VIP aktif diperpanjang dari tanggal berakhirnya dengan bulan kalender. Sisa Trial aktif ditambahkan saat aktivasi VIP. Watchlist dan catatan tetap tersimpan setelah akses berakhir.</p>
    </GlassPanel>

    {eligible && <GlassPanel className={panel}>
      <h2 className="text-lg font-semibold">Voucher VIP gratis</h2>
      <form onSubmit={redeem} className="flex flex-wrap items-end gap-3">
        <label className="grid flex-1 gap-1 text-sm font-medium">Kode voucher
          <input className={inputClass} value={voucher} maxLength={32} onChange={event => setVoucher(event.target.value)} required autoComplete="off" />
        </label>
        <button className={primary} disabled={busy}>{busy ? 'Memproses…' : 'Tukarkan voucher'}</button>
      </form>
    </GlassPanel>}

    <GlassPanel className={panel}>
      <h2 className="text-lg font-semibold">Pembayaran Anda</h2>
      {orders.loading && <p role="status" className="text-sm">Memuat riwayat pembayaran…</p>}
      {orders.error && <><Feedback error={orders.error} /><button type="button" className={secondary} onClick={orders.reload}>Muat ulang riwayat</button></>}
      {orders.data?.length === 0 && <p className="text-sm text-[#4E6178]">Belum ada pembayaran.</p>}
      <ul className="divide-y divide-[#4a7296]/20">{orders.data?.map(order => <li key={order.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
        <div className="min-w-0"><p className="break-words font-semibold">{order.plan_name} · {formatIdr(order.gross)}</p>
          <p className="text-[#4E6178]">{paymentLabels[order.status]} · Sandbox · {formatDateTimeWib(order.created_at)}</p></div>
        <Link className="font-semibold text-[#355674] underline" to={`/membership/checkout?order=${order.id}`}>Lihat transaksi</Link>
      </li>)}</ul>
    </GlassPanel>
  </div>;
}
