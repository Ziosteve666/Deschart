import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import {
  DemoBadge,
  GlassPanel,
  RiskDisclaimerBox,
} from '../../components/glass/GlassPrimitives';
import { cn, formatDateTimeWib } from '../../lib/formatters';
import type { StockSignalDetail } from '../../types/domain';

export function SignalsTab({
  signals,
}: {
  signals: StockSignalDetail | null;
}) {
  const [showTechStoch, setShowTechStoch] = useState(false);
  const [showTechRsi, setShowTechRsi] = useState(false);

  if (!signals) {
    return (
      <GlassPanel crisp className="p-6 text-center text-sm text-[#617287]">
        Data sinyal teknikal tidak tersedia untuk saham ini.
      </GlassPanel>
    );
  }

  const { stochastic, rsiDivergence } = signals;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-bold text-[#223042]">
          Analisis Sinyal Teknikal
        </h2>
        <DemoBadge label="DATA DEMO" />
      </div>

      {/* Stochastic Section */}
      <GlassPanel crisp className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-[#617287]">
              Stochastic Momentum (10, 5, 5)
            </p>
            <h3 className="mt-0.5 text-base font-bold text-[#223042]">
              {stochastic.statusLabel}
            </h3>
          </div>
          <span
            className={cn(
              'rounded-md border px-2 py-0.5 text-xs font-semibold',
              !stochastic.available
                ? 'border-[#C8D8E8] bg-white text-[#617287]'
                : stochastic.signalType === 'DEAD_CROSS'
                  ? 'border-[#C85D68]/35 bg-[#C85D68]/10 text-[#9B3B45]'
                  : stochastic.signalType === 'GOLDEN_CROSS'
                    ? 'border-[#13856E]/30 bg-[#13856E]/10 text-[#0F6956]'
                    : 'border-[#D5A04A]/40 bg-[#D5A04A]/14 text-[#8A6118]'
            )}
          >
            {stochastic.available ? stochastic.dataFreshness : 'Tidak Aktif'}
          </span>
        </div>

        <p className="mt-3 text-sm leading-relaxed text-[#355674]">
          {stochastic.explanationId}
        </p>

        {stochastic.supportingConditions.length > 0 && (
          <div className="mt-3 space-y-1">
            <p className="text-xs font-semibold text-[#223042]">
              Kondisi Pendukung
            </p>
            <ul className="list-disc pl-4 text-xs leading-relaxed text-[#617287] space-y-1">
              {stochastic.supportingConditions.map((cond) => (
                <li key={cond}>{cond}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-3 rounded-xl border border-[#D5A04A]/35 bg-[#D5A04A]/10 p-3 text-xs text-[#6D4B12]">
          <p className="font-semibold">Catatan Risiko & Batasan</p>
          <ul className="mt-1 list-disc pl-4 space-y-0.5">
            {stochastic.riskNotes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#C8D8E8]/55 pt-3 text-xs text-[#617287]">
          <span className="font-mono tabular-nums">
            Update: {formatDateTimeWib(stochastic.timestamp)}
          </span>
          {stochastic.technicalMeta && (
            <button
              type="button"
              onClick={() => setShowTechStoch((v) => !v)}
              className="inline-flex items-center gap-1 font-semibold text-[#4A7296] hover:text-[#223042]"
            >
              <span>Detail Teknis</span>
              {showTechStoch ? (
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          )}
        </div>

        {showTechStoch && stochastic.technicalMeta && (
          <div className="mt-2 rounded-lg bg-[#EEF3F8] p-3 font-mono text-xs tabular-nums text-[#355674]">
            Parameter: {stochastic.technicalMeta.params} · %K ={' '}
            {stochastic.technicalMeta.kValue.toFixed(2)} · %D ={' '}
            {stochastic.technicalMeta.dValue.toFixed(2)}
          </div>
        )}
      </GlassPanel>

      {/* RSI Divergence Section */}
      <GlassPanel crisp className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-[#617287]">
              RSI Divergence
            </p>
            <h3 className="mt-0.5 text-base font-bold text-[#223042]">
              {rsiDivergence.statusLabel}
            </h3>
          </div>
          <span
            className={cn(
              'rounded-md border px-2 py-0.5 text-xs font-semibold',
              !rsiDivergence.available
                ? 'border-[#C8D8E8] bg-white text-[#617287]'
                : rsiDivergence.direction === 'BULLISH'
                  ? 'border-[#13856E]/30 bg-[#13856E]/10 text-[#0F6956]'
                  : 'border-[#C85D68]/35 bg-[#C85D68]/10 text-[#9B3B45]'
            )}
          >
            {rsiDivergence.available ? rsiDivergence.dataFreshness : 'Tidak Aktif'}
          </span>
        </div>

        <p className="mt-3 text-sm leading-relaxed text-[#355674]">
          {rsiDivergence.explanationId}
        </p>

        {rsiDivergence.supportingConditions.length > 0 && (
          <div className="mt-3 space-y-1">
            <p className="text-xs font-semibold text-[#223042]">
              Kondisi Pendukung
            </p>
            <ul className="list-disc pl-4 text-xs leading-relaxed text-[#617287] space-y-1">
              {rsiDivergence.supportingConditions.map((cond) => (
                <li key={cond}>{cond}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-3 rounded-xl border border-[#D5A04A]/35 bg-[#D5A04A]/10 p-3 text-xs text-[#6D4B12]">
          <p className="font-semibold">Catatan Risiko & Invalidasi</p>
          <ul className="mt-1 list-disc pl-4 space-y-0.5">
            {rsiDivergence.riskNotes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#C8D8E8]/55 pt-3 text-xs text-[#617287]">
          <span className="font-mono tabular-nums">
            Update: {formatDateTimeWib(rsiDivergence.timestamp)}
          </span>
          {rsiDivergence.technicalMeta && (
            <button
              type="button"
              onClick={() => setShowTechRsi((v) => !v)}
              className="inline-flex items-center gap-1 font-semibold text-[#4A7296] hover:text-[#223042]"
            >
              <span>Detail Teknis</span>
              {showTechRsi ? (
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          )}
        </div>

        {showTechRsi && rsiDivergence.technicalMeta && (
          <div className="mt-2 rounded-lg bg-[#EEF3F8] p-3 font-mono text-xs tabular-nums text-[#355674]">
            T1: {rsiDivergence.technicalMeta.t1Date} (RSI{' '}
            {rsiDivergence.technicalMeta.rsiT1.toFixed(1)}) → T2:{' '}
            {rsiDivergence.technicalMeta.t2Date} (RSI{' '}
            {rsiDivergence.technicalMeta.rsiT2.toFixed(1)})
          </div>
        )}
      </GlassPanel>

      <RiskDisclaimerBox title="Bukan Rekomendasi Investasi">
        Sinyal di atas hanya alat bantu riset dari data demo. Pengambilan keputusan beli atau jual sepenuhnya menjadi tanggung jawab pengguna.
      </RiskDisclaimerBox>
    </div>
  );
}
