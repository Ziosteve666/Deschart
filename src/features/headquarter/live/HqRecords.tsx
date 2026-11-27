import { useState } from 'react';
import { formatIdr } from '../../../lib/formatters';
import { formatSession } from '../../../services/b3';
import { paymentLabels, request, type AdminPayment, type AuditRecord, type Order, type Overview, type Page } from '../../../services/b7/client';
import { useApi } from '../../../services/b7/useApi';
import { Feedback, inputClass, secondary } from '../../membership/LiveMembership';
import { labelClass, LoadState, Pagination, Panel, small, time } from './Controls';
import type { OperationsStatus } from './HqOperations';

export function HqOverview() {
  const overview = useApi<Overview>('/admin/overview');
  const operations = useApi<OperationsStatus>('/api/b3/admin/operations');
  const members = overview.data?.members;
  return <div className="space-y-4">
    <Panel title="Ringkasan keanggotaan">
      <LoadState {...overview} />
      {members && <dl className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {([['Pengguna terdaftar', members.registered], ['Free', members.free], ['Trial aktif', members.trial],
          ['VIP aktif', members.vip], ['Berakhir dalam 7 hari', members.expiring_7d]] as const).map(([name, value]) =>
          <div key={name} className="rounded-xl border border-[#4a7296]/20 bg-white/70 p-3">
            <dt className="text-xs font-medium text-[#4e6178]">{name}</dt><dd className="mt-1 text-2xl font-bold tabular-nums">{value}</dd>
          </div>)}
      </dl>}
    </Panel>
    <div className="grid gap-4 md:grid-cols-2">
      <Panel title="Pembayaran">
        <LoadState {...overview} />
        {overview.data && <>
          <p className={small}>{overview.data.payment_mode === 'SANDBOX' ? 'Midtrans Sandbox' : overview.data.payment_notice}</p>
          {overview.data.payments.length === 0 && <p className={small}>Belum ada transaksi tercatat.</p>}
          <dl className="space-y-2 text-sm">{overview.data.payments.map(row => <div key={row.status} className="flex flex-wrap justify-between gap-x-2">
            <dt>{paymentLabels[row.status]}</dt><dd>{row.total} · {formatIdr(row.settled_idr)} pernah terverifikasi</dd>
          </div>)}</dl>
          <p className={small}>Nominal di atas berasal dari transaksi sandbox yang tercatat di ledger.</p>
        </>}
      </Panel>
      <Panel title="Scan dan sumber data">
        <LoadState {...operations} />
        {operations.data && <dl className="space-y-2 text-sm">
          <div><dt className="font-semibold">Sumber</dt><dd>{operations.data.source ?? 'Belum tersedia'}</dd></div>
          <div><dt className="font-semibold">Pembaruan sumber</dt><dd>{time(operations.data.updated_at)}</dd></div>
          {operations.data.expected_session && <div><dt className="font-semibold">Sesi yang diharapkan</dt><dd>{formatSession(operations.data.expected_session)}</dd></div>}
          <div><dt className="font-semibold">Manual Scan terakhir</dt><dd>{operations.data.manual?.label ?? 'Belum ada pemindaian'}</dd></div>
          <div><dt className="font-semibold">Auto EOD</dt><dd>{operations.data.eod.enabled ? 'Aktif' : 'Nonaktif'}</dd></div>
        </dl>}
        {operations.data?.notice && <Feedback error={operations.data.notice} />}
        {operations.data?.scan_notice && <p className={small}>{operations.data.scan_notice}</p>}
      </Panel>
    </div>
  </div>;
}

