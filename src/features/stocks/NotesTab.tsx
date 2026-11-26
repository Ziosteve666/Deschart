import { useEffect, useState } from 'react';
import { Check, Save, Trash2 } from 'lucide-react';
import { GlassPanel } from '../../components/glass/GlassPrimitives';
import { formatDateTimeWib } from '../../lib/formatters';
import { services } from '../../services';

export function NotesTab({ ticker }: { ticker: string }) {
  const [content, setContent] = useState('');
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    const res = services.notes.getByTicker(ticker);
    if (res.error) {
      setStatus('error');
      setFeedback(res.error);
      setContent('');
      setUpdatedAt(null);
      return;
    }
    setContent(res.note?.content ?? '');
    setUpdatedAt(res.note?.updatedAt ?? null);
    setStatus('idle');
    setFeedback(null);
  }, [ticker]);

  const handleSave = () => {
    setStatus('saving');
    const res = services.notes.saveByTicker(ticker, content);
    if (res.error || !res.note) {
      setStatus('error');
      setFeedback(res.error ?? 'Gagal menyimpan catatan.');
      return;
    }
    setUpdatedAt(res.note.updatedAt);
    setStatus('saved');
    setFeedback(
      content.trim().length === 0
        ? 'Catatan kosong tersimpan lokal.'
        : 'Catatan tersimpan di penyimpanan lokal browser.'
    );
  };

  const handleClear = () => {
    setContent('');
    const res = services.notes.saveByTicker(ticker, '');
    if (res.note) {
      setUpdatedAt(res.note.updatedAt);
      setStatus('saved');
      setFeedback('Catatan dikosongkan dan disimpan.');
    }
  };

  return (
    <GlassPanel crisp className="p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-[#223042]">
            Catatan Riset · {ticker}
          </h2>
          <p className="mt-0.5 text-xs text-[#617287]">
            Tersimpan terpisah per kode saham di browser ini (tidak disinkronkan antar perangkat).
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
        <div className="text-xs">
          {status === 'saved' && feedback && (
            <span className="inline-flex items-center gap-1 font-semibold text-[#13856E]">
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{feedback}</span>
            </span>
          )}
          {status === 'error' && feedback && (
            <span className="font-semibold text-[#C85D68]">{feedback}</span>
          )}
          {status === 'idle' && content.trim().length === 0 && (
            <span className="text-[#617287]">Belum ada catatan untuk {ticker}.</span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {content.length > 0 && (
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#C8D8E8] bg-white px-3 py-2 text-xs font-semibold text-[#617287] hover:text-[#9B3B45]"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Kosongkan</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#4A7296] px-4 py-2 text-xs font-semibold text-white hover:bg-[#355674]"
          >
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{status === 'saving' ? 'Menyimpan...' : 'Simpan Catatan'}</span>
          </button>
        </div>
      </div>
    </GlassPanel>
  );
}
