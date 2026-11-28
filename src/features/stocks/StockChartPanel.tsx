import { useCallback, useEffect, useRef, useState } from 'react';
import {
  dispose,
  getSupportedIndicators,
  getSupportedOverlays,
  init,
  registerIndicator,
  registerOverlay,
  type Chart,
  type Overlay,
  type Point,
} from 'klinecharts';
import {
  Check,
  Camera,
  ChevronLeft,
  ChevronRight,
  Minus,
  MousePointer,
  Pencil,
  RotateCcw,
  Save,
  Square,
  Trash2,
  TrendingUp,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { DemoBadge, GlassPanel } from '../../components/glass/GlassPrimitives';
import { useAuth } from '../../context/AuthContext';
import { b4Enabled } from '../../services/b4/client';
import { saveChartImage } from '../../services/b7/chartImages';
import { getDrawings, saveDrawings } from '../../services/b4/research';
import { usePreferences } from '../../context/PreferencesContext';
import { cn, formatIdr } from '../../lib/formatters';
import { services } from '../../services';
import { sessionTimestamp, type StockAnalysis } from '../../services/b3';
import type {
  DrawingAnchorPoint,
  DrawingToolType,
  OhlcvCandle,
  SavedChartDrawing,
  TradePlanScenario,
} from '../../types/domain';

let pluginsRegistered = false;

function ensureKLinePluginsRegistered() {
  if (pluginsRegistered) return;
  pluginsRegistered = true;

  const existingIndicators = getSupportedIndicators();
  if (!existingIndicators.includes('STOCH_DEMO')) {
    registerIndicator<{ k: number; d: number }, number>({
      name: 'STOCH_DEMO',
      shortName: 'STOCH(10,5,5) Demo',
      precision: 1,
      calcParams: [10, 5, 5],
      minValue: 0,
      maxValue: 100,
      figures: [
        { key: 'k', title: '%K: ', type: 'line' },
        { key: 'd', title: '%D: ', type: 'line' },
      ],
      styles: {
        lines: [
          { color: '#4A7296', size: 1.6, style: 'solid', dashedValue: [], smooth: false },
          { color: '#D5A04A', size: 1.6, style: 'solid', dashedValue: [], smooth: false },
        ],
      },
      calc: (dataList, indicator) => {
        const [kPeriod, kSmooth, dSmooth] = indicator.calcParams;
        const rawK: Array<number | null> = dataList.map((bar, idx) => {
          if (idx < kPeriod - 1) return null;
          let hi = -Infinity;
          let lo = Infinity;
          for (let j = idx - kPeriod + 1; j <= idx; j += 1) {
            if (dataList[j].high > hi) hi = dataList[j].high;
            if (dataList[j].low < lo) lo = dataList[j].low;
          }
          if (hi === lo) return 50;
          return ((bar.close - lo) / (hi - lo)) * 100;
        });

        const smooth = (arr: Array<number | null>, p: number) =>
          arr.map((_, idx) => {
            if (idx < p - 1) return null;
            let sum = 0;
            for (let j = idx - p + 1; j <= idx; j += 1) {
              const v = arr[j];
              if (v === null) return null;
              sum += v;
            }
            return sum / p;
          });

        const slowK = smooth(rawK, kSmooth);
        const slowD = smooth(slowK, dSmooth);

        return dataList.map((_, idx) => ({
          k: slowK[idx] ?? Number.NaN,
          d: slowD[idx] ?? Number.NaN,
        }));
      },
    });
  }

  for (const [name, label, fields] of [
    ['B3_MA20', 'MA', ['ma20']],
    ['B3_MA50', 'MA', ['ma50']],
    ['B3_RSI', 'RSI', ['rsi']],
    ['B3_STOCH', 'Stochastic', ['k', 'd']],
  ] as const) {
    registerIndicator<Record<string, number>>({
      name,
      shortName: label,
      precision: 2,
      figures: fields.map((field) => ({ key: field, title: `${field.toUpperCase()}: `, type: 'line' })),
      calc: (dataList) => dataList.map((bar) => {
        const values: Record<string, number> = {};
        for (const field of fields) if (typeof bar[field] === 'number') values[field] = bar[field] as number;
        return values;
      }),
    });
  }

  const existingOverlays = getSupportedOverlays();
  if (!existingOverlays.includes('b3SignalMarker')) {
    registerOverlay<string>({
      name: 'b3SignalMarker',
      totalStep: 2,
      lock: true,
      createPointFigures: ({ coordinates, overlay }) => {
        if (coordinates.length === 0) return [];
        const { x, y } = coordinates[0];
        return [
          { type: 'circle', attrs: { x, y, r: 4 }, styles: { color: '#4A7296' } },
          { type: 'text', attrs: { x, y: y - 9, text: overlay.extendData, align: 'right' },
            styles: { color: '#355674', size: 10 } },
        ];
      },
    });
  }
  if (!existingOverlays.includes('priceZoneRect')) {
    registerOverlay({
      name: 'priceZoneRect',
      totalStep: 3,
      needDefaultPointFigure: true,
      needDefaultXAxisFigure: true,
      needDefaultYAxisFigure: true,
      styles: {
        rect: {
          style: 'stroke_fill',
          color: 'rgba(74, 114, 150, 0.14)',
          borderColor: '#4A7296',
          borderSize: 1.5,
          borderStyle: 'solid',
          borderDashedValue: [],
          borderRadius: 2,
        },
      },
      createPointFigures: ({ coordinates }) => {
        if (coordinates.length < 2) return [];
        const x = Math.min(coordinates[0].x, coordinates[1].x);
        const y = Math.min(coordinates[0].y, coordinates[1].y);
        const width = Math.abs(coordinates[1].x - coordinates[0].x);
        const height = Math.abs(coordinates[1].y - coordinates[0].y);
        return [
          {
            type: 'rect',
            attrs: { x, y, width, height },
          },
        ];
      },
    });
  }
}

function serializeOverlayPoints(points: Array<Partial<Point>>): DrawingAnchorPoint[] {
  return points
    .filter((pt) => typeof pt.value === 'number' && typeof pt.timestamp === 'number')
    .map((pt) => ({
      timestamp: pt.timestamp as number,
      value: Math.round(pt.value as number),
      dataIndex: typeof pt.dataIndex === 'number' ? pt.dataIndex : undefined,
    }));
}

export function StockChartPanel({
  ticker,
  candles,
  activeTradeScenario,
  showTradeOverlays,
  backend,
}: {
  ticker: string;
  candles: OhlcvCandle[];
  activeTradeScenario: TradePlanScenario | null;
  showTradeOverlays: boolean;
  backend?: { mode: StockAnalysis['mode'] | 'technical'; rsiPeriod: number; markers: StockAnalysis['markers'] };
}) {
  const { preferences } = usePreferences();
  const { session } = useAuth();
  const userId = session?.user.id;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<Chart | null>(null);

  const [archiveStatus, setArchiveStatus] = useState<{ message: string; error?: boolean }>();
  const [archiving, setArchiving] = useState(false);

  async function archiveImage() {
    const chart = chartRef.current;
    if (!userId || !backend || backend.mode === 'technical' || !chart || archiving || !candles.length) return;
    setArchiving(true);
    setArchiveStatus(undefined);
    try {
      await saveChartImage(userId, ticker, chart.getConvertPictureUrl(true, 'png', '#ffffff'), backend.mode);
      setArchiveStatus({ message: 'Foto grafik tersimpan di Catatan.' });
    } catch (err) {
      setArchiveStatus({ message: (err as Error).message, error: true });
    } finally {
      setArchiving(false);
    }
  }

  const [showMa20, setShowMa20] = useState(preferences.showMa20ByDefault);
  const [showMa50, setShowMa50] = useState(preferences.showMa50ByDefault);
  const [showVol, setShowVol] = useState(preferences.showVolumeByDefault);
  const [showRsi, setShowRsi] = useState(preferences.showRsiByDefault);
  const [showStoch, setShowStoch] = useState(preferences.showStochasticByDefault);

  useEffect(() => {
    if (!b4Enabled) return;
    setShowMa20(preferences.showMa20ByDefault);
    setShowMa50(preferences.showMa50ByDefault);
    setShowVol(preferences.showVolumeByDefault);
    setShowRsi(preferences.showRsiByDefault);
    setShowStoch(preferences.showStochasticByDefault);
  }, [preferences]);

  const [drawingsReady, setDrawingsReady] = useState(!b4Enabled);
  const [loadedDrawings, setLoadedDrawings] = useState<SavedChartDrawing[]>([]);
  const [activeTool, setActiveTool] = useState<'select' | DrawingToolType>('select');
  const [drawings, setDrawings] = useState<SavedChartDrawing[]>([]);
  const [selectedDrawingId, setSelectedDrawingId] = useState<string | null>(null);
  const [hasUnsavedDrawings, setHasUnsavedDrawings] = useState(false);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  // Selected drawing inline edit fields
  const [editLabel, setEditLabel] = useState('');
  const [editPrice, setEditPrice] = useState('');

  const drawingsRef = useRef<SavedChartDrawing[]>([]);
  drawingsRef.current = drawings;

  const tickerRef = useRef(ticker);
  tickerRef.current = ticker;

  useEffect(() => {
    let active = true;
    setDrawingsReady(false);
    async function load() {
      try {
        let items;
        if (b4Enabled) {
          if (!userId) return;
          items = await getDrawings(userId, ticker);
        } else {
          const result = services.drawings.getByTicker(ticker);
          if (result.error) throw new Error(result.error);
          items = result.drawings;
        }
        if (!active) return;
        setDrawings(items);
        setLoadedDrawings(items);
        setDrawingsReady(true);
        setSaveMessage(items.length ? `${items.length} gambar tersimpan${b4Enabled ? ' di akun' : ' lokal'}` : null);
      } catch (err) {
        if (!active) return;
        setSaveState('error');
        setSaveMessage(err instanceof Error ? err.message : 'Gambar belum dapat dimuat.');
        if (!b4Enabled) setDrawingsReady(true);
      }
    }
    void load();
    return () => { active = false; };
  }, [ticker, userId]);

  // Sync selected drawing edit inputs
  useEffect(() => {
    const found = drawings.find((d) => d.id === selectedDrawingId);
    if (found) {
      setEditLabel(found.label);
      setEditPrice(
        found.points[0] ? String(Math.round(found.points[0].value)) : ''
      );
    } else {
      setEditLabel('');
      setEditPrice('');
    }
  }, [selectedDrawingId, drawings]);

  const attachOverlayCallbacks = useCallback(
    (drawingId: string) => ({
      onSelected: () => {
        setSelectedDrawingId(drawingId);
      },
      onDeselected: () => {
        setSelectedDrawingId((curr) => (curr === drawingId ? null : curr));
      },
      onPressedMoveEnd: (event: { overlay: Overlay }) => {
        const nextPts = serializeOverlayPoints(event.overlay.points);
        if (nextPts.length === 0) return;
        setDrawings((prev) =>
          prev.map((d) =>
            d.id === drawingId
              ? { ...d, points: nextPts, updatedAt: new Date().toISOString() }
              : d
          )
        );
        setHasUnsavedDrawings(true);
        setSaveState('idle');
        setSaveMessage('Perubahan posisi gambar belum disimpan.');
      },
    }),
    []
  );

  // Initialize KLineChart instance once and reload data cleanly per ticker
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    ensureKLinePluginsRegistered();

    const chart = init(el, {
      locale: 'id-ID',
      timezone: 'Asia/Jakarta',
      styles: {
        grid: {
          show: true,
          horizontal: {
            show: true,
            size: 1,
            color: 'rgba(160, 186, 212, 0.25)',
            style: 'dashed',
            dashedValue: [3, 3],
          },
          vertical: {
            show: true,
            size: 1,
            color: 'rgba(160, 186, 212, 0.2)',
            style: 'dashed',
            dashedValue: [3, 3],
          },
        },
        candle: {
          type: 'candle_solid',
          bar: {
            compareRule: 'current_open',
            upColor: '#13856E',
            downColor: '#C85D68',
            noChangeColor: '#617287',
            upBorderColor: '#13856E',
            downBorderColor: '#C85D68',
            noChangeBorderColor: '#617287',
            upWickColor: '#13856E',
            downWickColor: '#C85D68',
            noChangeWickColor: '#617287',
          },
          priceMark: {
            show: true,
            high: { color: '#355674' },
            low: { color: '#355674' },
            last: {
              show: true,
              upColor: '#13856E',
              downColor: '#C85D68',
              noChangeColor: '#617287',
            },
          },
        },
        xAxis: {
          axisLine: { color: 'rgba(160, 186, 212, 0.55)' },
          tickLine: { color: 'rgba(160, 186, 212, 0.55)' },
          tickText: { color: '#617287', family: 'JetBrains Mono' },
        },
        yAxis: {
          axisLine: { color: 'rgba(160, 186, 212, 0.55)' },
          tickLine: { color: 'rgba(160, 186, 212, 0.55)' },
          tickText: { color: '#617287', family: 'JetBrains Mono' },
        },
        crosshair: {
          show: true,
          horizontal: {
            line: { color: '#4A7296', style: 'dashed', dashedValue: [4, 4] },
            text: { backgroundColor: '#355674', color: '#FFFFFF' },
          },
          vertical: {
            line: { color: '#4A7296', style: 'dashed', dashedValue: [4, 4] },
            text: { backgroundColor: '#355674', color: '#FFFFFF' },
          },
        },
        separator: {
          color: 'rgba(160, 186, 212, 0.45)',
          activeBackgroundColor: 'rgba(74, 114, 150, 0.2)',
        },
        overlay: {
          line: { color: '#4A7296', size: 2 },
          point: {
            color: '#FFFFFF',
            borderColor: '#4A7296',
            borderSize: 2,
            radius: 4,
            activeColor: '#4A7296',
            activeBorderColor: '#FFFFFF',
            activeBorderSize: 2,
            activeRadius: 5,
          },
        },
      },
    });

    if (!chart) return;
    chartRef.current = chart;

    const resizeObserver = new ResizeObserver(() => {
      chart.resize();
    });
    resizeObserver.observe(el);

    return () => {
      resizeObserver.disconnect();
      chartRef.current = null;
      dispose(el);
    };
  }, []);

  // Load ticker OHLCV + saved user drawings whenever ticker or candles change
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || candles.length === 0) return;

    if (backend) chart.setTimezone('Asia/Jakarta');
    chart.setSymbol({ ticker, pricePrecision: 0, volumePrecision: 0 });
    chart.setPeriod({ span: 1, type: 'day' });
    chart.setDataLoader({
      getBars: ({ type, callback }) => {
        if (type === 'init') {
          callback(
            candles.map((candle) => ({ ...candle })),
            false
          );
        } else {
          callback([], false);
        }
      },
    });

    chart.setBarSpace(9);
    chart.scrollToRealTime(0);

  }, [ticker, candles, attachOverlayCallbacks]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !drawingsReady) return;
    chart.removeOverlay({ groupId: 'user_drawings' });
    const persisted = drawingsRef.current;
    persisted.forEach((drawing) => {
      const cbs = attachOverlayCallbacks(drawing.id);
      chart.createOverlay({
        id: drawing.id,
        name: drawing.toolType,
        groupId: 'user_drawings',
        lock: false,
        points: drawing.points,
        extendData: drawing.label,
        styles: {
          line: { color: drawing.color || '#355674', size: 2 },
          rect: {
            style: 'stroke_fill',
            color: 'rgba(74, 114, 150, 0.14)',
            borderColor: drawing.color || '#4A7296',
            borderSize: 1.5,
          },
        },
        ...cbs,
      });
    });
  }, [ticker, candles, attachOverlayCallbacks, drawingsReady, loadedDrawings]);

  // Synchronize Indicators
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    // MA20
    const hasMa20 = chart.getIndicators({ id: 'ma20_ind' }).length > 0;
    if (showMa20 && !hasMa20) {
      chart.createIndicator(
        {
          id: 'ma20_ind',
          name: backend ? 'B3_MA20' : 'MA',
          calcParams: [20],
          paneId: 'candle_pane',
          styles: { lines: [{ color: '#4A7296', size: 1.7 }] },
        },
        true
      );
    } else if (!showMa20 && hasMa20) {
      chart.removeIndicator({ id: 'ma20_ind' });
    }

    // MA50
    const hasMa50 = chart.getIndicators({ id: 'ma50_ind' }).length > 0;
    if (showMa50 && !hasMa50) {
      chart.createIndicator(
        {
          id: 'ma50_ind',
          name: backend ? 'B3_MA50' : 'MA',
          calcParams: [50],
          paneId: 'candle_pane',
          styles: { lines: [{ color: '#D5A04A', size: 1.7 }] },
        },
        true
      );
    } else if (!showMa50 && hasMa50) {
      chart.removeIndicator({ id: 'ma50_ind' });
    }

    // VOL
    const hasVol = chart.getIndicators({ id: 'vol_ind' }).length > 0;
    if (showVol && !hasVol) {
      chart.createIndicator({ id: 'vol_ind', name: 'VOL', paneId: 'vol_pane' });
    } else if (!showVol && hasVol) {
      chart.removeIndicator({ id: 'vol_ind' });
    }

    // RSI
    const hasRsi = chart.getIndicators({ id: 'rsi_ind' }).length > 0;
    if (showRsi && !hasRsi) {
      chart.createIndicator({
        id: 'rsi_ind',
        name: backend ? 'B3_RSI' : 'RSI',
        calcParams: [backend?.rsiPeriod ?? 14],
        paneId: 'rsi_pane',
      });
    } else if (!showRsi && hasRsi) {
      chart.removeIndicator({ id: 'rsi_ind' });
    }

    // STOCHASTIC
    const hasStoch = chart.getIndicators({ id: 'stoch_ind' }).length > 0;
    if (showStoch && !hasStoch) {
      chart.createIndicator({
        id: 'stoch_ind',
        name: backend ? 'B3_STOCH' : 'STOCH_DEMO',
        calcParams: [10, 5, 5],
        paneId: 'stoch_pane',
      });
    } else if (!showStoch && hasStoch) {
      chart.removeIndicator({ id: 'stoch_ind' });
    }

    chart.resize();
  }, [backend?.rsiPeriod, showMa20, showMa50, showVol, showRsi, showStoch]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !backend) return;
    chart.removeOverlay({ groupId: 'analysis_signals' });
    const byTimestamp = new Map(candles.map((candle) => [candle.timestamp, candle]));
    const byDate = new Map<string, string[]>();
    for (const { date, label } of backend.markers) {
      byDate.set(date, [...(byDate.get(date) ?? []), label]);
    }
    for (const [date, labels] of byDate) {
      const timestamp = sessionTimestamp(date);
      const candle = byTimestamp.get(timestamp);
      if (!candle) continue;
      chart.createOverlay({
        name: 'b3SignalMarker',
        groupId: 'analysis_signals',
        paneId: 'candle_pane',
        lock: true,
        points: [{ timestamp, value: candle.high }],
        extendData: [...new Set(labels)].join(' · '),
      });
    }
  }, [backend, candles]);

  // Synchronize Trade Planner Overlays (isolated groupId: 'trade_planner')
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    chart.removeOverlay({ groupId: 'trade_planner' });

    if (!showTradeOverlays || !activeTradeScenario || candles.length === 0) {
      return;
    }

    const anchorTs = candles[candles.length - 1].timestamp;
    const anchorIdx = candles.length - 1;
    const levels: Array<{
      key: string;
      price: number;
      label: string;
      color: string;
    }> = [];

    if (activeTradeScenario.entryZone) {
      levels.push({
        key: 'entry-min',
        price: activeTradeScenario.entryZone.min,
        label: `${activeTradeScenario.scenarioType} Entry Bawah (${formatIdr(activeTradeScenario.entryZone.min)})`,
        color: '#4A7296',
      });
      levels.push({
        key: 'entry-max',
        price: activeTradeScenario.entryZone.max,
        label: `${activeTradeScenario.scenarioType} Entry Atas (${formatIdr(activeTradeScenario.entryZone.max)})`,
        color: '#355674',
      });
    }
    if (activeTradeScenario.stopLoss !== null) {
      levels.push({
        key: 'sl',
        price: activeTradeScenario.stopLoss,
        label: `SL (${formatIdr(activeTradeScenario.stopLoss)})`,
        color: '#C85D68',
      });
    }
    if (activeTradeScenario.tp1 !== null) {
      levels.push({
        key: 'tp1',
        price: activeTradeScenario.tp1,
        label: `TP1 (${formatIdr(activeTradeScenario.tp1)})`,
        color: '#13856E',
      });
    }
    if (activeTradeScenario.tp2 !== null) {
      levels.push({
        key: 'tp2',
        price: activeTradeScenario.tp2,
        label: `TP2 (${formatIdr(activeTradeScenario.tp2)})`,
        color: '#0F6956',
      });
    }

    levels.forEach((lv) => {
      chart.createOverlay({
        id: `tp-${activeTradeScenario.scenarioType}-${lv.key}`,
        name: 'simpleTag',
        groupId: 'trade_planner',
        paneId: 'candle_pane',
        lock: true,
        points: [{ timestamp: anchorTs, dataIndex: anchorIdx, value: lv.price }],
        extendData: lv.label,
        styles: {
          line: {
            color: lv.color,
            size: 1.5,
            style: 'dashed',
            dashedValue: [5, 4],
          },
          text: {
            color: '#FFFFFF',
            backgroundColor: lv.color,
            size: 11,
            paddingLeft: 6,
            paddingRight: 6,
            paddingTop: 3,
            paddingBottom: 3,
            borderRadius: 4,
          },
        },
      });
    });
  }, [activeTradeScenario, showTradeOverlays, candles]);

  // Activate interactive drawing mode on chart canvas
  const startDrawingTool = (tool: DrawingToolType) => {
    if (!drawingsReady || saveState === 'saving') return;
    const chart = chartRef.current;
    if (!chart) return;

    setActiveTool(tool);
    const newId = `draw-${tickerRef.current}-${Date.now()}`;
    const defaultLabel =
      tool === 'horizontalStraightLine'
        ? 'Garis Support/Resistance'
        : tool === 'segment'
          ? 'Garis Tren'
          : 'Zona Harga';

    const cbs = attachOverlayCallbacks(newId);

    chart.createOverlay({
      id: newId,
      name: tool,
      groupId: 'user_drawings',
      paneId: 'candle_pane',
      lock: false,
      extendData: defaultLabel,
      styles: {
        line: { color: '#355674', size: 2 },
        rect: {
          style: 'stroke_fill',
          color: 'rgba(74, 114, 150, 0.14)',
          borderColor: '#4A7296',
          borderSize: 1.5,
        },
      },
      ...cbs,
      onDrawEnd: (event) => {
        const pts = serializeOverlayPoints(event.overlay.points);
        if (pts.length === 0) return;

        const created: SavedChartDrawing = {
          id: newId,
          ticker: tickerRef.current.toUpperCase(),
          toolType: tool,
          points: pts,
          label: defaultLabel,
          color: '#355674',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };

        setDrawings((prev) => [...prev, created]);
        setSelectedDrawingId(newId);
        setActiveTool('select');
        setHasUnsavedDrawings(true);
        setSaveState('idle');
        setSaveMessage('Gambar baru dibuat — klik Simpan Gambar untuk menyimpan permanen.');
      },
    });
  };

  const persistDrawings = async (items: SavedChartDrawing[]) => {
    if (!drawingsReady || saveState === 'saving') return false;
    const before = drawingsRef.current;
    setSaveState('saving');
    try {
      if (b4Enabled) {
        if (!userId) throw new Error('Silakan masuk kembali.');
        await saveDrawings(userId, ticker, items);
      } else {
        const result = services.drawings.saveByTicker(ticker, items);
        if (!result.ok) throw new Error(result.error ?? 'Gagal menyimpan gambar.');
      }
      if (before !== drawingsRef.current) {
        setSaveState('idle');
        setSaveMessage('Ada perubahan baru. Simpan lagi untuk memperbarui gambar.');
        return false;
      }
      setHasUnsavedDrawings(false);
      setSaveState('saved');
      setSaveMessage(b4Enabled ? 'Gambar tersimpan di akun.' : 'Gambar tersimpan lokal.');
      return true;
    } catch (err) {
      setSaveState('error');
      setSaveMessage(err instanceof Error ? err.message : 'Gagal menyimpan gambar.');
      return false;
    }
  };

  const handleApplySelectedEdit = () => {
    if (!selectedDrawingId) return;
    const chart = chartRef.current;
    const target = drawings.find((d) => d.id === selectedDrawingId);
    if (!target) return;

    const parsedPrice = Number(editPrice);
    const updatedPoints =
      !Number.isNaN(parsedPrice) && parsedPrice > 0 && target.points[0]
        ? target.points.map((pt, i) =>
            i === 0 ? { ...pt, value: Math.round(parsedPrice) } : pt
          )
        : target.points;

    const nextDrawings = drawings.map((d) =>
      d.id === selectedDrawingId
        ? {
            ...d,
            label: editLabel.trim() || d.label,
            points: updatedPoints,
            updatedAt: new Date().toISOString(),
          }
        : d
    );
    setDrawings(nextDrawings);

    if (chart) {
      chart.overrideOverlay({
        id: selectedDrawingId,
        points: updatedPoints,
        extendData: editLabel.trim() || target.label,
      });
    }

    setHasUnsavedDrawings(true);
    setSaveState('idle');
    setSaveMessage('Perubahan gambar belum disimpan — klik Simpan Gambar.');
  };

  const handleDeleteSelected = () => {
    if (!selectedDrawingId) return;
    chartRef.current?.removeOverlay({ id: selectedDrawingId });
    setDrawings((prev) => prev.filter((d) => d.id !== selectedDrawingId));
    setSelectedDrawingId(null);
    setHasUnsavedDrawings(true);
    setSaveState('idle');
    setSaveMessage('Gambar dihapus dari kanvas — klik Simpan Gambar untuk memperbarui.');
  };

  const handleClearAllDrawings = async () => {
    if (!await persistDrawings([])) return;
    chartRef.current?.removeOverlay({ groupId: 'user_drawings' });
    setDrawings([]);
    setSelectedDrawingId(null);
    setConfirmClearOpen(false);
    setSaveMessage('Semua gambar untuk ticker ini telah dihapus.');
  };

  const handleZoom = (scale: number) => {
    const chart = chartRef.current;
    if (!chart) return;
    const size = chart.getSize('candle_pane', 'main');
    const center = size
      ? { x: size.width / 2, y: size.height / 2 }
      : undefined;
    chart.zoomAtCoordinate(scale, center, 180);
  };

  const handlePan = (distance: number) => {
    chartRef.current?.scrollByDistance(distance, 180);
  };

  const handleResetView = () => {
    const chart = chartRef.current;
    if (!chart) return;
    chart.setBarSpace(9);
    chart.scrollToRealTime(180);
  };

  return (
    <div className="space-y-3">
      {/* Top Toolbar: Indicators & Zoom/Pan Controls */}
      <GlassPanel className="p-3 sm:p-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs font-semibold text-[#617287]">
              Indikator:
            </span>
            {(
              [
                { label: 'MA20', active: showMa20, toggle: () => setShowMa20((v) => !v) },
                { label: 'MA50', active: showMa50, toggle: () => setShowMa50((v) => !v) },
                { label: 'Volume', active: showVol, toggle: () => setShowVol((v) => !v) },
                { label: `RSI(${backend?.rsiPeriod ?? 14})`, active: showRsi, toggle: () => setShowRsi((v) => !v) },
                { label: 'Stochastic (10,5,5)', active: showStoch, toggle: () => setShowStoch((v) => !v) },
              ] as const
            ).map((ind) => (
              <button
                key={ind.label}
                type="button"
                aria-pressed={ind.active}
                onClick={ind.toggle}
                className={cn(
                  'rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0',
                  ind.active
                    ? 'bg-[#4A7296] text-white'
                    : 'border border-[#C8D8E8] bg-white/75 text-[#355674] hover:bg-white'
                )}
              >
                {ind.label}
              </button>
            ))}
            {(!backend || backend.mode === 'fixture') && <DemoBadge label={backend ? 'DATA UJI SINTETIS' : 'SERIES DEMO'} className="ml-1" />}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => handlePan(140)}
              aria-label="Geser chart ke kiri"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#C8D8E8] bg-white/75 text-[#355674] hover:bg-white"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => handlePan(-140)}
              aria-label="Geser chart ke kanan"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#C8D8E8] bg-white/75 text-[#355674] hover:bg-white"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => handleZoom(0.25)}
              aria-label="Perbesar chart"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#C8D8E8] bg-white/75 text-[#355674] hover:bg-white"
            >
              <ZoomIn className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => handleZoom(-0.25)}
              aria-label="Perkecil chart"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#C8D8E8] bg-white/75 text-[#355674] hover:bg-white"
            >
              <ZoomOut className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={handleResetView}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#C8D8E8] bg-white/75 px-2.5 text-xs font-semibold text-[#355674] hover:bg-white whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset Tampilan</span>
            </button>
          </div>
        </div>

        {b4Enabled && backend && backend.mode !== 'technical' && userId && candles.length > 0 && <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void archiveImage()} disabled={archiving}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[#C8D8E8] bg-white/75 px-3 text-xs font-semibold text-[#355674] hover:bg-white disabled:opacity-50">
            <Camera className="h-4 w-4" aria-hidden="true" />
            {archiving ? 'Menyimpan foto…' : 'Simpan Foto Grafik'}
          </button>
          {archiveStatus && <p role={archiveStatus.error ? 'alert' : 'status'} className={archiveStatus.error ? 'text-xs text-rose-900' : 'text-xs text-[#275e50]'}>
            {archiveStatus.message}
          </p>}
        </div>}

        {/* Drawing Tools Row */}
        <div className="mt-3 flex flex-col gap-2.5 border-t border-[#C8D8E8]/60 pt-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs font-semibold text-[#617287]">
              Gambar ({drawings.length}):
            </span>
            <button
              type="button"
              onClick={() => setActiveTool('select')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap',
                activeTool === 'select'
                  ? 'bg-[#355674] text-white'
                  : 'border border-[#C8D8E8] bg-white/75 text-[#355674] hover:bg-white'
              )}
            >
              <MousePointer className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Pilih</span>
            </button>
            <button
              type="button"
              disabled={!drawingsReady || saveState === 'saving'}
              onClick={() => startDrawingTool('horizontalStraightLine')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap',
                activeTool === 'horizontalStraightLine'
                  ? 'bg-[#4A7296] text-white'
                  : 'border border-[#C8D8E8] bg-white/75 text-[#355674] hover:bg-white'
              )}
            >
              <Minus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Garis Horizontal</span>
            </button>
            <button
              type="button"
              disabled={!drawingsReady || saveState === 'saving'}
              onClick={() => startDrawingTool('segment')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap',
                activeTool === 'segment'
                  ? 'bg-[#4A7296] text-white'
                  : 'border border-[#C8D8E8] bg-white/75 text-[#355674] hover:bg-white'
              )}
            >
              <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Trendline</span>
            </button>
            <button
              type="button"
              disabled={!drawingsReady || saveState === 'saving'}
              onClick={() => startDrawingTool('priceZoneRect')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap',
                activeTool === 'priceZoneRect'
                  ? 'bg-[#4A7296] text-white'
                  : 'border border-[#C8D8E8] bg-white/75 text-[#355674] hover:bg-white'
              )}
            >
              <Square className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Zona Harga</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {selectedDrawingId && (
              <button
                type="button"
                onClick={handleDeleteSelected}
                className="inline-flex items-center gap-1 rounded-lg border border-[#C85D68]/35 bg-[#C85D68]/10 px-2.5 py-1.5 text-xs font-semibold text-[#9B3B45] hover:bg-[#C85D68]/20 whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Hapus Terpilih</span>
              </button>
            )}

            {drawings.length > 0 && (
              <button
                type="button"
                onClick={() => setConfirmClearOpen(true)}
                className="inline-flex items-center gap-1 rounded-lg border border-[#C8D8E8] bg-white/75 px-2.5 py-1.5 text-xs font-semibold text-[#617287] hover:text-[#9B3B45] whitespace-nowrap"
              >
                <span>Hapus Semua</span>
              </button>
            )}

            <button
              type="button"
              disabled={!drawingsReady || saveState === 'saving'}
              onClick={() => void persistDrawings(drawingsRef.current)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap',
                hasUnsavedDrawings
                  ? 'bg-[#13856E] text-white hover:bg-[#0F6956]'
                  : 'bg-[#4A7296] text-white hover:bg-[#355674]'
              )}
            >
              {saveState === 'saved' && !hasUnsavedDrawings ? (
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>Simpan Gambar</span>
            </button>
          </div>
        </div>

        {/* Instruction or Save Status Line */}
        {(activeTool !== 'select' || saveMessage) && (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            {activeTool !== 'select' ? (
              <span className="font-medium text-[#355674]">
                {activeTool === 'horizontalStraightLine'
                  ? 'Klik sekali pada area harga chart untuk menempatkan Garis Horizontal.'
                  : activeTool === 'segment'
                    ? 'Klik titik awal lalu klik titik akhir pada chart untuk menggambar Trendline.'
                    : 'Klik sudut awal lalu klik sudut berlawanan untuk membuat Zona Harga.'}
              </span>
            ) : (
              <span
                className={cn(
                  saveState === 'error'
                    ? 'text-[#C85D68]'
                    : hasUnsavedDrawings
                      ? 'font-semibold text-[#8A6118]'
                      : 'text-[#617287]'
                )}
              >
                {saveMessage}
              </span>
            )}
          </div>
        )}

        {/* Selected Drawing Editor & List Selector */}
        {drawings.length > 0 && (
          <div className="mt-3 flex flex-col gap-2.5 rounded-xl border border-[#C8D8E8]/65 bg-white/60 p-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-[#617287]">
                Daftar Gambar ({ticker}):
              </span>
              {drawings.map((d, idx) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setSelectedDrawingId(d.id)}
                  className={cn(
                    'rounded-md px-2 py-1 text-[11px] font-medium transition-colors',
                    selectedDrawingId === d.id
                      ? 'bg-[#355674] text-white'
                      : 'bg-white/85 text-[#355674] border border-[#C8D8E8]/70 hover:bg-white'
                  )}
                >
                  #{idx + 1} {d.label}
                </button>
              ))}
            </div>

            {selectedDrawingId && (
              <div className="flex flex-wrap items-end gap-2 border-t border-[#C8D8E8]/50 pt-2.5">
                <div>
                  <label
                    htmlFor="draw-label-input"
                    className="block text-[11px] font-semibold text-[#617287]"
                  >
                    Label Gambar
                  </label>
                  <input
                    id="draw-label-input"
                    type="text"
                    value={editLabel}
                    onChange={(e) => setEditLabel(e.target.value)}
                    className="glass-input mt-1 rounded-lg px-2.5 py-1 text-xs text-[#223042]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="draw-price-input"
                    className="block text-[11px] font-semibold text-[#617287]"
                  >
                    Harga Jangkar 1 (Rp)
                  </label>
                  <input
                    id="draw-price-input"
                    type="number"
                    value={editPrice}
                    onChange={(e) => setEditPrice(e.target.value)}
                    className="glass-input mt-1 w-32 rounded-lg px-2.5 py-1 font-mono text-xs text-[#223042]"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleApplySelectedEdit}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#4A7296] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#355674]"
                >
                  <Pencil className="h-3 w-3" aria-hidden="true" />
                  <span>Terapkan Edit</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Clear Confirmation */}
        {confirmClearOpen && (
          <div
            role="alertdialog"
            aria-label="Konfirmasi hapus semua gambar"
            className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#C85D68]/35 bg-[#C85D68]/10 px-4 py-2.5 text-xs"
          >
            <span className="font-medium text-[#6F262E]">
              Hapus seluruh gambar manual untuk saham {ticker}? Tindakan ini tidak memengaruhi overlay Trade Planner.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmClearOpen(false)}
                className="rounded-lg border border-[#C8D8E8] bg-white px-3 py-1.5 font-semibold text-[#355674]"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={!drawingsReady || saveState === 'saving'}
                onClick={() => void handleClearAllDrawings()}
                className="rounded-lg bg-[#C85D68] px-3 py-1.5 font-semibold text-white hover:bg-[#A64852]"
              >
                Ya, Hapus Semua
              </button>
            </div>
          </div>
        )}
      </GlassPanel>

      {/* Sharp unblurred KLineChart canvas */}
      <GlassPanel crisp className="overflow-hidden p-2 sm:p-3">
        {candles.length === 0 ? (
          <div className="flex h-[440px] items-center justify-center text-sm text-[#617287]">
            Data candle OHLCV tidak tersedia untuk ticker ini.
          </div>
        ) : (
          <div
            ref={containerRef}
            className="h-[440px] w-full sm:h-[520px]"
            aria-label={`Grafik harga interaktif ${ticker}`}
          />
        )}
      </GlassPanel>
    </div>
  );
}