function PaymentRecord({ order, reload }: { order: AdminPayment; reload: () => void }) {
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ error?: string; status?: string }>({});
  async function reconcile() {
    setBusy(true);
    setFeedback({});
    try {
      const updated = await request<Order>(`/admin/payments/${order.id}/reconcile`, { method: 'POST' });
      setFeedback(updated.last_error ? { error: updated.last_error } : { status: `Status · ${paymentLabels[updated.status]}` });
      reload();
    } catch (err) { setFeedback({ error: (err as Error).message }); }
    finally { setBusy(false); }
  }
  return <details className="rounded-xl border border-[#4a7296]/20 bg-white/65 p-3 text-sm">
    <summary className="cursor-pointer py-1 font-semibold">{order.plan_name} · {formatIdr(order.gross)} · {paymentLabels[order.status]}</summary>
    <div className="mt-3 space-y-2">
      <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[auto_1fr]">
        <dt>Mode</dt><dd>{order.mode}</dd>
        <dt>ID transaksi</dt><dd className="break-all">{order.id}</dd>
        <dt>ID pengguna</dt><dd className="break-all">{order.user_id}</dd>
        <dt>Status dan ID provider</dt><dd className="break-all">{order.provider_status ?? '—'} · {order.provider_transaction ?? '—'}</dd>
        <dt>Harga dan diskon</dt><dd>{formatIdr(order.base_price)} · {formatIdr(order.discount)}{order.voucher_code ? ` (${order.voucher_code})` : ''}</dd>
        <dt>Dibuat</dt><dd>{time(order.created_at)}</dd><dt>Pembayaran dikonfirmasi</dt><dd>{time(order.paid_at)}</dd>
        <dt>Pemeriksaan terakhir</dt><dd>{time(order.checked_at)}</dd>
      </dl>
      <Feedback error={feedback.error || order.last_error || undefined} status={feedback.status} />
      <button type="button" className={secondary} disabled={busy} onClick={() => void reconcile()}>Periksa ke Midtrans</button>
    </div>
  </details>;
}

export function HqPayments() {
  const [status, setStatus] = useState('');
  const [from, setFrom] = useState('');
  const [until, setUntil] = useState('');
  const [range, setRange] = useState({ from: '', until: '' });
  const [offset, setOffset] = useState(0);
  const params = new URLSearchParams({ status, offset: String(offset) });
  if (range.from) params.set('start', range.from);
  if (range.until) params.set('end', range.until);
  const orders = useApi<Page<AdminPayment>>(`/admin/payments?${params}`);
  return <Panel title="Catatan Pembayaran">
    <form className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]" onSubmit={e => { e.preventDefault(); setRange({ from, until }); setOffset(0); }}>
      <label className={labelClass}>Status<select className={inputClass} value={status}
        onChange={e => { setStatus(e.target.value); setOffset(0); }}>
        <option value="">Semua status</option>
        {Object.entries(paymentLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
      <label className={labelClass}>Dari (WIB)<input className={inputClass} type="date" value={from} onChange={e => setFrom(e.target.value)} /></label>
      <label className={labelClass}>Sampai (WIB)<input className={inputClass} type="date" value={until} min={from || undefined} onChange={e => setUntil(e.target.value)} /></label>
      <button className={secondary}>Terapkan tanggal</button>
    </form>
    <LoadState {...orders} />
    {orders.data?.items.length === 0 && <p className={small}>Tidak ada transaksi untuk filter ini.</p>}
    <div className="space-y-2">{orders.data?.items.map(order => <PaymentRecord key={order.id} order={order} reload={orders.reload} />)}</div>
    {orders.data && <Pagination offset={offset} next={orders.data.next_offset} onChange={setOffset} />}
  </Panel>;
}

export function HqAudit() {
  const [offset, setOffset] = useState(0);
  const audit = useApi<Page<AuditRecord>>(`/admin/audit?offset=${offset}`);
  return <Panel title="Log Audit">
    <LoadState {...audit} />
    {audit.data?.items.length === 0 && <p className={small}>Belum ada perubahan yang tercatat.</p>}
    <div className="space-y-2">{audit.data?.items.map(record => <details key={record.id} className="rounded-xl border border-[#4a7296]/20 bg-white/70 p-3 text-sm">
      <summary className="cursor-pointer py-1 font-semibold">{record.action} · {time(record.created_at)}</summary>
      <p className="break-all">Operator {record.actor ?? 'Sistem'} · Sasaran {record.target}</p>
      {record.reason && <p className="break-words">Alasan {record.reason}</p>}
      {record.before_value && <pre className="mt-2 whitespace-pre-wrap break-all text-xs">{JSON.stringify(record.before_value, null, 2)}</pre>}
      {record.after_value && <pre className="mt-2 whitespace-pre-wrap break-all text-xs">{JSON.stringify(record.after_value, null, 2)}</pre>}
    </details>)}</div>
    {audit.data && <Pagination offset={offset} next={audit.data.next_offset} onChange={setOffset} />}
  </Panel>;
}
