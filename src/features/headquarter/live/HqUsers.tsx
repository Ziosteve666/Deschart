import { useState, type FormEvent } from 'react';
import { membershipLabels, request, type AdminUser, type Duration, type Page } from '../../../services/b7/client';
import { useApi } from '../../../services/b7/useApi';
import { Feedback, inputClass, primary, secondary } from '../../membership/LiveMembership';
import { DurationOptions, labelClass, LoadState, Pagination, Panel, small, time } from './Controls';

const actions = {
  grant: 'Berikan atau perpanjang VIP', revoke: 'Cabut VIP', suspend: 'Tangguhkan akun',
  reactivate: 'Aktifkan kembali akun', disable: 'Nonaktifkan akun',
} as const;
type Action = keyof typeof actions;

function UserAction({ user, onCancel, onDone }: { user: AdminUser; onCancel: () => void; onDone: () => void }) {
  const [action, setAction] = useState<Action>(user.account_status === 'ACTIVE' ? user.confirmed ? 'grant' : 'suspend' : 'reactivate');
  const [reason, setReason] = useState('');
  const [duration, setDuration] = useState<Duration>(1);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const options: Action[] = user.account_status === 'ACTIVE'
    ? [...(user.confirmed ? ['grant'] as const : []), ...(user.state === 'VIP_ACTIVE' ? ['revoke'] as const : []), 'suspend', 'disable']
    : ['reactivate', ...(user.account_status === 'SUSPENDED' ? ['disable'] as const : [])];

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!confirmed || busy) return;
    setBusy(true);
    setError('');
    try {
      await request(`/admin/users/${user.user_id}`, { method: 'POST', body: { action, reason, duration: action === 'grant' ? duration : null } });
      onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return <form onSubmit={save} className="grid gap-3 rounded-xl border border-[#4a7296]/25 bg-white/65 p-4">
    <p className="break-all text-sm font-semibold">Kelola {user.email ?? user.user_id}</p>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className={labelClass}>Tindakan
        <select className={inputClass} value={action} onChange={e => { setAction(e.target.value as Action); setConfirmed(false); }}>
          {options.map(item => <option key={item} value={item}>{actions[item]}</option>)}
        </select>
      </label>
      {action === 'grant' && <label className={labelClass}>Durasi VIP
        <select className={inputClass} value={duration} onChange={e => { setDuration(Number(e.target.value) as Duration); setConfirmed(false); }}><DurationOptions /></select>
      </label>}
    </div>
    <label className={labelClass}>Alasan
      <textarea className={inputClass} minLength={3} maxLength={300} required value={reason} onChange={e => setReason(e.target.value)} />
    </label>
    <label className="flex min-h-10 items-center gap-2 text-sm">
      <input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} required /> Konfirmasi perubahan akun ini
    </label>
    <Feedback error={error} />
    <div className="flex flex-wrap gap-2">
      <button className={primary} disabled={!confirmed || busy}>{busy ? 'Menyimpan…' : 'Simpan perubahan'}</button>
      <button type="button" className={secondary} onClick={onCancel} disabled={busy}>Batal</button>
    </div>
  </form>;
}

export function HqUsers() {
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');
  const [state, setState] = useState('');
  const [offset, setOffset] = useState(0);
  const [target, setTarget] = useState<string>();
  const [status, setStatus] = useState('');
  const entries = useApi<Page<AdminUser>>(`/admin/users?${new URLSearchParams({ q: query, state, offset: String(offset) })}`);
  return <Panel title="Pengguna & Keanggotaan">
    <form onSubmit={e => { e.preventDefault(); setQuery(input.trim()); setOffset(0); setTarget(undefined); }} className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_auto]">
      <label className={labelClass}>Email atau ID pengguna
        <input className={inputClass} value={input} onChange={e => setInput(e.target.value)} maxLength={100} />
      </label>
      <label className={labelClass}>Status keanggotaan
        <select className={inputClass} value={state} onChange={e => { setState(e.target.value); setOffset(0); setTarget(undefined); }}>
          <option value="">Semua status</option>
          {Object.entries(membershipLabels).filter(([key]) => key !== 'MEMBERSHIP_UNAVAILABLE').map(([key, value]) => <option key={key} value={key}>{value}</option>)}
        </select>
      </label>
      <button className={secondary}>Cari pengguna</button>
    </form>
    <LoadState {...entries} />
    <Feedback status={status} />
    {entries.data?.items.length === 0 && <p className={small}>Tidak ada pengguna yang cocok.</p>}
    <ul className="divide-y divide-[#4a7296]/20">{entries.data?.items.map(user => <li key={user.user_id} className="space-y-2 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="break-all text-sm font-semibold">{user.email ?? 'Akun tanpa email'}</p>
          <p className={small}>{membershipLabels[user.state]}{user.is_admin && !user.is_owner ? ' · Administrator' : ''}{!user.confirmed ? ' · Email belum dikonfirmasi' : ''}</p>
          <p className="break-all text-xs text-[#4E6178]">{user.user_id}</p>
          {(user.vip_ends_at || user.trial_ends_at) && <p className={small}>VIP {time(user.vip_ends_at)} · Trial {time(user.trial_ends_at)}</p>}
        </div>
        {!user.is_admin && !user.is_owner && <button type="button" className={secondary}
          onClick={() => { setTarget(user.user_id); setStatus(''); }}>Kelola akun</button>}
      </div>
      {target === user.user_id && <UserAction user={user} onCancel={() => setTarget(undefined)}
        onDone={() => { setTarget(undefined); setStatus('Perubahan keanggotaan tersimpan.'); entries.reload(); }} />}
    </li>)}</ul>
    {entries.data && <Pagination offset={offset} next={entries.data.next_offset} onChange={setOffset} />}
  </Panel>;
}
