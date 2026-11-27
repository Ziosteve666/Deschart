import { useEffect, useState } from 'react';
import { GlassPanel } from '../../components/glass/GlassPrimitives';
import { formatDateTimeWib } from '../../lib/formatters';
import { deleteChartImage, loadChartImage } from '../../services/b7/chartImages';

export function ChartImageArchive({ ticker, userId }: { ticker: string; userId: string }) {
  const [image, setImage] = useState<Awaited<ReturnType<typeof loadChartImage>>>();
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    setImage(undefined);
    setError('');
    void loadChartImage(userId, ticker).then(
      data => { if (active) setImage(data); },
      err => { if (active) setError((err as Error).message); },
    );
    return () => { active = false; };
  }, [userId, ticker, reload]);

  async function remove() {
    if (!confirm || busy) return;
    setBusy(true);
    setError('');
    try {
      await deleteChartImage(userId, ticker);
      setImage(null);
      setConfirm(false);
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }
  return <GlassPanel crisp className="space-y-3 p-4">
    <h2 className="font-semibold text-[#223042]">Foto Grafik</h2>
    {error && <p role="alert" className="text-sm text-rose-900">{error}</p>}
    {image === undefined && (error
      ? <button type="button" className="text-sm font-semibold text-[#355674] underline" onClick={() => setReload(n => n + 1)}>Muat ulang foto</button>
      : <p role="status" className="text-sm text-[#4E6178]">Memuat foto grafik…</p>)}
    {image === null && <p className="text-sm text-[#4E6178]">Belum ada foto. Gunakan Simpan Foto Grafik pada panel chart.</p>}
    {image && <>
      <img src={image.src} alt={`Foto grafik tersimpan untuk ${ticker}`} className="w-full rounded-lg border border-[#4a7296]/25" />
      <p className="text-sm text-[#4E6178]">Disimpan {formatDateTimeWib(image.timestamp)}{image.synthetic ? ' · Data uji sintetis' : ''}</p>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex min-h-11 items-center gap-2 text-sm text-[#223042]">
          <input type="checkbox" checked={confirm} onChange={event => setConfirm(event.target.checked)} /> Konfirmasi hapus foto
        </label>
        <button type="button" disabled={!confirm || busy} onClick={() => void remove()}
          className="min-h-11 rounded-lg border border-rose-200 px-3 text-sm font-semibold text-rose-900 disabled:opacity-40">Hapus foto</button>
      </div>
    </>}
  </GlassPanel>;
}
