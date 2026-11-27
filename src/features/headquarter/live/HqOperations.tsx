import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { formatSession, type Job } from '../../../services/b3';
import { request } from '../../../services/b7/client';
import { useApi } from '../../../services/b7/useApi';
import { Feedback, inputClass, primary, secondary } from '../../membership/LiveMembership';
import { labelClass, LoadState, Panel, small, time } from './Controls';

interface Coverage { session: string | null; candles?: number; reason?: string }
interface CsvStatus { final_through: string; ticker_coverage: Record<string, Coverage> }
interface EodRun { id: string; session: string; label: string; attempt: number; outcomes?: Job['outcomes'] }
export interface OperationsStatus extends Partial<CsvStatus> {
  source: string | null;
  mode: string;
  notice: string | null;
  can_import: boolean;
  scan_limit: number;
  scan_notice?: string | null;
  expected_session?: string | null;
  updated_at?: string;
  last_import?: string;
  symbols?: number;
  gaps?: string[];
  manual: Job | null;
  eod_configured: boolean;
  eod_notice: string;
  eod: {
    enabled: boolean;
    history: EodRun[];
    last_successful_update?: string | null;
    missed_sessions?: string[];
    incomplete_sessions?: string[];
  };
}

function Upload({ limit, done }: { limit: number; done: () => void }) {
  const [source, setSource] = useState('authorized_csv');
  const [adjustment, setAdjustment] = useState('raw');
  const [acquired, setAcquired] = useState('');
  const [finalThrough, setFinalThrough] = useState('');
  const [files, setFiles] = useState<Array<{ file: File; symbol: string }>>([]);
  const [permission, setPermission] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ error?: string; status?: string }>({});

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage({});
    if (files.length < 1 || files.length > limit || files.reduce((total, item) => total + item.file.size, 0) > 2_000_000) {
      setMessage({ error: `Unggah 1–${limit} CSV dengan ukuran total di bawah 2 MB.` });
      return;
    }
    const symbols = files.map(item => item.symbol.trim().toUpperCase().replace(/\.JK$/, ''));
    if (new Set(symbols).size !== symbols.length || symbols.some(symbol => !/^[A-Z0-9]{4,6}$/.test(symbol))) {
      setMessage({ error: 'Masukkan kode IDX yang berbeda untuk tiap berkas.' });
      return;
    }
    setBusy(true);
    try {
      const csv = await Promise.all(files.map(async (item, index) => [symbols[index], await item.file.text()]));
      const result = await request<CsvStatus & { source: string }>('/api/b3/admin/csv', {
        method: 'POST', body: { permission_confirmed: permission, bundle: {
          source, currency: 'IDR', volume_unit: 'shares', timezone: 'Asia/Jakarta',
          adjustment: source === 'yahoo_csv' ? 'split' : adjustment,
          acquired_at: new Date(acquired + ':00+07:00').toISOString(),
          final_through: finalThrough, symbols: Object.fromEntries(csv),
        } },
      });
      setMessage({ status: `Impor tersimpan untuk ${Object.keys(result.ticker_coverage).length} ticker · sesi final ${formatSession(result.final_through)}.` });
      done();
    } catch (err) { setMessage({ error: (err as Error).message }); }
    finally { setBusy(false); }
  }

  return <Panel title="Impor CSV privat">
    <p className={small}>Unggah satu CSV per ticker dalam IDR dan volume lembar saham. Impor mengganti set data aktif. Arsip analisis sebelumnya tetap tersimpan.</p>
    <form onSubmit={upload} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={labelClass}>Sumber CSV<select className={inputClass} value={source} onChange={e => setSource(e.target.value)}>
          <option value="authorized_csv">CSV sumber berizin</option><option value="yahoo_csv">Yahoo Finance · unduhan manual</option>
        </select></label>
        <label className={labelClass}>Penyesuaian harga<select className={inputClass} disabled={source === 'yahoo_csv'}
          value={source === 'yahoo_csv' ? 'split' : adjustment} onChange={e => setAdjustment(e.target.value)}>
          <option value="raw">Harga asli</option><option value="split">Disesuaikan untuk stock split</option>
        </select></label>
        <label className={labelClass}>Waktu unduh (WIB)<input className={inputClass} type="datetime-local" required value={acquired} onChange={e => setAcquired(e.target.value)} /></label>
        <label className={labelClass}>Sesi final terakhir<input className={inputClass} type="date" required value={finalThrough} onChange={e => setFinalThrough(e.target.value)} /></label>
      </div>
      <label className={labelClass}>Berkas CSV
        <input className={inputClass} type="file" multiple accept=".csv,text/csv" required
          onChange={e => setFiles(Array.from(e.target.files ?? []).map(file => ({ file, symbol: file.name.replace(/\.csv$/i, '').toUpperCase() })))} />
      </label>
      {files.map((item, index) => <label key={`${item.file.name}-${index}`} className={labelClass}>
        <span className="break-all">Kode saham · {item.file.name}</span>
        <input className={inputClass} value={item.symbol} maxLength={9} required
          onChange={e => setFiles(files.map((row, i) => i === index ? { ...row, symbol: e.target.value } : row))} />
      </label>)}
      <p className={small}>Kolom wajib Date, Open, High, Low, Close, Volume. Sumber berizin dapat menyertakan Regular Turnover IDR.</p>
      <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" required checked={permission}
        onChange={e => setPermission(e.target.checked)} /> Saya berhak menyimpan dan menganalisis data ini untuk riset privat.</label>
      <Feedback {...message} />
      <button className={primary} disabled={busy || !permission}>{busy ? 'Memvalidasi impor…' : 'Impor data saham'}</button>
    </form>
  </Panel>;
}

