import { useEffect, useState } from 'react';
import { Check, Save, Trash2 } from 'lucide-react';
import { GlassPanel } from '../../components/glass/GlassPrimitives';
import { formatDateTimeWib } from '../../lib/formatters';
import { services } from '../../services';
import { useAuth } from '../../context/AuthContext';
import { b4Enabled } from '../../services/b4/client';
import { ChartImageArchive } from './ChartImageArchive';
import { getNote, saveNote } from '../../services/b4/research';

export function NotesTab({ ticker }: { ticker: string }) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [ready, setReady] = useState(!b4Enabled);
  const [content, setContent] = useState('');
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setReady(false);
    setStatus('idle');
    setFeedback(null);
    async function load() {
      try {
        let note;
        if (b4Enabled) {
          if (!userId) return;
          note = await getNote(userId, ticker);
        } else {
          const result = services.notes.getByTicker(ticker);
          if (result.error) throw new Error(result.error);
          note = result.note;
        }
        if (!active) return;
        setContent(note?.content ?? '');
        setUpdatedAt(note?.updatedAt ?? null);
        setReady(true);
      } catch (err) {
        if (!active) return;
        setStatus('error');
        setFeedback(err instanceof Error ? err.message : 'Catatan belum dapat dimuat.');
        if (!b4Enabled) {
          setContent('');
          setUpdatedAt(null);
          setReady(true);
        }
      }
    }
    void load();
    return () => { active = false; };
  }, [ticker, userId]);

  const handleSave = async (next: string) => {
    if (!ready || status === 'saving') return;
    setStatus('saving');
    try {
      let note;
      if (b4Enabled && userId) {
        note = await saveNote(userId, ticker, next);
      } else if (!b4Enabled) {
        const result = services.notes.saveByTicker(ticker, next);
        if (result.error || !result.note) throw new Error(result.error ?? 'Gagal menyimpan catatan.');
        note = result.note;
      }
      if (!note) throw new Error('Silakan masuk kembali.');
      setContent(next);
      setUpdatedAt(note.updatedAt);
      setStatus('saved');
      setFeedback(next ? b4Enabled ? 'Catatan tersimpan di akun.' : 'Catatan tersimpan di penyimpanan lokal browser.'
        : 'Catatan dikosongkan dan disimpan.');
    } catch (err) {
      setStatus('error');
      setFeedback(err instanceof Error ? err.message : 'Gagal menyimpan catatan.');
    }
  };

  return (
    <div className="space-y-4">
    <GlassPanel crisp className="p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-[#223042]">
            Catatan Riset · {ticker}
          </h2>
          <p className="mt-0.5 text-xs text-[#617287]">
            {b4Enabled ? 'Tersimpan di akun untuk setiap kode saham.' : 'Tersimpan terpisah per kode saham di browser ini (tidak disinkronkan antar perangkat).'}
          </p>
        </div>
        {updatedAt && (
          <span className="font-mono text-[11px] tabular-nums text-[#617287]">
            Diperbarui: {formatDateTimeWib(updatedAt)}
          </span>
        )}
      </div>

      <div>
        <label htmlFor={`note-textarea-${ticker}`} className="sr-only">
          Catatan analisis untuk {ticker}
        </label>
        <textarea
          id={`note-textarea-${ticker}`}
          rows={7}
          disabled={!ready || status === 'saving'}
          maxLength={b4Enabled ? 10000 : undefined}
          value={content}
          onChange={(e) => {
            setContent(e.target.value);
            if (status === 'saved') setStatus('idle');
          }}
          placeholder={`Tulis catatan analisis, area harga pantauan, atau pengingat risiko untuk ${ticker}...`}
          className="glass-input w-full rounded-xl p-3.5 text-sm leading-relaxed text-[#223042]"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs" aria-live="polite">
          {status === 'saved' && feedback && (
            <span className="inline-flex items-center gap-1 font-semibold text-[#13856E]">
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{feedback}</span>
            </span>
          )}
          {status === 'error' && feedback && (
            <span className="font-semibold text-[#C85D68]">{feedback}</span>
          )}
          {ready && status === 'idle' && content.trim().length === 0 && (
            <span className="text-[#617287]">Belum ada catatan untuk {ticker}.</span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {content.length > 0 && (
            <button
              type="button"
              disabled={!ready || status === 'saving'}
              onClick={() => void handleSave('')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#C8D8E8] bg-white px-3 py-2 text-xs font-semibold text-[#617287] hover:text-[#9B3B45]"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Kosongkan</span>
            </button>
          )}
          <button
            type="button"
            disabled={!ready || status === 'saving'}
            onClick={() => void handleSave(content)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#4A7296] px-4 py-2 text-xs font-semibold text-white hover:bg-[#355674]"
          >
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{status === 'saving' ? 'Menyimpan...' : 'Simpan Catatan'}</span>
          </button>
        </div>
      </div>
    </GlassPanel>
    {b4Enabled && userId && <ChartImageArchive key={userId + ticker} userId={userId} ticker={ticker} />}
    </div>
  );
}
