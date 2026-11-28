import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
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
  formatNumberId,
  formatPctSigned,
  formatTurnoverCompact,
} from '../../lib/formatters';
import { services } from '../../services';
import { b3, b3Enabled, formatSession, formatWib, sessionTimestamp, type StockAnalysis } from '../../services/b3';
import { ProfileSignals } from '../screener/B3Results';
import type {
  OhlcvCandle,
  StockSignalDetail,
  StockTradePlanBundle,
  TickerStock,
  TradeScenarioType,
  TradeScenarioStatus,
} from '../../types/domain';
import { b4Enabled } from '../../services/b4/client';
import { NotesTab } from './NotesTab';
import { SignalsTab } from './SignalsTab';
import { MarketStock } from './MarketStock';
import { idxEnabled } from '../../services/idx';
import { StockChartPanel } from './StockChartPanel';
import { TradePlannerTab } from './TradePlannerTab';

type ProfileTab = 'chart' | 'signals' | 'planner' | 'notes';

function analysisPlan(data: StockAnalysis): StockTradePlanBundle {
  function scenario(kind: TradeScenarioType): StockTradePlanBundle[TradeScenarioType] {
    const card = data.views.planner.scenarios.find((item) => item.title === kind);
    const status = (data.contracts.planner.items.find((item) => item.kind === kind)?.status ??
      'DATA_UNAVAILABLE') as TradeScenarioStatus;
    const zone = card?.entry_zone ?? (card?.entry === undefined ? null : [card.entry, card.entry]);
    return {
      ticker: data.ticker, scenarioType: kind, status, titleId: kind === 'BOW' ? 'Buy on Weakness' : 'Buy on Breakout',
      statusLabelId: card?.status ?? 'Data belum memadai',
      entryZone: zone ? { min: zone[0], max: zone[1] } : null,
      stopLoss: card?.stop ?? null, tp1: card?.target ?? null, tp2: card?.target2 ?? null,
      riskRewardRatio: card?.net_rr === undefined ? null : formatNumberId(card.net_rr, 2),
      criticalWarnings: [], invalidationConditions: [], supportingConditions: [],
      priceTimestamp: data.provenance.acquired_at, snapshotId: data.provenance.snapshot_id,
      candleFinality: data.provenance.finality === 'final' ? 'FINAL_EOD' : 'INTRADAY_PREVIEW',
      isDemo: data.mode === 'fixture',
    };
  }
  return { ticker: data.ticker, BOW: scenario('BOW'), BOB: scenario('BOB') };
}

export function StockProfilePage() {
  const { ticker = '' } = useParams();
  const [params] = useSearchParams();
  const scan = params.get('idx_scan');
  if (idxEnabled && scan) return <MarketStock key={scan + ticker} scan={scan} ticker={ticker.toUpperCase()} />;
  return <StandardProfile />;
}

