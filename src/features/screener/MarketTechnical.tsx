import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { GlassPanel } from '../../components/glass/GlassPrimitives';
import { downloadCoverage, freshnessLabels, idxRequest, marketReason, type MarketResults, type MarketScan } from '../../services/idx';

const control = 'rounded-lg border border-[#C8D8E8] bg-white px-3 py-2 text-sm disabled:opacity-50';
const format = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });

export function MarketTechnical() {
  const [params, setParams] = useSearchParams();
  const scan = params.get('scan');
  const [offset, setOffset] = useState(0);
  const [prefix, setPrefix] = useState('');
  const [state, setState] = useState('all');
  const [screen, setScreen] = useState('all');
  const [sort, setSort] = useState('ticker');
  const [retry, setRetry] = useState(0);
  const [results, setResults] = useState<MarketResults>();
  const page = results && String(results.job.id) === scan ? results : undefined;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [starting, setStarting] = useState(false);
  useEffect(() => {
    setError('');
    if (!scan) return;
    setLoading(true);
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const data = await idxRequest<MarketResults>(`/${encodeURIComponent(scan!)}?offset=${offset}&prefix=${prefix}&screen=${screen}&state=${state}&sort=${sort}`,
          { signal: controller.signal });
        if (controller.signal.aborted) return;
        setResults(data);
        if (data.job.status === 'running') timer = setTimeout(load, 1000);
      } catch (err) { if (!controller.signal.aborted) setError((err as Error).message); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    }
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [scan, offset, prefix, screen, state, sort, retry]);

  async function start() {
    setStarting(true);
    setError('');
    try {
      const job = await idxRequest<MarketScan>('', { method: 'POST' });
      setOffset(0);
      const next = new URLSearchParams(params);
      next.set('scan', String(job.id));
      setParams(next);
      setRetry(value => value + 1);
    } catch (err) { setError((err as Error).message); }
    finally { setStarting(false); }
  }

  return <GlassPanel className="space-y-4 p-4 text-sm text-[#355674]">
    <div className="flex flex-wrap items-center gap-3">
      <button className={control} onClick={start} disabled={starting}>Pindai seluruh pasar</button>
      {page && <span role="status">{page.job.processed} / {page.job.total} ticker dipindai · Target sesi {page.job.expected}</span>}
    </div>
    {import.meta.env.VITE_DESCHART_IDX_SNAPSHOT === '1' &&
      <p>Data historis dimuat saat layanan menyala. Pindai kembali untuk membuat hasil baru setelah layanan dimulai ulang.</p>}
    {scan && loading && !error && <p role="status">Memuat hasil pemindaian…</p>}
    {error && <div className="flex flex-wrap items-center gap-2">
      <p role="alert">{error}</p>
      {scan && <button className={control} onClick={() => setRetry(value => value + 1)}>Muat ulang hasil</button>}
    </div>}
    {page && <>
      <p>{page.job.historical ? 'Uji historis privat' : 'Feed berlisensi'} · {page.job.source}</p>
      <button className={control} onClick={() => void downloadCoverage(page.job.id).catch(err => setError(err.message))}>
        Unduh cakupan CSV
      </button>
      <p>Terkini {page.counts.current ?? 0} · Historis {page.counts.stale ?? 0} · Tidak tersedia {page.counts.unavailable ?? 0} · Belum terverifikasi {page.counts.unverified ?? 0}</p>
      <p>Indikator dihitung dari OHLCV. Sinyal perdagangan tetap memerlukan nilai transaksi reguler dan pemeriksaan strategi.</p>
    </>}
    {page?.job.status === 'complete' && <div className="flex flex-wrap gap-2">
      <input className={control} aria-label="Cari ticker pasar" placeholder="Cari kode saham" value={prefix} maxLength={6}
        onChange={e => { setOffset(0); setPrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '')); }} />
      <select className={control} aria-label="Status data" value={state} onChange={e => { setOffset(0); setState(e.target.value); }}>
        <option value="all">Semua status</option>
        {Object.entries(freshnessLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
      <select className={control} aria-label="Filter teknikal" value={screen} onChange={e => { setOffset(0); setScreen(e.target.value); }}>
        <option value="all">Semua ticker</option><option value="oversold">RSI di bawah 30</option>
        <option value="ma">MA20 di atas MA50</option><option value="stoch">Stochastic K di atas D</option>
      </select>
      <select className={control} aria-label="Urutkan hasil" value={sort} onChange={e => { setOffset(0); setSort(e.target.value); }}>
        <option value="ticker">Kode saham A–Z</option>
        <option value="latest">Sesi terakhir terbaru</option>
        <option value="rsi">RSI terendah</option>
      </select>
    </div>}
    {page?.job.status === 'complete' && !loading && !error && <><div className="overflow-x-auto"><table className="w-full text-left tabular-nums">
      <thead><tr>{['Ticker', 'Status pada sesi target', 'Sesi terakhir', 'Candle', 'MA20', 'MA50',
        `RSI (${page.job.period})`, '%K', '%D'].map(title => <th key={title} className="whitespace-nowrap p-2">{title}</th>)}</tr></thead>
      <tbody>{page.rows.map(row => <tr className="border-t border-[#C8D8E8]" key={row.ticker}>
        <td className="p-2"><Link className="font-semibold underline" to={`/stocks/${row.ticker}?idx_scan=${page.job.id}`}>{row.ticker}</Link></td>
        <td className="p-2">{freshnessLabels[row.freshness]}{row.reason && <small className="block">{marketReason(row.reason)}</small>}</td>
        <td className="whitespace-nowrap p-2">{row.last_session ?? '—'}</td><td className="p-2">{row.bars}</td>
        {[row.ma20,row.ma50,row.rsi,row.k,row.d].map((v,i) => <td key={i} className="p-2">{v === null ? '—' : format.format(v)}</td>)}
      </tr>)}</tbody></table></div>
      <div className="flex flex-wrap items-center gap-3">
        <button className={control} disabled={!offset} onClick={() => setOffset(offset - 50)}>Sebelumnya</button>
        <span>{page.total ? `${offset + 1}–${offset + page.rows.length} dari ${page.total}` : 'Belum ada hasil'}</span>
        <button className={control} disabled={offset + 50 >= page.total} onClick={() => setOffset(offset + 50)}>Berikutnya</button>
      </div>
    </>}
  </GlassPanel>;
}
