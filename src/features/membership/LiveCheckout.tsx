import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { GlassPanel } from '../../components/glass/GlassPrimitives';
import { useMembership } from '../../context/MembershipContext';
import { formatDateTimeWib, formatIdr } from '../../lib/formatters';
import { paymentLabels, request, type Catalog, type Order, type Quote } from '../../services/b7/client';
import { useApi } from '../../services/b7/useApi';
import { Feedback, inputClass, primary, secondary } from './LiveMembership';

function Billing({ bill }: { bill: Quote }) {
  return <dl className="grid grid-cols-[1fr_auto] gap-2 rounded-xl bg-[#DCE9F5]/60 p-4 text-sm">
    <dt>Paket</dt><dd className="text-right font-semibold">{bill.plan_name} · {bill.duration} bulan</dd>
    <dt>Harga</dt><dd className="text-right tabular-nums">{formatIdr(bill.base_price)}</dd>
    <dt>Diskon</dt><dd className="text-right tabular-nums">{formatIdr(bill.discount)}</dd>
    <dt className="font-semibold">Total</dt><dd className="text-right font-bold tabular-nums">{formatIdr(bill.gross)}</dd>
  </dl>;
}

function Transaction({ id }: { id: string }) {
  const order = useApi<Order>(`/orders/${id}`);
  const [updated, setUpdated] = useState<Order>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const { refreshMembership } = useMembership();
  const row = updated ?? order.data;
  async function reconcile(action: 'reconcile' | 'checkout' = 'reconcile') {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const next = await request<Order>(`/orders/${id}/${action}`, { method: 'POST' });
      setUpdated(next);
      setStatus(next.last_error ? '' : `Status transaksi · ${paymentLabels[next.status]}.`);
      await refreshMembership();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return <>
    {order.loading && <p role="status">Memuat transaksi…</p>}
    {order.error && <><Feedback error={order.error} /><button className={secondary} onClick={order.reload}>Muat ulang</button></>}
    {row && <>
      <div className="space-y-1 text-sm"><p className="font-semibold">{paymentLabels[row.status]} · Midtrans Sandbox</p>
        <p className="break-all text-[#4E6178]">ID transaksi {row.id}</p>
        <p className="text-[#4E6178]">Batas sesi checkout {formatDateTimeWib(row.expires_at)}</p></div>
      <Billing bill={row} />
      <Feedback error={error || row.last_error || undefined} status={status} />
      {row.status === 'pending' && <p className="text-sm text-[#4E6178]">VIP aktif setelah status pembayaran dikonfirmasi oleh server.</p>}
      <div className="flex flex-wrap gap-2">
        {row.redirect_url && <a className={primary} href={row.redirect_url} target="_blank" rel="noopener noreferrer">Buka Midtrans Sandbox</a>}
        {!row.redirect_url && row.status === 'pending' && Date.parse(row.expires_at) > Date.now() &&
          <button type="button" className={secondary} disabled={busy}
            onClick={() => void reconcile('checkout')}>Coba lagi tautan checkout</button>}
        <button type="button" className={secondary} disabled={busy} onClick={() => void reconcile()}>{busy ? 'Memeriksa…' : 'Periksa status pembayaran'}</button>
      </div>
    </>}
  </>;
}

function CheckoutForm({ planId }: { planId: string }) {
  const catalog = useApi<Catalog>('/catalog');
  const navigate = useNavigate();
  const [voucher, setVoucher] = useState('');
  const [quote, setQuote] = useState<Quote>();
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const plan = catalog.data?.plans.find(item => item.id === planId);
  const bill: Quote | undefined = quote ?? (plan && {
    plan_id: plan.id, plan_name: plan.name, duration: plan.duration, base_price: plan.price,
    discount: 0, gross: plan.price, currency: 'IDR', voucher_code: null,
  });

  async function checkVoucher(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      setQuote(await request('/quote', { method: 'POST', body: { plan_id: planId, voucher: voucher.trim().toUpperCase() || null } }));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function createOrder() {
    setBusy(true);
    setError('');
    try {
      const order = await request<Order>('/orders', {
        method: 'POST', body: { plan_id: planId, voucher: quote?.voucher_code ?? null, request_id: requestId },
      });
      navigate(`/membership/checkout?order=${order.id}`, { replace: true });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return <>
    {catalog.loading && <p role="status">Memuat katalog pembayaran…</p>}
    {catalog.error && <><Feedback error={catalog.error} /><button className={secondary} onClick={catalog.reload}>Muat ulang</button></>}
    {catalog.data?.payment_notice && <p className="text-sm text-[#4E6178]">{catalog.data.payment_notice}</p>}
    {catalog.data && !plan && <p className="text-sm text-[#4E6178]">Pilih paket aktif dari halaman Keanggotaan.</p>}
    {bill && <>
      <Billing bill={bill} />
      {catalog.data?.mode === 'SANDBOX' && <>
        <form onSubmit={checkVoucher} className="flex flex-wrap items-end gap-2">
          <label className="grid flex-1 gap-1 text-sm font-medium">Voucher diskon
            <input className={inputClass} autoComplete="off" value={voucher} maxLength={32}
              onChange={event => { setVoucher(event.target.value); setQuote(undefined); setRequestId(crypto.randomUUID()); }} />
          </label>
          <button className={secondary} disabled={busy || !voucher.trim()}>Terapkan voucher</button>
        </form>
        <Feedback error={error} status={quote?.voucher_code ? `Voucher ${quote.voucher_code} diterapkan.` : undefined} />
        <button type="button" className={primary} disabled={busy || Boolean(voucher.trim() && !quote)}
          onClick={() => void createOrder()}>{busy ? 'Memproses…' : 'Buat pesanan Sandbox'}</button>
      </>}
    </>}
  </>;
}

export function LiveCheckout() {
  const [params] = useSearchParams();
  const id = params.get('order');
  const planId = params.get('plan') ?? '';
  return <div className="mx-auto max-w-xl space-y-4 text-[#223042]">
    <Link to="/membership" className="text-sm font-semibold text-[#355674] underline">Kembali ke Keanggotaan</Link>
    <GlassPanel strong className="space-y-4 p-5 sm:p-6">
      <h1 className="text-2xl font-bold tracking-tight">Pembayaran VIP</h1>
      {id ? <Transaction key={id} id={id} /> : <CheckoutForm key={planId} planId={planId} />}
    </GlassPanel>
  </div>;
}
