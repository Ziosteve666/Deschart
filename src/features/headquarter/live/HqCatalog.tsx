import { useState, type FormEvent } from 'react';
import { formatIdr } from '../../../lib/formatters';
import { request, type Duration, type Page, type Plan, type PlanInput, type Voucher, type VoucherInput } from '../../../services/b7/client';
import { useApi } from '../../../services/b7/useApi';
import { Feedback, inputClass, primary, secondary } from '../../membership/LiveMembership';
import { DurationOptions, labelClass, LoadState, Pagination, Panel, small, time } from './Controls';

function PlanEditor({ entry, close, done }: { entry: Plan | null; close: () => void; done: () => void }) {
  const [form, setForm] = useState({ name: entry?.name ?? '', duration: entry?.duration ?? 1,
    price: entry?.price !== undefined ? String(entry.price) : '', enabled: entry?.enabled ?? false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const body: PlanInput = { ...form, price: Number(form.price) };
      await request(entry ? `/admin/plans/${entry.id}` : '/admin/plans', { method: entry ? 'PUT' : 'POST', body });
      done();
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }
  return <form onSubmit={save} className="space-y-3 rounded-xl border border-[#4a7296]/25 bg-white/65 p-4">
    <h3 className="font-semibold">{entry ? 'Edit paket' : 'Paket VIP baru'}</h3>
    <div className="grid gap-3 sm:grid-cols-3">
      <label className={labelClass}>Nama paket<input className={inputClass} required maxLength={80} value={form.name}
        onChange={e => setForm({ ...form, name: e.target.value })} /></label>
      <label className={labelClass}>Durasi<select className={inputClass} value={form.duration}
        onChange={e => setForm({ ...form, duration: Number(e.target.value) as Duration })}><DurationOptions /></select></label>
      <label className={labelClass}>Harga dalam IDR<input className={inputClass} type="number" required min={1000} max={100000000} step={1}
        value={form.price} onChange={e => setForm({ ...form, price: e.target.value })} /></label>
    </div>
    <label className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" checked={form.enabled}
      onChange={e => setForm({ ...form, enabled: e.target.checked })} /> Tersedia untuk dibeli</label>
    <Feedback error={error} />
    <div className="flex flex-wrap gap-2"><button className={primary} disabled={busy}>Simpan paket</button>
      <button type="button" className={secondary} onClick={close} disabled={busy}>Batal</button></div>
  </form>;
}

export function HqPlans() {
  const [offset, setOffset] = useState(0);
  const [editing, setEditing] = useState<Plan | null>();
  const [status, setStatus] = useState('');
  const plans = useApi<Page<Plan>>(`/admin/plans?offset=${offset}`);
  return <Panel title="Harga VIP">
    <button type="button" className={secondary} onClick={() => { setStatus(''); setEditing(null); }}>Tambah paket VIP</button>
    {editing !== undefined && <PlanEditor key={editing?.id ?? 'new'} entry={editing} close={() => setEditing(undefined)}
      done={() => { setEditing(undefined); setStatus('Paket VIP tersimpan.'); plans.reload(); }} />}
    <Feedback status={status} />
    <LoadState {...plans} />
    {plans.data?.items.length === 0 && <p className={small}>Belum ada paket. Buat paket dan tetapkan harga sebelum membukanya untuk pembelian.</p>}
    <ul className="divide-y divide-[#4a7296]/20">{plans.data?.items.map(item => <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
      <div className="min-w-0"><p className="break-words text-sm font-semibold">{item.name}</p>
        <p className={small}>{item.duration} bulan · {formatIdr(item.price)} · {item.enabled ? 'Aktif' : 'Nonaktif'}</p>
        <p className="break-all text-xs text-[#4E6178]">{item.id}</p></div>
      <button type="button" className={secondary} onClick={() => { setStatus(''); setEditing(item); }}>Edit paket</button>
    </li>)}</ul>
    {plans.data && <Pagination offset={offset} next={plans.data.next_offset} onChange={setOffset} />}
  </Panel>;
}

function wibInput(iso?: string) {
  if (!iso) return '';
  return new Date(Date.parse(iso) + 7 * 3600_000).toISOString().slice(0, 16);
}

function VoucherEditor({ entry, kind, close, done }: {
  entry: Voucher | null; kind: VoucherInput['kind']; close: () => void; done: () => void;
}) {
  const [form, setForm] = useState({
    code: entry?.code ?? '', value: String(entry?.percent ?? entry?.amount ?? ''),
    discount: entry?.amount ? 'amount' : 'percent', duration: entry?.duration ?? 1,
    plan: entry?.plan_id ?? '', user: entry?.user_id ?? '', limit: entry?.max_uses ?? 1,
    expiry: wibInput(entry?.expires_at), enabled: entry?.enabled ?? false,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const free = kind === 'free';
  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const body: VoucherInput = {
        kind, percent: !free && form.discount === 'percent' ? Number(form.value) : null,
        amount: !free && form.discount === 'amount' ? Number(form.value) : null,
        duration: free ? form.duration : null, plan_id: free ? null : form.plan.trim() || null,
        user_id: form.user.trim() || null, max_uses: Number(form.limit),
        expires_at: new Date(form.expiry + ':00+07:00').toISOString(), enabled: form.enabled,
      };
      await request(entry ? `/admin/vouchers/${entry.code}` : '/admin/vouchers', {
        method: entry ? 'PUT' : 'POST', body: entry ? body : { ...body, code: form.code.trim().toUpperCase() },
      });
      done();
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }
  return <form onSubmit={save} className="space-y-3 rounded-xl border border-[#4a7296]/25 bg-white/65 p-4">
    <h3 className="font-semibold">{entry ? `Edit voucher ${entry.code}` : 'Voucher baru'}</h3>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {!entry && <label className={labelClass}>Kode voucher<input className={inputClass} required pattern="[A-Za-z0-9_\x2d]{4,32}" maxLength={32}
        value={form.code} onChange={e => setForm({ ...form, code: e.target.value })} /></label>}
      {free ? <label className={labelClass}>Durasi VIP<select className={inputClass} value={form.duration}
        onChange={e => setForm({ ...form, duration: Number(e.target.value) as Duration })}><DurationOptions /></select></label> :
        <>
          <label className={labelClass}>Jenis diskon<select className={inputClass} value={form.discount}
            onChange={e => setForm({ ...form, discount: e.target.value, value: '' })}><option value="percent">Persentase</option><option value="amount">Nominal IDR</option></select></label>
          <label className={labelClass}>{form.discount === 'percent' ? 'Diskon (%)' : 'Diskon (IDR)'}<input className={inputClass} type="number"
            required min={1} max={form.discount === 'percent' ? 99 : 100000000}
            value={form.value} onChange={e => setForm({ ...form, value: e.target.value })} /></label>
          <label className={labelClass}>ID paket khusus (opsional)<input className={inputClass} maxLength={36} value={form.plan}
            onChange={e => setForm({ ...form, plan: e.target.value })} /></label>
        </>}
      <label className={labelClass}>ID pengguna khusus (opsional)<input className={inputClass} maxLength={36} value={form.user}
        onChange={e => setForm({ ...form, user: e.target.value })} /></label>
      <label className={labelClass}>Batas pemakaian<input className={inputClass} type="number" required min={1} max={10000} value={form.limit}
        onChange={e => setForm({ ...form, limit: Number(e.target.value) })} /></label>
      <label className={labelClass}>Kedaluwarsa (WIB)<input className={inputClass} type="datetime-local" required value={form.expiry}
        onChange={e => setForm({ ...form, expiry: e.target.value })} /></label>
    </div>
    <label className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" checked={form.enabled}
      onChange={e => setForm({ ...form, enabled: e.target.checked })} /> Voucher aktif</label>
    <Feedback error={error} />
    <div className="flex flex-wrap gap-2"><button className={primary} disabled={busy}>Simpan voucher</button>
      <button type="button" className={secondary} onClick={close} disabled={busy}>Batal</button></div>
  </form>;
}

export function HqVouchers({ kind }: { kind: VoucherInput['kind'] }) {
  const [offset, setOffset] = useState(0);
  const [editing, setEditing] = useState<Voucher | null>();
  const [status, setStatus] = useState('');
  const vouchers = useApi<Page<Voucher>>(`/admin/vouchers?kind=${kind}&offset=${offset}`);
  return <Panel title={kind === 'free' ? 'Voucher VIP Gratis' : 'Voucher Diskon'}>
    <button type="button" className={secondary} onClick={() => { setStatus(''); setEditing(null); }}>Tambah voucher</button>
    {editing !== undefined && <VoucherEditor key={editing?.code ?? 'new'} entry={editing} kind={kind} close={() => setEditing(undefined)}
      done={() => { setEditing(undefined); setStatus('Voucher tersimpan.'); vouchers.reload(); }} />}
    <Feedback status={status} />
    <LoadState {...vouchers} />
    {vouchers.data?.items.length === 0 && <p className={small}>Belum ada voucher.</p>}
    <ul className="divide-y divide-[#4a7296]/20">{vouchers.data?.items.map(item => <li key={item.code} className="flex flex-wrap items-center justify-between gap-2 py-3">
      <div><p className="font-mono text-sm font-semibold">{item.code}</p>
        <p className={small}>{item.duration ? `${item.duration} bulan` : item.percent ? `${item.percent}%` : formatIdr(item.amount ?? 0)}
          {' · '}{item.uses}/{item.max_uses} pemakaian · {item.enabled ? 'Aktif' : 'Nonaktif'}</p>
        <p className={small}>Kedaluwarsa {time(item.expires_at)}{item.user_id ? ' · Pengguna terbatas' : ''}{item.plan_id ? ' · Paket terbatas' : ''}</p>
      </div>
      <button type="button" className={secondary} onClick={() => { setStatus(''); setEditing(item); }}>Edit voucher</button>
    </li>)}</ul>
    {vouchers.data && <Pagination offset={offset} next={vouchers.data.next_offset} onChange={setOffset} />}
  </Panel>;
}
