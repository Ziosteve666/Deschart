import type { ReactNode } from 'react';
import { GlassPanel } from '../../../components/glass/GlassPrimitives';
import { formatDateTimeWib } from '../../../lib/formatters';
import { durations } from '../../../services/b7/client';
import { Feedback, secondary } from '../../membership/LiveMembership';

export const compact = 'space-y-3 p-4 sm:p-5';
export const small = 'text-sm text-[#4E6178]';
export const labelClass = 'grid min-w-0 gap-1 text-sm font-medium text-[#223042]';
export const time = (value: string | null | undefined) => value ? formatDateTimeWib(value) : '—';

export function Panel({ title, children }: { title: string; children: ReactNode }) {
  return <GlassPanel className={compact}><h2 className="text-lg font-semibold">{title}</h2>{children}</GlassPanel>;
}

export function LoadState({ loading, error, reload }: { loading: boolean; error?: string; reload: () => void }) {
  return <>
    {loading && <p role="status" className={small}>Memuat data…</p>}
    {error && <div className="space-y-2"><Feedback error={error} /><button type="button" className={secondary} onClick={reload}>Muat ulang</button></div>}
  </>;
}

export function Pagination({ offset, next, onChange }: {
  offset: number; next: number | null; onChange: (value: number) => void;
}) {
  return (offset > 0 || next !== null) && <div className="flex flex-wrap gap-2" aria-label="Halaman hasil">
    {offset > 0 && <button type="button" className={secondary} onClick={() => onChange(offset - 50)}>Sebelumnya</button>}
    {next !== null && <button type="button" className={secondary} onClick={() => onChange(next)}>Berikutnya</button>}
  </div>;
}

export function DurationOptions() {
  return <>{durations.map(duration => <option key={duration} value={duration}>{duration} bulan</option>)}</>;
}