export function HqOperations() {
  const feed = useApi<OperationsStatus>('/api/b3/admin/operations');
  const [control, setControl] = useState(false);
  const [feedback, setFeedback] = useState<{ error?: string; status?: string }>({});
  const [busy, setBusy] = useState(false);
  const data = feed.data;
  async function updateScheduler() {
    if (!data || !control) return;
    setBusy(true);
    setFeedback({});
    try {
      const state = await request<{ enabled: boolean }>('/api/b3/admin/eod', { method: 'PUT', body: { paused: data.eod.enabled } });
      setFeedback({ status: state.enabled ? 'Backend menerima trigger Auto EOD.' : 'Backend menjeda trigger Auto EOD.' });
      setControl(false);
      feed.reload();
    } catch (err) { setFeedback({ error: (err as Error).message }); }
    finally { setBusy(false); }
  }

  return <div className="space-y-4">
    <Panel title="Sumber data dan Manual Scan">
      <LoadState {...feed} />
      {data && <>
        <button type="button" className={secondary} onClick={feed.reload}>Perbarui status</button>
        {data.notice && <p className={small}>{data.notice}</p>}
        {data.scan_notice && <p className={small}>{data.scan_notice}</p>}
        <dl className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
          <div><dt className="font-semibold">Sumber</dt><dd>{data.source ?? 'Belum tersedia'}</dd></div>
          <div><dt className="font-semibold">Data diperbarui</dt><dd>{time(data.updated_at)}</dd></div>
          <div><dt className="font-semibold">Sesi yang diharapkan (WIB)</dt><dd>{data.expected_session ? formatSession(data.expected_session) : '—'}</dd></div>
          <div><dt className="font-semibold">Cakupan dan batas scan</dt><dd>{data.symbols ?? '—'} ticker · maksimal {data.scan_limit} per job</dd></div>
          {data.last_import && <div><dt className="font-semibold">Impor terakhir</dt><dd>{time(data.last_import)}</dd></div>}
          {data.final_through && <div><dt className="font-semibold">Sesi final impor</dt><dd>{formatSession(data.final_through)}</dd></div>}
        </dl>
        {data.gaps?.map(gap => <p className={small} key={gap}>{gap}</p>)}
        {data.ticker_coverage && <ul className="grid gap-2 sm:grid-cols-2">{Object.entries(data.ticker_coverage).map(([ticker, result]) =>
          <li className="rounded-lg bg-white/70 p-2 text-sm" key={ticker}>
            <strong className="font-mono">{ticker}.JK</strong> · {result.session ? formatSession(result.session) : 'Sesi tidak tersedia'}
            {result.candles ? ` · ${result.candles} candle` : ''}
            {result.session && data.expected_session && result.session < data.expected_session ? ' · Data tertinggal' : ''}
          </li>)}</ul>}
        <h3 className="text-sm font-semibold">Manual Scan terakhir</h3>
        <p className={small}>{data.manual ? `${data.manual.label} · ${formatSession(data.manual.session)} · ${data.manual.processed}/${data.manual.limit} ticker` : 'Belum ada riwayat pemindaian akun ini.'}</p>
        {data.manual?.retry_at && <p className={small}>Percobaan berikutnya dari {time(data.manual.retry_at)}.</p>}
        <ul className="text-sm">{data.manual?.outcomes.filter(row => row.notice).map(row => <li key={row.ticker}>{row.ticker} · {row.notice}</li>)}</ul>
        <Link className="text-sm font-semibold text-[#355674] underline" to="/screener">Buka Screener</Link>
      </>}
    </Panel>
    {data?.can_import && <Upload limit={data.scan_limit} done={feed.reload} />}
    {data && <Panel title="Auto EOD">
      <p className="font-semibold">{data.eod.enabled ? 'Backend aktif' : 'Nonaktif'}</p>
      <p className={small}>{data.eod_notice}</p>
      {data.eod.last_successful_update && <p className={small}>Pembaruan berhasil terakhir {time(data.eod.last_successful_update)}.</p>}
      {Boolean(data.eod.missed_sessions?.length) && <p className={small}>Sesi terlewat {data.eod.missed_sessions?.map(formatSession).join(', ')}.</p>}
      {Boolean(data.eod.incomplete_sessions?.length) && <p className={small}>Sesi belum lengkap {data.eod.incomplete_sessions?.map(formatSession).join(', ')}.</p>}
      {data.eod_configured && <>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" checked={control} onChange={e => setControl(e.target.checked)} /> Konfirmasi perubahan status Auto EOD
        </label>
        <button type="button" className={secondary} disabled={busy || !control} onClick={() => void updateScheduler()}>
          {data.eod.enabled ? 'Jeda Auto EOD' : 'Lanjutkan Auto EOD'}
        </button>
      </>}
      <Feedback {...feedback} />
      {data.eod.history.length === 0 && <p className={small}>Belum ada riwayat Auto EOD.</p>}
      {data.eod.history.map(run => <details key={run.id} className="rounded-xl bg-white/70 p-3 text-sm">
        <summary className="cursor-pointer">{formatSession(run.session)} · {run.label} · percobaan {run.attempt}</summary>
        <ul className="mt-2">{run.outcomes?.map(row => <li key={row.ticker}>{row.ticker} · {row.label}{row.notice ? ` · ${row.notice}` : ''}</li>)}</ul>
      </details>)}
    </Panel>}
  </div>;
}
