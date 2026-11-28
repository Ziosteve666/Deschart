import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronDown, Info } from 'lucide-react';
import { GlassPanel } from '../../components/glass/GlassPrimitives';
import { cn } from '../../lib/formatters';
import { b3Enabled } from '../../services/b3';
import { MarketTechnical } from './MarketTechnical';
import { idxEnabled } from '../../services/idx';
import { B3Screener } from './B3Screener';
import { ManualScanTab } from './ManualScanTab';
import { RsiDivergenceTab, type RsiFilterState } from './RsiDivergenceTab';
import { StochasticTab, type StochasticFilterState } from './StochasticTab';

type ScreenerTabKey = 'stochastic' | 'rsi' | 'manual' | 'market';

export function ScreenerPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');

  const [activeTab, setActiveTab] = useState<ScreenerTabKey>(() => {
    if (tabParam === 'rsi' || tabParam === 'manual' || (idxEnabled && tabParam === 'market')) return tabParam;
    return 'stochastic';
  });

  const [futureMenuOpen, setFutureMenuOpen] = useState(false);

  // Independent preserved filter states per screener tab
  const [stochFilters, setStochFilters] = useState<StochasticFilterState>({
    signal: 'ALL',
    search: '',
    sortBy: 'AGE',
  });

  const [rsiFilters, setRsiFilters] = useState<RsiFilterState>({
    direction: 'ALL',
    status: 'ALL',
    search: '',
    sortBy: 'T2_DESC',
  });

  useEffect(() => {
    if (tabParam === 'stochastic' || tabParam === 'rsi' || tabParam === 'manual' || (idxEnabled && tabParam === 'market')) {
      setActiveTab(tabParam);
    }
  }, [tabParam]);

  const selectTab = (tab: ScreenerTabKey) => {
    setActiveTab(tab);
    const next = new URLSearchParams(searchParams);
    next.set('tab', tab);
    setSearchParams(next, { replace: true });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#223042]">
            Screener Saham BEI
          </h1>
          <p className="mt-1 text-sm text-[#617287]">
            {b3Enabled
              ? 'Lihat sinyal Stochastic dan RSI Divergence, atau mulai pemindaian saham.'
              : 'Saring kandidat saham berdasarkan sinyal Stochastic, RSI Divergence, atau jalankan simulasi Manual Scan.'}
          </p>
        </div>

        {/* Compact Subtab Bar + Future Engine Selector */}
        <div className="relative flex flex-wrap items-center gap-1.5 rounded-2xl glass-panel p-1.5">
          {(
            [
              { id: 'stochastic', label: 'Stochastic' },
              { id: 'rsi', label: 'RSI Divergence' },
              { id: 'manual', label: 'Manual Scan' },
              ...(idxEnabled ? [{ id: 'market', label: 'Teknikal pasar' }] : []),
            ] as Array<{ id: ScreenerTabKey; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => selectTab(t.id)}
              aria-pressed={activeTab === t.id}
              className={cn(
                'rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0',
                activeTab === t.id
                  ? 'bg-[#4A7296] text-white shadow-xs'
                  : 'text-[#355674] hover:bg-white/65'
              )}
            >
              {t.label}
            </button>
          ))}

          <button
            type="button"
            onClick={() => setFutureMenuOpen((o) => !o)}
            aria-expanded={futureMenuOpen}
            className="inline-flex items-center gap-1 rounded-xl px-2.5 py-2 text-xs font-medium text-[#617287] hover:bg-white/65 hover:text-[#223042] whitespace-nowrap shrink-0"
          >
            <span>Lainnya</span>
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          {futureMenuOpen && (
            <GlassPanel
              strong
              className="absolute right-0 top-full z-30 mt-2 w-72 rounded-2xl glass-popover p-3.5 text-xs"
            >
              <div className="flex items-start gap-2 text-[#355674]">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#4A7296]" aria-hidden="true" />
                <div>
                  <p className="font-semibold text-[#223042]">
                    {b3Enabled ? 'Pilihan Screener lainnya' : 'Kapasitas Ekstensi Mesin Screener'}
                  </p>
                  <p className="mt-1 leading-relaxed text-[#617287]">
                    {b3Enabled
                      ? 'Pilihan analisis lain belum tersedia.'
                      : 'Arsitektur tab ini siap menampung mesin screener tambahan dari backend Python Zio-Quant tanpa memperluas navigasi global.'}
                  </p>
                </div>
              </div>
            </GlassPanel>
          )}
        </div>
      </div>

      {idxEnabled && activeTab === 'market' && <MarketTechnical />}
      {b3Enabled && activeTab !== 'market' && <B3Screener tab={activeTab} />}

      {!b3Enabled && activeTab === 'stochastic' && (
        <StochasticTab
          filters={stochFilters}
          onChangeFilters={setStochFilters}
          onGoToManualScan={() => selectTab('manual')}
        />
      )}

      {!b3Enabled && activeTab === 'rsi' && (
        <RsiDivergenceTab
          filters={rsiFilters}
          onChangeFilters={setRsiFilters}
          onGoToManualScan={() => selectTab('manual')}
        />
      )}

      {!b3Enabled && activeTab === 'manual' && (
        <ManualScanTab onOpenResults={(target) => selectTab(target)} />
      )}
    </div>
  );
}