function StandardProfile() {
  const { ticker: rawTicker } = useParams<{ ticker: string }>();
  const ticker = (rawTicker ?? '').toUpperCase();
  const [params, setParams] = useSearchParams();
  const analysisId = params.get('analisis');

  const { preferences } = usePreferences();
  const { isInWatchlist, toggleTicker } = useWatchlist();

  const requestedTab = params.get('tab');
  const activeTab: ProfileTab = requestedTab === 'planner' || requestedTab === 'signals' || requestedTab === 'notes'
    ? requestedTab : 'chart';
  function selectTab(tab: ProfileTab) {
    const next = new URLSearchParams(params);
    next.set('tab', tab);
    setParams(next, { replace: true });
  }
  const [loading, setLoading] = useState(true);
  const [sourceError, setSourceError] = useState('');
  const [analysis, setAnalysis] = useState<StockAnalysis | null>(null);
  const [reload, setReload] = useState(0);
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
    if (!b4Enabled) return;
    setSelectedScenario(preferences.defaultPlannerScenario);
    setShowTradeOverlays(preferences.showTradeOverlaysByDefault);
  }, [preferences]);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setSourceError('');
      if (b3Enabled) {
        try {
          const data = await b3.profile(ticker, analysisId, controller.signal);
          if (cancelled) return;
          setAnalysis(data);
          setCandles(data.series.map((bar) => ({ ...bar, timestamp: sessionTimestamp(bar.date) })));
          setTradePlan(analysisPlan(data));
        } catch (error) {
          if (!cancelled) {
            setAnalysis(null);
            setSourceError(error instanceof Error ? error.message : 'Profil saham belum dapat dimuat.');
          }
        } finally {
          if (!cancelled) setLoading(false);
        }
        return;
      }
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
      controller.abort();
    };
  }, [ticker, analysisId, reload]);

  if (loading) {
    return (
      <GlassPanel className="p-8 text-center text-sm text-[#617287]">
        Memuat profil saham {ticker}...
      </GlassPanel>
    );
  }

  if (!stock && !analysis) {
    return (
      <GlassPanel strong className="mx-auto max-w-xl p-8 text-center">
        <h1 className="text-xl font-bold text-[#223042]">
          {b3Enabled ? `Data ${ticker} belum tersedia` : `Ticker "${ticker}" tidak ditemukan`}
        </h1>
        <p className="mt-2 text-sm text-[#617287]">
          {sourceError || 'Kode saham ini belum tersedia pada katalog demo DESCHART saat ini.'}
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          {b3Enabled && <button type="button" className="rounded-xl bg-white px-4 py-2 text-xs font-semibold text-[#355674]"
            onClick={() => setReload((value) => value + 1)}>Muat ulang</button>}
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

  const inWatchlist = isInWatchlist(ticker);
  const last = analysis?.series.at(-1);
  const previous = analysis?.series.at(-2);
  const price = analysis ? last?.close : stock?.latestPrice;
  const change = analysis
    ? (last && previous ? (last.close / previous.close - 1) * 100 : undefined)
    : stock?.dailyChangePct;
  const positive = (change ?? 0) >= 0;
  const finality = analysis
    ? analysis.provenance.finality === 'final' ? 'FINAL_EOD' : 'INTRADAY_PREVIEW'
    : stock?.candleFinality;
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
                {ticker}
              </h1>
              {(!analysis || analysis.mode === 'fixture') && <DemoBadge label={analysis ? 'DATA UJI SINTETIS' : 'DATA DEMO'} />}
              {finality && analysis?.provenance.finality !== 'unknown' && <FinalityTag finality={finality} />}
              {analysis?.provenance.historical_prices && <span className="rounded-md bg-amber-50 px-2 py-1 text-xs font-medium text-amber-900">Harga historis · sesi terbaru belum tersedia</span>}
              {analysis?.archived && <span className="rounded-md bg-white/70 px-2 py-1 text-xs text-[#355674]">Riwayat pemindaian</span>}
            </div>
            <p className="text-base font-semibold text-[#355674]">
              {analysis?.provenance.source ?? stock?.companyName}
            </p>
            {analysis ? <div className="flex flex-wrap gap-2 text-xs text-[#617287]">
              <span>Sesi {formatSession(analysis.provenance.session)}</span>
              {analysis.provenance.adjustment && !['raw', 'unknown'].includes(analysis.provenance.adjustment) &&
                <span>· Harga historis tersesuaikan</span>}
              {analysis.provenance.published_at && <span>· Terbit {formatWib(analysis.provenance.published_at)}</span>}
              <span>· Data diterima {formatWib(analysis.provenance.acquired_at)}</span>
              {last?.traded_value_idr != null && <span>· Nilai transaksi {formatTurnoverCompact(last.traded_value_idr)}</span>}
            </div> : stock && <div className="flex flex-wrap items-center gap-2 text-xs text-[#617287]">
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
            </div>}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 lg:justify-end">
            <div className="text-left lg:text-right tabular-nums">
              <p className="font-mono text-2xl font-bold text-[#223042]">
                {formatIdr(price)}
              </p>
              <p
                className={cn(
                  'font-mono text-sm font-semibold',
                  positive ? 'text-[#13856E]' : 'text-[#C85D68]'
                )}
              >
                {change !== undefined && `${formatPctSigned(change)} (vs penutupan sebelumnya)`}
              </p>
            </div>

            <button
              type="button"
              onClick={() => toggleTicker(ticker)}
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
              onClick={() => selectTab(t.id)}
              aria-pressed={activeTab === t.id}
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
          {analysis && !last ? <GlassPanel className="p-5 text-sm text-[#355674]">
            {analysis.views.stochastic.notice ?? 'Data perdagangan belum lengkap.'}
          </GlassPanel> : <StockChartPanel
            key={ticker}
            ticker={ticker}
            candles={candles}
            backend={analysis ? { mode: analysis.mode, rsiPeriod: analysis.rsi_period,
              markers: analysis.markers } : undefined}
            activeTradeScenario={activeScenarioObj}
            showTradeOverlays={
              showTradeOverlays && (activeTab === 'planner' || activeTab === 'chart')
            }
          />}
          {last && analysis && <GlassPanel className="mt-3 flex flex-wrap gap-x-4 gap-y-1 p-3 text-xs text-[#355674]">
            <span>MA20 {formatNumberId(last.ma20, 2)}</span>
            <span>MA50 {formatNumberId(last.ma50, 2)}</span>
            <span>RSI {analysis.rsi_period} · {formatNumberId(last.rsi, 2)}</span>
            <span>Stochastic K {formatNumberId(last.k, 2)} · D {formatNumberId(last.d, 2)}</span>
          </GlassPanel>}
        </div>

        {activeTab !== 'chart' && (
          <div className="lg:col-span-5">
            {activeTab === 'signals' && (analysis
              ? <ProfileSignals views={[analysis.views.stochastic, analysis.views.rsi]} />
              : <SignalsTab signals={signals} />)}
            {activeTab === 'planner' && (
              <TradePlannerTab
                bundle={tradePlan}
                backend={analysis ? { mode: analysis.mode, cards: analysis.views.planner.scenarios } : undefined}
                selectedScenario={selectedScenario}
                onSelectScenario={setSelectedScenario}
                showOverlays={showTradeOverlays}
                onToggleOverlays={() => setShowTradeOverlays((v) => !v)}
              />
            )}
            {activeTab === 'notes' && <NotesTab key={ticker} ticker={ticker} />}
          </div>
        )}
      </div>
    </div>
  );
}
