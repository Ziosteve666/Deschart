import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { GlassPanel } from '../../components/glass/GlassPrimitives';
import { b3, formatSession, formatWib, stockPath, type CorporateEvent, type CorporateFeed } from '../../services/b3';

const titles: Record<CorporateEvent['kind'], string> = {
  split: 'Pemecahan saham',
  reverse_split: 'Penggabungan saham',
  dividend: 'Dividen',
  rights_issue: 'Penerbitan hak memesan efek',
  symbol_change: 'Perubahan kode saham',
  suspension: 'Suspensi perdagangan',
  other: 'Aksi korporasi lainnya',
};

export function OfficialCorporateActions() {
  const [feed, setFeed] = useState<CorporateFeed | null>(null);
  const [page, setPage] = useState<{ offset: number; revision?: string }>({ offset: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    b3.corporateActions(page.offset, controller.signal, page.revision).then((data) => {
      if (controller.signal.aborted) return;
      setFeed((previous) => data.status === 'available' && previous?.status === 'available' && page.offset
        ? { ...data, events: [...previous.events, ...data.events] }
        : data);
    }).catch((err: unknown) => {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Agenda belum dapat dimuat.');
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [page]);

  function reload() {
    setFeed(null);
    setPage({ offset: 0 });
  }

  return <div className="space-y-4">
    <GlassPanel className="space-y-2 p-5 sm:p-6">
      <h1 className="text-2xl font-bold text-[#223042]">Corporate Actions</h1>
      {loading && <p role="status" className="text-sm text-[#617287]">Memuat agenda resmi emiten…</p>}
      {error && <div className="text-sm text-[#9B3B45]">
        <p role="alert">{error}</p>
        <button type="button" className="mt-1 underline" onClick={reload}>Muat ulang</button>
      </div>}
      {feed?.status === 'unavailable' && !loading && <>
        <p className="text-sm text-[#617287]">Agenda resmi emiten belum tersedia pada sumber data ini.</p>
        <button type="button" className="text-sm font-semibold text-[#355674] underline" onClick={reload}>Muat ulang</button>
      </>}
      {feed?.status === 'available' && <>
        <p className="text-sm text-[#617287]">{feed.source} · {formatWib(feed.published_at)} · Revisi {feed.revision}</p>
        {feed.stale && <p className="text-sm text-[#8E2A35]">Publikasi ini berusia 7 hari atau lebih.</p>}
        {feed.events.length === 0 && <p className="text-sm text-[#617287]">Tidak ada agenda pada publikasi ini.</p>}
      </>}
    </GlassPanel>
    {feed?.status === 'available' && feed.events.length > 0 && <ul className="grid gap-3 md:grid-cols-2">
      {feed.events.map((event) => <li key={event.id}>
        <GlassPanel className="h-full space-y-1 p-4 text-sm text-[#355674]">
          <h2 className="font-semibold text-[#223042]">
            <Link className="font-mono underline" to={stockPath(event.ticker)}>{event.ticker}</Link> · {titles[event.kind]}
          </h2>
          <p>{event.status === 'cancelled' ? 'Dibatalkan' : 'Dikonfirmasi'} · Efektif {formatSession(event.effective_date)}</p>
          {event.cash_idr_per_share && <p>Rp {Number(event.cash_idr_per_share).toLocaleString('id-ID', { maximumFractionDigits: 8 })} per saham</p>}
          {event.ratio_from && event.ratio_to && <p>Rasio {event.ratio_from} : {event.ratio_to}</p>}
          {event.new_ticker && <p>Kode baru <Link className="underline" to={stockPath(event.new_ticker)}>{event.new_ticker}</Link></p>}
          <p className="break-words text-xs text-[#617287]">Pengumuman {event.source_ref} · {formatWib(event.announced_at)}</p>
        </GlassPanel>
      </li>)}
    </ul>}
    {feed?.status === 'available' && feed.next_offset !== null && !error && <button type="button"
      className="rounded-xl bg-[#4A7296] px-4 py-2 text-sm font-semibold text-white disabled:opacity-55"
      disabled={loading} onClick={() => setPage({ offset: feed.next_offset!, revision: feed.revision })}>
      Muat agenda berikutnya
    </button>}
  </div>;
}
