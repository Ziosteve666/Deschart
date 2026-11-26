import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { GlassPanel } from '../../components/glass/GlassPrimitives';
import { formatWib } from '../../services/b3';
import { requireSupabase } from '../../services/b4/client';

interface Revision {
  version: number;
  period: number;
  changed_by: string | null;
  created_at: string;
}

const control = 'rounded-xl bg-[#4A7296] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50';

export function HqRsiSettings() {
  const [history, setHistory] = useState<Revision[]>([]);
  const [period, setPeriod] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const current = history[0];

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await requireSupabase().rpc('b4_rsi_history');
      if (result.error || !Array.isArray(result.data) || !result.data.length) {
        throw new Error('Riwayat konfigurasi belum dapat dibuka. Periksa hak akses.');
      }
      setHistory(result.data);
      setPeriod(String(result.data[0].period));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Riwayat konfigurasi belum dapat dibuka.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving || loading || !current) return;
    const next = Number(period);
    if (!Number.isInteger(next) || next < 2 || next > 256) {
      setError('Masukkan bilangan bulat dari 2 sampai 256.');
      return;
    }
    setSaving(true);
    setError('');
    setStatus('');
    try {
      const result = await requireSupabase().rpc('b4_change_rsi', { requested: next, expected: current.version });
      if (result.error?.code === 'PT409') {
        await load();
        throw new Error('Revisi sudah diubah. Periksa nilai terbaru sebelum menyimpan kembali.');
      }
      if (result.error) throw new Error('Periode RSI belum dapat disimpan. Periksa hak akses.');
      setStatus(`Periode RSI ${next} tersimpan pada revisi ${result.data}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Periode RSI belum dapat disimpan.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-[#223042]">Developer Headquarter</h1>
        <p className="mt-1 text-sm text-[#617287]">Konfigurasi analisis RSI Wilder</p>
      </header>
      <GlassPanel strong className="space-y-4 p-5 sm:p-6">
        <h2 className="font-semibold text-[#223042]">Periode RSI</h2>
        <p className="text-sm text-[#4E6178]">
          Nilai awal 10. Setiap revisi berlaku untuk analisis baru. Arsip menyimpan periode saat analisis dibuat.
        </p>
        {current ? (
          <form onSubmit={save} className="flex flex-wrap items-end gap-3">
            <label className="grid gap-1 text-sm font-semibold text-[#355674]">
              Periode RSI
              <input type="number" className="glass-input w-28 p-2 text-sm" min={2} max={256} step={1} required
                value={period} onChange={(event) => setPeriod(event.target.value)} disabled={loading || saving} />
            </label>
            <button type="submit" className={control} disabled={loading || saving || Number(period) === current.period}>
              {saving ? 'Menyimpan...' : 'Simpan Periode'}
            </button>
          </form>
        ) : loading ? <p role="status" className="text-sm">Memuat konfigurasi...</p>
          : <button type="button" className={control} onClick={() => { setError(''); void load(); }}>Muat ulang</button>}
        {status && <p role="status" className="text-sm text-[#13856E]">{status}</p>}
        {error && <p role="alert" className="text-sm text-[#9B3B45]">{error}</p>}
      </GlassPanel>
      {history.length > 0 && (
        <GlassPanel className="space-y-3 p-5 sm:p-6">
          <h2 className="font-semibold text-[#223042]">Riwayat Revisi</h2>
          <ul className="divide-y divide-[#C8D8E8]">
            {history.map((revision) => (
              <li key={revision.version} className="flex flex-wrap justify-between gap-2 py-3 text-sm text-[#355674]">
                <span className="font-semibold">Revisi {revision.version} · RSI {revision.period}</span>
                <span>{formatWib(revision.created_at)}</span>
                <span className="w-full break-all text-xs">{revision.changed_by ?? 'Konfigurasi awal'}</span>
              </li>
            ))}
          </ul>
        </GlassPanel>
      )}
    </div>
  );
}
