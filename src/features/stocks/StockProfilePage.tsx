import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Bookmark } from 'lucide-react';
import {
  DemoBadge,
  FinalityTag,
  GlassPanel,
} from '../../components/glass/GlassPrimitives';
import { usePreferences } from '../../context/PreferencesContext';
import { useWatchlist } from '../../context/WatchlistContext';
import {
  cn,
  formatDateTimeWib,
  formatIdr,
  formatPctSigned,
  formatTurnoverCompact,
} from '../../lib/formatters';
import { services } from '../../services';
import type {
  OhlcvCandle,
  StockSignalDetail,
  StockTradePlanBundle,
  TickerStock,
  TradeScenarioType,
} from '../../types/domain';
import { NotesTab } from './NotesTab';
import { SignalsTab } from './SignalsTab';
import { StockChartPanel } from './StockChartPanel';
import { TradePlannerTab } from './TradePlannerTab';

type ProfileTab = 'chart' | 'signals' | 'planner' | 'notes';

export function StockProfilePage() {
  const { ticker: rawTicker } = useParams<{ ticker: string }>();
  const ticker = (rawTicker ?? '').toUpperCase();

  const { preferences } = usePreferences();
  const { isInWatchlist, toggleTicker } = useWatchlist();

  const [activeTab, setActiveTab] = useState<ProfileTab>('chart');
  const [loading, setLoading] = useState(true);
  const [stock, setStock] = useState<TickerStock | null>(null);
  const [candles, setCandles] = useState<OhlcvCandle[]>([]);
  const [signals, setSignals] = useState<StockSignalDetail | null>(null);
  const [tradePlan, setTradePlan] = useState<StockTradePlanBundle | null>(null);

  const [selectedScenario, setSelectedScenario] = useState<TradeScenarioType>(
    preferences.defaultPlannerScenario
  );
  const [showTradeOverlays, setShowTradeOverlays] = useState<boolean>(
    preferences.showTradeOverlaysByDefault
  );

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      const [summary, ohlcv, sig, plan] = await Promise.all([
        services.marketData.getStockSummary(ticker),
        services.marketData.getOhlcvHistory(ticker),
        services.stockAnalysis.getStockSignals(ticker),
        services.tradePlanner.getTradePlan(ticker),
      ]);
      if (!cancelled) {
        setStock(summary);
        setCandles(ohlcv);
        setSignals(sig);
        setTradePlan(plan);
        setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [ticker]);

  if (loading) {
    return (
      <GlassPanel className="p-8 text-center text-sm text-[#617287]">
        Memuat profil saham {ticker}...
      </GlassPanel>
    );
  }

  if (!stock) {
    return (
      <GlassPanel strong className="mx-auto max-w-xl p-8 text-center">
        <h1 className="text-xl font-bold text-[#223042]">
          Ticker "{ticker}" tidak ditemukan
        </h1>
        <p className="mt-2 text-sm text-[#617287]">
          Kode saham ini belum tersedia pada katalog demo DESCHART saat ini.
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <Link
            to="/home"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#4A7296] px-4 py-2 text-xs font-semibold text-white hover:bg-[#355674]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Kembali ke Pencarian</span>
          </Link>
          <Link
            to="/screener"
            className="inline-flex items-center rounded-xl border border-[#C8D8E8] bg-white/80 px-4 py-2 text-xs font-semibold text-[#355674] hover:bg-white"
          >
            Buka Screener
          </Link>
        </div>
      </GlassPanel>
    );
  }

  const inWatchlist = isInWatchlist(stock.ticker);
  const positive = stock.dailyChangePct >= 0;
  const activeScenarioObj = tradePlan ? tradePlan[selectedScenario] : null;
  const showSideSplitOnDesktop = activeTab !== 'chart';

  return (
    <div className="space-y-5">
      {/* Stock Header */}
      <GlassPanel strong className="p-4 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-mono text-2xl font-bold tracking-tight text-[#223042]">
                {stock.ticker}
              </h1>
              <DemoBadge label="DATA DEMO" />
              <FinalityTag finality={stock.candleFinality} />
            </div>
            <p className="text-base font-semibold text-[#355674]">
              {stock.companyName}
            </p>
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#617287]">
              <span>{stock.sector}</span>
              <span aria-hidden="true">·</span>
              <span>Likuiditas: {stock.liquidityLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                Rata-rata Nilai: {formatTurnoverCompact(stock.avgTurnoverIdr)}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {formatDateTimeWib(stock.dataTimestamp)}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 lg:justify-end">
            <div className="text-left lg:text-right tabular-nums">
              <p className="font-mono text-2xl font-bold text-[#223042]">
                {formatIdr(stock.latestPrice)}
              </p>
              <p
                className={cn(
                  'font-mono text-sm font-semibold',
                  positive ? 'text-[#13856E]' : 'text-[#C85D68]'
                )}
              >
                {formatPctSigned(stock.dailyChangePct)} (vs penutupan sebelumnya)
              </p>
            </div>

            <button
              type="button"
              onClick={() => toggleTicker(stock.ticker)}
              aria-pressed={inWatchlist}
              className={cn(
                'inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0',
                inWatchlist
                  ? 'border border-[#4A7296]/35 bg-[#DCE9F5] text-[#223042]'
                  : 'bg-[#4A7296] text-white hover:bg-[#355674]'
              )}
            >
              <Bookmark
                className={cn('h-4 w-4', inWatchlist && 'fill-current')}
                aria-hidden="true"
              />
              <span>
                {inWatchlist ? 'Tersimpan di Watchlist' : 'Tambah ke Watchlist'}
              </span>
            </button>
          </div>
        </div>

        {/* Subtabs */}
        <div className="mt-5 flex flex-wrap items-center gap-1.5 border-t border-[#C8D8E8]/60 pt-4">
          {(
            [
              { id: 'chart', label: 'Chart' },
              { id: 'signals', label: 'Signals' },
              { id: 'planner', label: 'Trade Planner' },
              { id: 'notes', label: 'Notes' },
            ] as Array<{ id: ProfileTab; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={cn(
                'rounded-xl px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0',
                activeTab === t.id
                  ? 'bg-[#4A7296] text-white shadow-xs'
                  : 'bg-white/65 text-[#355674] hover:bg-white'
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      </GlassPanel>

      {/* Main Content Area: keeps Chart accessible on desktop while switching analysis tabs */}
      <div
        className={cn(
          'grid grid-cols-1 gap-5',
          showSideSplitOnDesktop && 'lg:grid-cols-12'
        )}
      >
        <div
          className={cn(
            activeTab === 'chart'
              ? 'block'
              : 'hidden lg:block lg:col-span-7'
          )}
        >
          <StockChartPanel
            ticker={stock.ticker}
            candles={candles}
            activeTradeScenario={activeScenarioObj}
            showTradeOverlays={
              showTradeOverlays && (activeTab === 'planner' || activeTab === 'chart')
            }
          />
        </div>

        {activeTab !== 'chart' && (
          <div className="lg:col-span-5">
            {activeTab === 'signals' && <SignalsTab signals={signals} />}
            {activeTab === 'planner' && (
              <TradePlannerTab
                bundle={tradePlan}
                selectedScenario={selectedScenario}
                onSelectScenario={setSelectedScenario}
                showOverlays={showTradeOverlays}
                onToggleOverlays={() => setShowTradeOverlays((v) => !v)}
              />
            )}
            {activeTab === 'notes' && <NotesTab ticker={stock.ticker} />}
          </div>
        )}
      </div>
    </div>
  );
}
