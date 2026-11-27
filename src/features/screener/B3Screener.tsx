import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { DemoBadge, GlassPanel } from '../../components/glass/GlassPrimitives';
import {
  b3, formatSession, formatWib, isActive, signalGroups, stockPath,
  type EodStatus, type Job, type MarketStatus, type ScanArchive, type ScreenerResult, type SignalGroup,
} from '../../services/b3';
import { b4Enabled } from '../../services/b4/client';
import { SignalCard } from './B3Results';

const control = 'rounded-xl border border-[#C8D8E8] bg-white/85 px-3 py-2 text-sm text-[#355674]';
const button = 'rounded-xl bg-[#4A7296] px-4 py-2 text-sm font-semibold text-white disabled:opacity-55';
const initialFilters = { search: '', group: 'all' as SignalGroup | 'all', sort: 'date' };

export function B3Screener({ tab }: { tab: 'stochastic' | 'rsi' | 'manual' }) {
  const [params, setParams] = useSearchParams();
  const archiveId = b4Enabled ? params.get('pemindaian') : null;
  const [archives, setArchives] = useState<ScanArchive[]>([]);
  const [retryReady, setRetryReady] = useState(true);
  const [market, setMarket] = useState<MarketStatus | null>(null);
  const [results, setResults] = useState<ScreenerResult | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const [eod, setEod] = useState<EodStatus | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [code, setCode] = useState('');
  const [filters, setFilters] = useState({ stochastic: initialFilters, rsi: initialFilters });
  const filterTab = tab === 'manual' ? 'stochastic' : tab;
  const { search, group, sort } = filters[filterTab];
  function updateFilters(change: Partial<typeof initialFilters>) {
    setFilters((state) => ({ ...state, [filterTab]: { ...state[filterTab], ...change } }));
  }

  useEffect(() => {
    const controller = new AbortController();
    let timer: number | undefined;
    let pollInterval = 2500;
    setLoading(true);
    setResults(null);
    async function load(id?: string) {
      try {
        const { signal } = controller;
        const next = id ? await b3.job(id, signal) : await b3.latest(signal);
        if (signal.aborted) return;
        setJob(next);
        if (next && isActive(next)) {
          timer = window.setTimeout(() => void load(next.id), pollInterval);
          if (id) pollInterval = Math.min(10_000, pollInterval * 2);
          if (id) return;
        }
        const [found, schedule, history] = await Promise.all([
          b3.screener(signal, archiveId),
          b3.eod(signal),
          b4Enabled ? b3.history(signal) : Promise.resolve([]),
        ]);
        if (!signal.aborted) {
          setResults(found);
          setEod(schedule);
          setArchives(history);
          setError('');
        }
      } catch (err) {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Data pemindaian belum dapat dimuat.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    async function init() {
      try {
        const source = await b3.status(controller.signal);
        if (controller.signal.aborted) return;
        setMarket(source);
        if (source.scan_available) await load();
        else { setLoading(false); setError('Penyimpanan pemindaian belum tersambung. Profil saham tetap dapat dibuka.'); }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : 'Sumber data belum dapat dimuat.');
          setLoading(false);
        }
      }
    }
    void init();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [refresh, archiveId]);

  useEffect(() => {
    const delay = job?.retry_at ? Date.parse(job.retry_at) - Date.now() : 0;
    setRetryReady(delay <= 0);
    if (delay > 0) {
      const timer = window.setTimeout(() => setRetryReady(true), delay);
      return () => window.clearTimeout(timer);
    }
  }, [job?.retry_at]);

  async function submit(retry?: string) {
    if (submitting || (!b4Enabled && !code)) return;
    setSubmitting(true);
    setError('');
    try {
      const next = await b3.start(code, retry);
      setJob(next);
      setRefresh((value) => value + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Pemindaian belum dapat dimulai.');
    } finally {
      setSubmitting(false);
    }
  }

  const processed = job?.processed ?? 0;
  const tickerQuery = search.trim().toUpperCase().replace(/\.JK$/, '');
  const rows = (results?.rows ?? []).filter((row) => row.ticker.includes(tickerQuery));
  const availableGroups = (Object.keys(signalGroups) as SignalGroup[])
    .filter((key) => tab !== 'rsi' || key !== 'early_watch');
  const groups = availableGroups.filter((key) => group === 'all' || group === key);
  const cards = groups.map((key) => ({
    key,
    rows: tab === 'manual' ? [] : rows.flatMap((row) => (row[tab]?.[key] ?? []).map((card) => ({ row, card })))
      .sort((a, b) => sort === 'ticker' ? a.row.ticker.localeCompare(b.row.ticker, 'id') :
        (b.card.signal_date ?? '').localeCompare(a.card.signal_date ?? '') || a.row.ticker.localeCompare(b.row.ticker, 'id')),
  }));
  const retryable = job?.kind === 'manual' && ['partial', 'failed', 'incomplete'].includes(job.status) && job.attempt < 3;

  return (
    <div className="space-y-4">
      {market && (
        <GlassPanel className="space-y-2 p-4 text-sm text-[#355674]">
          <div className="flex flex-wrap items-center gap-2">
            {market.mode === 'fixture' && <DemoBadge label="DATA UJI SINTETIS" />}
            <span>{market.source} · {market.supported_count} saham tercakup · Cakupan pemindaian {market.scan_count}, batas {market.scan_limit}</span>
          </div>
          {market.scan_notice && <p>{market.scan_notice}</p>}
          {market.gaps.map((gap) => <p key={gap}>{gap}</p>)}
          {market.unavailable.length > 0 && <p>{market.unavailable.length} saham belum tersedia.</p>}
          {market.fixture_tickers.length > 0 && <div className="flex flex-wrap gap-3">
            {market.fixture_tickers.map((ticker) => <Link key={ticker} className="font-mono underline" to={stockPath(ticker)}>{ticker}</Link>)}
          </div>}
        </GlassPanel>
      )}
      {error && <GlassPanel className="p-4 text-sm text-[#8E2A35]">
        <p role="alert">{error}</p>
        <button type="button" className="mt-2 underline" onClick={() => setRefresh((value) => value + 1)}>Muat ulang</button>
      </GlassPanel>}
      {loading && <p role="status" className="text-sm text-[#617287]">Memuat hasil pemindaian…</p>}
      {tab === 'manual' ? (
        <>
          <GlassPanel className="space-y-4 p-4 sm:p-5">
            <h2 className="font-semibold text-[#223042]">Manual Scan</h2>
            {market?.scan_available && <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
              {!b4Enabled && <label className="grid gap-1 text-sm text-[#355674]">
                Kode akses pemindaian
                <input className={control} type="password" autoComplete="off" required value={code} onChange={(event) => setCode(event.target.value)} />
              </label>}
              <button className={button} disabled={submitting || isActive(job) || (!b4Enabled && !code)}>Pindai sekarang</button>
              {retryable && <button type="button" className={control} disabled={submitting || !retryReady || (!b4Enabled && !code)}
                onClick={() => void submit(job.id)}>Ulangi bagian yang belum selesai</button>}
            </form>}
            {job && <div className="space-y-2 text-sm text-[#355674]">
              <p role="status">{job.label} · {processed}/{job.limit} saham · Sesi {formatSession(job.session)}</p>
              <progress className="h-2 w-full accent-[#4A7296]" aria-label="Progres pemindaian" max={job.limit} value={processed} />
              <p>Berhasil {job.counts.success} · Gagal {job.counts.failed} · Dilewati {job.counts.skipped} · Data belum tersedia {job.counts.unavailable}</p>
              {job.limit < job.universe_count && <p>Pemindaian ini mencakup {job.limit} dari {job.universe_count} saham terdaftar pada sumber.</p>}
              <p>Percobaan {job.attempt}/3{retryable && !retryReady && job.retry_at &&
                ` · Dapat diulang mulai ${formatWib(job.retry_at)}`}</p>
              {job.outcomes.length > 0 && <details>
                <summary className="cursor-pointer">Rincian per saham</summary>
                <ul className="space-y-1 pt-2">{job.outcomes.map((outcome) => <li key={outcome.ticker}>
                  <Link className="underline" to={stockPath(outcome.ticker, outcome.analysis_id)}>{outcome.ticker}</Link> · {outcome.label}{outcome.notice && ` · ${outcome.notice}`}
                </li>)}</ul>
              </details>}
            </div>}
            {job?.published_at && <Link className="text-sm font-semibold text-[#355674] underline"
              to={b4Enabled ? `?tab=stochastic&pemindaian=${job.id}` : '?tab=stochastic'}>Buka hasil pemindaian</Link>}
          </GlassPanel>
          {eod && <GlassPanel className="space-y-2 p-4 text-sm text-[#355674]">
            <h2 className="font-semibold text-[#223042]">Auto EOD</h2>
            {!eod.enabled && <p>Auto EOD nonaktif.</p>}
            {eod.enabled && <p>Sesi yang ditunggu {eod.expected_session ? formatSession(eod.expected_session) : 'belum tersedia'}</p>}
            <p>Sesi tuntas terakhir {eod.last_completed_session ? formatSession(eod.last_completed_session) : 'belum ada'}</p>
            {eod.last_successful_update && <p>Pembaruan berhasil {formatWib(eod.last_successful_update)}</p>}
            {eod.missed_sessions.length > 0 && <p>Belum dipindai {eod.missed_sessions.map(formatSession).join(', ')}</p>}
            {!!eod.incomplete_sessions?.length &&
              <p>Belum tuntas {eod.incomplete_sessions.map(formatSession).join(', ')}</p>}
            {eod.history.length > 0 && <ul>{eod.history.map((run) => <li key={run.id}>{formatSession(run.session)} · {run.label}</li>)}</ul>}
          </GlassPanel>}
        </>
      ) : (
        <>
          <GlassPanel className="space-y-3 p-4">
            {results?.job?.published_at && <p className="text-sm text-[#355674]">
              {archiveId ? 'Arsip pemindaian' : results.current ? 'Hasil pemindaian' : 'Hasil sesi sebelumnya'} · {formatSession(results.job.session)} · Diperbarui {formatWib(results.job.published_at)}
              {results.job.rsi_period && ` · RSI ${results.job.rsi_period}`}
              {results.mode === 'fixture' && market?.mode !== 'fixture' && ' · Data uji sintetis'}
            </p>}
            <div className="flex flex-wrap gap-2">
              {(archives.length > 0 || archiveId) && <select aria-label="Arsip pemindaian" className={control}
                value={archiveId ?? ''} onChange={(event) => {
                  const next = new URLSearchParams(params);
                  if (event.target.value) next.set('pemindaian', event.target.value);
                  else next.delete('pemindaian');
                  setParams(next);
                }}>
                <option value="">Hasil terbaru</option>
                {archiveId && !archives.some((archive) => archive.id === archiveId) &&
                  <option value={archiveId}>Arsip yang dipilih</option>}
                {archives.map((archive) => <option key={archive.id} value={archive.id}>
                  {formatSession(archive.session)} · {archive.kind === 'eod' ? 'Auto EOD' : 'Manual'} · {archive.label}
                </option>)}
              </select>}
              <input aria-label="Cari kode saham" placeholder="Cari kode saham" className={control} value={search} onChange={(event) => updateFilters({ search: event.target.value })} />
              {market && /^[A-Z0-9]{2,6}$/.test(tickerQuery) &&
                <Link className={control} to={stockPath(tickerQuery)}>Buka profil {tickerQuery}</Link>}
              <select aria-label="Jenis hasil" className={control} value={group} onChange={(event) => updateFilters({ group: event.target.value as typeof group })}>
                <option value="all">Semua kategori</option>
                {availableGroups.map((key) => <option key={key} value={key}>{signalGroups[key]}</option>)}
              </select>
              <select aria-label="Urutkan hasil" className={control} value={sort} onChange={(event) => updateFilters({ sort: event.target.value })}>
                <option value="date">Tanggal terbaru</option>
                <option value="ticker">Kode saham A–Z</option>
              </select>
            </div>
          </GlassPanel>
          {results && !cards.some(({ rows: found }) => found.length > 0) && <GlassPanel className="p-4 text-sm text-[#617287]">
            {!results.job ? 'Belum ada hasil pemindaian yang dapat ditampilkan.'
              : rows.some((row) => row.status === 'success') ? 'Belum ada sinyal yang cocok dengan pilihan ini.'
              : 'Belum ada data yang memenuhi syarat untuk menilai sinyal pada pilihan ini.'}
          </GlassPanel>}
          {cards.map(({ key, rows: found }) => found.length > 0 && <section key={key} className="space-y-2">
            <h2 className="font-semibold text-[#223042]">{signalGroups[key]}</h2>
            <GlassPanel crisp className="hidden overflow-hidden md:block">
              <table className="w-full table-fixed border-collapse text-left text-sm">
                <colgroup>
                  <col className="w-[12%]" />
                  <col className="w-[38%]" />
                  <col className="w-[16%]" />
                  <col className="w-[18%]" />
                  <col className="w-[16%]" />
                </colgroup>
                <thead className="border-b border-[#C8D8E8]/70 bg-[#DCE9F5]/45 text-xs font-semibold text-[#355674]">
                  <tr>
                    <th scope="col" className="px-4 py-3">Saham</th>
                    <th scope="col" className="px-4 py-3">Sinyal</th>
                    <th scope="col" className="px-4 py-3">Tanggal</th>
                    <th scope="col" className="px-4 py-3">Tren</th>
                    <th scope="col" className="px-4 py-3">Sesi Data</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#C8D8E8]/50">
                  {found.map(({ row, card }, index) => <tr key={`${row.ticker}-${card.title}-${card.signal_date}-${index}`}>
                    <td className="px-4 py-3 font-mono font-bold text-[#355674]">
                      <Link className="underline" to={stockPath(row.ticker, row.analysis_id)}>{row.ticker}</Link>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#223042]">{card.title} · {card.status}</div>
                      <div className="text-xs text-[#617287]">{card.detail}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-[#355674]">
                      {card.signal_date ? formatSession(card.signal_date) : '—'}
                      {card.confirmation_date && <div>Konfirmasi {formatSession(card.confirmation_date)}</div>}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#355674]">{card.trend ?? '—'}</td>
                    <td className="px-4 py-3 text-xs text-[#617287]">
                      {row.provenance ? formatSession(row.provenance.session) : '—'}
                    </td>
                  </tr>)}
                </tbody>
              </table>
            </GlassPanel>
            <div className="space-y-3 md:hidden">
              {found.map(({ row, card }, index) => <SignalCard key={`${row.ticker}-${card.title}-${card.signal_date}-${index}`}
                ticker={row.ticker} analysisId={row.analysis_id} card={card} />)}
            </div>
          </section>)}
          {rows.some((row) => row.notice || row[tab]?.notice) && <GlassPanel className="p-4 text-sm text-[#355674]">
            <details>
              <summary className="cursor-pointer">Rincian data dan hasil per saham</summary>
              <ul className="space-y-1 pt-2">{rows.filter((row) => row.notice || row[tab]?.notice).map((row) => <li key={row.ticker}>
                <Link className="underline" to={stockPath(row.ticker, row.analysis_id)}>{row.ticker}</Link> · {row.notice ?? row[tab]?.notice}
              </li>)}</ul>
            </details>
          </GlassPanel>}
        </>
      )}
    </div>
  );
}
