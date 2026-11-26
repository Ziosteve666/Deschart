import { useState } from 'react';
import { ChevronDown, ChevronUp, Eye, EyeOff } from 'lucide-react';
import {
  DemoBadge,
  FinalityTag,
  GlassPanel,
  RiskDisclaimerBox,
} from '../../components/glass/GlassPrimitives';
import { cn, formatDateTimeWib, formatIdr, formatNumberId } from '../../lib/formatters';
import { formatWib, type AnalysisCard, type DataMode } from '../../services/b3';
import type {
  StockTradePlanBundle,
  TradeScenarioStatus,
  TradeScenarioType,
} from '../../types/domain';

function statusBadgeStyle(status: TradeScenarioStatus): string {
  if (status === 'SETUP_VALID') {
    return 'border-[#13856E]/35 bg-[#13856E]/10 text-[#0F6956]';
  }
  if (status === 'BLOCKED') {
    return 'border-[#C85D68]/40 bg-[#C85D68]/12 text-[#8E2A35]';
  }
  if (status === 'WAITING') {
    return 'border-[#D5A04A]/45 bg-[#D5A04A]/14 text-[#8A6118]';
  }
  return 'border-[#C8D8E8] bg-white text-[#617287]';
}

export function TradePlannerTab({
  bundle,
  selectedScenario,
  onSelectScenario,
  showOverlays,
  onToggleOverlays,
  backend,
}: {
  bundle: StockTradePlanBundle | null;
  selectedScenario: TradeScenarioType;
  onSelectScenario: (s: TradeScenarioType) => void;
  showOverlays: boolean;
  onToggleOverlays: () => void;
  backend?: { mode: DataMode; cards: AnalysisCard[] };
}) {
  const [riskExpanded, setRiskExpanded] = useState(true);

  if (!bundle) {
    return (
      <GlassPanel crisp className="p-6 text-center text-sm text-[#617287]">
        Skenario Trade Planner tidak tersedia untuk ticker ini.
      </GlassPanel>
    );
  }

  const plan = bundle[selectedScenario];
  const detail = backend?.cards.find((card) => card.title === selectedScenario);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-base font-bold text-[#223042]">
            Trade Planner (BOW / BOB)
          </h2>
          {(!backend || backend.mode === 'fixture') && <DemoBadge label={backend ? 'DATA UJI SINTETIS' : 'DATA DEMO'} />}
        </div>

        <button
          type="button"
          onClick={onToggleOverlays}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap',
            showOverlays
              ? 'border-[#4A7296]/35 bg-[#DCE9F5] text-[#223042]'
              : 'border-[#C8D8E8] bg-white/80 text-[#617287]'
          )}
        >
          {showOverlays ? (
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span>{showOverlays ? 'Overlay Chart: Aktif' : 'Overlay Chart: Sembunyi'}</span>
        </button>
      </div>

      {/* Scenario Switcher */}
      <div className="grid grid-cols-2 gap-2 rounded-2xl glass-panel p-1.5">
        {(['BOW', 'BOB'] as const).map((sc) => {
          const item = bundle[sc];
          const active = selectedScenario === sc;
          return (
            <button
              key={sc}
              type="button"
              onClick={() => onSelectScenario(sc)}
              className={cn(
                'rounded-xl px-3 py-2.5 text-left transition-colors',
                active
                  ? 'bg-[#4A7296] text-white shadow-xs'
                  : 'text-[#355674] hover:bg-white/70'
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-bold">{sc}</span>
                <span
                  className={cn(
                    'text-[10px] font-semibold',
                    active ? 'text-white/90' : 'text-[#617287]'
                  )}
                >
                  {backend ? item.statusLabelId : item.status}
                </span>
              </div>
              <p
                className={cn(
                  'mt-0.5 truncate text-[11px]',
                  active ? 'text-white/85' : 'text-[#617287]'
                )}
              >
                {sc === 'BOW' ? 'Buy on Weakness' : 'Buy on Breakout'}
              </p>
            </button>
          );
        })}
      </div>

      <GlassPanel crisp className="p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-xs font-medium text-[#617287]">{plan.titleId}</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <span
                className={cn(
                  'inline-flex rounded-md border px-2.5 py-1 text-xs font-bold',
                  statusBadgeStyle(plan.status)
                )}
              >
                {backend ? plan.statusLabelId : `${plan.status} · ${plan.statusLabelId}`}
              </span>
              <FinalityTag finality={plan.candleFinality} />
            </div>
          </div>
        </div>

        {/* CRITICAL WARNINGS ALWAYS ABOVE TARGETS */}
        {plan.criticalWarnings.length > 0 && (
          <RiskDisclaimerBox
            title={
              plan.status === 'BLOCKED'
                ? 'Peringatan Kritis: Skenario Diblokir'
                : 'Peringatan Risiko Utama'
            }
            variant={plan.status === 'BLOCKED' ? 'danger' : 'warning'}
          >
            <ul className="list-disc pl-4 text-xs space-y-1">
              {plan.criticalWarnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </RiskDisclaimerBox>
        )}

        {detail && <div className="space-y-1 text-sm text-[#355674]">
          <p>{detail.detail}</p>
          {detail.trend && <p>{detail.trend}</p>}
          {detail.support !== undefined && <p>Support {formatIdr(detail.support)}</p>}
          {detail.resistance !== undefined && <p>Resistance {formatIdr(detail.resistance)}</p>}
          {detail.entry !== undefined && <p>Entry bersyarat {formatIdr(detail.entry)}</p>}
          {detail.gross_rr !== undefined && <p>Risk/Reward kotor {formatNumberId(detail.gross_rr, 2)}</p>}
          {detail.breakout_volume_ratio !== undefined && <p>Volume breakout {formatNumberId(detail.breakout_volume_ratio, 2)}× median 20 sesi sebelumnya</p>}
        </div>}

        {/* Levels Grid */}
        {plan.status === 'DATA_UNAVAILABLE' || !plan.entryZone ? (
          <div className="rounded-xl border border-[#C8D8E8] bg-[#EEF3F8]/70 p-4 text-xs text-[#355674]">
            {backend ? 'Level harga belum lengkap untuk skenario ini.' : <>Level harga Entry, Stop Loss, dan Target tidak ditampilkan karena status skenario <strong>DATA_UNAVAILABLE</strong>.</>}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-[#C8D8E8]/80 bg-[#EEF3F8]/60 p-3">
              <p className="text-[11px] font-medium text-[#617287]">Zona Entry</p>
              <p className="mt-1 font-mono text-sm font-bold tabular-nums text-[#223042]">
                {formatIdr(plan.entryZone.min)} – {formatIdr(plan.entryZone.max)}
              </p>
            </div>
            <div className="rounded-xl border border-[#C85D68]/35 bg-[#C85D68]/8 p-3">
              <p className="text-[11px] font-medium text-[#9B3B45]">Stop Loss (Batas Risiko)</p>
              <p className="mt-1 font-mono text-sm font-bold tabular-nums text-[#8E2A35]">
                {formatIdr(plan.stopLoss)}
              </p>
            </div>
            <div className="rounded-xl border border-[#C8D8E8]/80 bg-[#EEF3F8]/60 p-3">
              <p className="text-[11px] font-medium text-[#617287]">{backend ? 'Risk/Reward bersih' : 'Risk / Reward'}</p>
              <p className="mt-1 font-mono text-sm font-bold tabular-nums text-[#355674]">
                {plan.riskRewardRatio ?? '—'}
              </p>
            </div>
            <div className="rounded-xl border border-[#13856E]/30 bg-[#13856E]/8 p-3">
              <p className="text-[11px] font-medium text-[#0F6956]">Target 1 (TP1)</p>
              <p className="mt-1 font-mono text-sm font-bold tabular-nums text-[#0F6956]">
                {formatIdr(plan.tp1)}
              </p>
            </div>
            <div className="rounded-xl border border-[#13856E]/30 bg-[#13856E]/8 p-3">
              <p className="text-[11px] font-medium text-[#0F6956]">Target 2 (TP2)</p>
              <p className="mt-1 font-mono text-sm font-bold tabular-nums text-[#0F6956]">
                {formatIdr(plan.tp2)}
              </p>
            </div>
          </div>
        )}

        {/* Supporting Conditions */}
        {plan.supportingConditions.length > 0 && (
          <div>
            <p className="text-xs font-semibold text-[#223042]">
              Kondisi Pendukung Skenario
            </p>
            <ul className="mt-1.5 list-disc pl-4 text-xs leading-relaxed text-[#355674] space-y-1">
              {plan.supportingConditions.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Expandable Risk & Invalidation Details */}
        <div className="border-t border-[#C8D8E8]/60 pt-3">
          <button
            type="button"
            onClick={() => setRiskExpanded((v) => !v)}
            aria-expanded={riskExpanded}
            className="flex w-full items-center justify-between text-xs font-semibold text-[#355674] hover:text-[#223042]"
          >
            <span>Kondisi Invalidasi & Rincian Risiko</span>
            {riskExpanded ? (
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          {riskExpanded && (
            <ul className="mt-2 list-disc pl-4 text-xs leading-relaxed text-[#617287] space-y-1">
              {plan.invalidationConditions.map((inv) => (
                <li key={inv}>{inv}</li>
              ))}
            </ul>
          )}
        </div>

        <div className="border-t border-[#C8D8E8]/60 pt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#617287]">
          <span className="font-mono tabular-nums">
            Timestamp harga: {backend ? formatWib(plan.priceTimestamp) : formatDateTimeWib(plan.priceTimestamp)}
          </span>
          <span>
            Eksekusi order hanya dilakukan melalui aplikasi sekuritas pilihan kamu.
          </span>
        </div>
      </GlassPanel>
    </div>
  );
}
