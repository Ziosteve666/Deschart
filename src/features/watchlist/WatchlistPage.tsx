import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowUpRight, Plus, Search, Trash2 } from 'lucide-react';
import {
  DemoBadge,
  GlassPanel,
  RiskDisclaimerBox,
} from '../../components/glass/GlassPrimitives';
import { b3, formatSession, stockPath, type DataMode, type WatchlistSnapshot } from '../../services/b3';
import { b4Enabled } from '../../services/b4/client';
import { useScan } from '../../context/ScanContext';
import { useWatchlist } from '../../context/WatchlistContext';
import {
  cn,
  formatDateId,
  formatIdr,
  formatPctSigned,
} from '../../lib/formatters';
import {
  DEMO_CORPORATE_EVENTS,
  DEMO_STOCKS,
  DEMO_STOCK_MAP,
} from '../../services/demo/seedData';

type SortOption = 'ADDED_DESC' | 'TICKER' | 'CHANGE_DESC' | 'PRICE_DESC';

export function WatchlistPage() {
  const navigate = useNavigate();
  const { entries, storageError, storageLoading, addTicker, removeTicker, refreshFromStorage } = useWatchlist();
  const { stochasticResults, rsiResults } = useScan();

  const [filterQuery, setFilterQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('ADDED_DESC');
  const [quickAddQuery, setQuickAddQuery] = useState('');
  const [quickAddOpen, setQuickAddOpen] = useState(false);

  const [feedSymbols, setFeedSymbols] = useState<{ mode: DataMode; symbols: string[] } | null>(null);
  const [lookupStatus, setLookupStatus] = useState('');

  const [snapshot, setSnapshot] = useState<WatchlistSnapshot | null>(null);
  const [snapshotState, setSnapshotState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [snapshotRefresh, setSnapshotRefresh] = useState(0);
  const symbols = entries.map((entry) => entry.ticker).sort().join(',');

  useEffect(() => {
    if (!b4Enabled || !symbols) {
      setSnapshot(null);
      return;
    }
    const controller = new AbortController();
    setSnapshotState('loading');
    setSnapshot(null);
    b3.watchlist(symbols, controller.signal).then((data) => {
      if (controller.signal.aborted) return;
      setSnapshot(data);
      setSnapshotState('idle');
    }).catch(() => {
      if (!controller.signal.aborted) setSnapshotState('error');
    });
    return () => controller.abort();
  }, [symbols, snapshotRefresh]);

  const snapshotRows = new Map(snapshot?.rows.map((row) => [row.ticker, row]));

  useEffect(() => {
    if (!b4Enabled || !quickAddOpen) return;
    const controller = new AbortController();
    setFeedSymbols(null);
    setLookupStatus('Memuat daftar saham...');
    const timer = window.setTimeout(async () => {
      try {
        const lookup = await b3.tickers(quickAddQuery, controller.signal);
        if (!controller.signal.aborted) {
          setFeedSymbols(lookup);
          setLookupStatus('');
        }
      } catch {
        if (!controller.signal.aborted) setLookupStatus('Daftar saham dari penyedia belum dapat dimuat.');
      }
    }, 180);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [quickAddOpen, quickAddQuery]);

  const quickAddCandidates = useMemo(() => {
    const q = quickAddQuery.trim().toLowerCase();
    const existing = new Set(entries.map((e) => e.ticker));
    if (b4Enabled) {
      return (feedSymbols?.symbols ?? []).filter((ticker) => !existing.has(ticker)).slice(0, 6)
        .map((ticker) => ({ ticker, companyName: '' }));
    }
    return DEMO_STOCKS.filter(
      (s) =>
        !existing.has(s.ticker) &&
        (!q ||
          s.ticker.toLowerCase().includes(q) ||
          s.companyName.toLowerCase().includes(q))
    ).slice(0, 6);
  }, [entries, quickAddQuery, feedSymbols]);

  const enrichedItems = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();

    const rows = entries
      .map((entry) => {
        const stock = b4Enabled ? null : DEMO_STOCK_MAP[entry.ticker] ?? null;
        const stoch = stochasticResults.find((m) => m.ticker === entry.ticker);
        const rsi = rsiResults.find((m) => m.ticker === entry.ticker);
        const corpEvent = DEMO_CORPORATE_EVENTS.find(
          (ev) => ev.ticker === entry.ticker
        );
        return { entry, stock, stoch, rsi, corpEvent };
      })
      .filter((row) => {
        if (!q) return true;
        return (
          row.entry.ticker.toLowerCase().includes(q) ||
          (row.stock?.companyName.toLowerCase().includes(q) ?? false)
        );
      });

    rows.sort((a, b) => {
      if (sortBy === 'TICKER') {
        return a.entry.ticker.localeCompare(b.entry.ticker);
      }
      if (sortBy === 'CHANGE_DESC') {
        return (b.stock?.dailyChangePct ?? -999) - (a.stock?.dailyChangePct ?? -999);
      }
      if (sortBy === 'PRICE_DESC') {
        return (b.stock?.latestPrice ?? 0) - (a.stock?.latestPrice ?? 0);
      }
      return b.entry.addedAt.localeCompare(a.entry.addedAt);
    });

    return rows;
  }, [entries, filterQuery, sortBy, stochasticResults, rsiResults]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-[#223042]">
              Watchlist
            </h1>
            {!b4Enabled && <DemoBadge label="DATA DEMO · LOKAL" />}
            {(feedSymbols?.mode === 'fixture' || snapshot?.mode === 'fixture') && <DemoBadge label="DATA UJI SINTETIS" />}
          </div>
          <p className="mt-1 text-sm text-[#617287]">
            {b4Enabled ? 'Daftar pantauan tersimpan di akun. Ringkasan mengikuti hasil pemindaian yang tersedia.'
              : 'Daftar pantauan saham tersimpan di browser ini beserta ringkasan sinyal teknikal dan agenda corporate action.'}
          </p>
        </div>

        {/* Quick Add from Watchlist */}
        <div className="relative w-full sm:w-72">
          <div className="glass-panel flex items-center gap-2 rounded-xl px-3 py-2">
            <Plus className="h-4 w-4 text-[#4A7296] shrink-0" aria-hidden="true" />
            <input
              type="text"
              value={quickAddQuery}
              onFocus={() => setQuickAddOpen(true)}
              onBlur={() => window.setTimeout(() => setQuickAddOpen(false), 180)}
              onChange={(e) => {
                setQuickAddQuery(e.target.value);
                setQuickAddOpen(true);
              }}
              aria-label="Tambah saham cepat ke Watchlist"
              placeholder={b4Enabled ? 'Tambah kode saham...' : 'Tambah ticker (misal: BBCA)...'}
              className="w-full bg-transparent text-xs text-[#223042] placeholder:text-[#617287] focus:outline-none"
            />
          </div>

          {quickAddOpen && (
            <div className="absolute right-0 left-0 z-30 mt-1.5 rounded-2xl glass-popover p-1.5 max-h-60 overflow-y-auto">
              {quickAddCandidates.length === 0 ? (
                <div className="px-3 py-2.5 text-xs text-[#617287]">
                  {lookupStatus || 'Tidak ada emiten lain yang cocok.'}
                </div>
              ) : (
                quickAddCandidates.map((s) => (
                  <button
                    key={s.ticker}
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      addTicker(s.ticker);
                      setQuickAddQuery('');
                      setQuickAddOpen(false);
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs hover:bg-[#DCE9F5]/80"
                  >
                    <span className="truncate font-semibold text-[#223042]">
                      <span className="font-mono">{s.ticker}</span>{s.companyName && ` · ${s.companyName}`}
                    </span>
                    <span className="font-mono text-[#4A7296] shrink-0">
                      + Tambah
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      </div>

      {storageError && (
        <RiskDisclaimerBox title={b4Enabled ? "Gangguan Penyimpanan Akun" : "Gangguan Penyimpanan Lokal"} variant="warning">
          {storageError} {b4Enabled && <button type="button" className="underline" onClick={refreshFromStorage}>Muat ulang</button>}
        </RiskDisclaimerBox>
      )}

      {entries.length > 0 && (
        <GlassPanel className="p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-sm">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#617287]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              aria-label="Filter daftar watchlist"
              placeholder="Cari dalam watchlist..."
              className="glass-input w-full rounded-xl py-2 pl-9 pr-3 text-xs text-[#223042]"
            />
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="wl-sort" className="text-xs font-medium text-[#617287]">
              Urutkan:
            </label>
            <select
              id="wl-sort"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="glass-input rounded-xl px-3 py-2 text-xs font-semibold text-[#223042]"
            >
              <option value="ADDED_DESC">Terbaru Ditambahkan</option>
              <option value="TICKER">Kode Ticker (A–Z)</option>
              {!b4Enabled && <option value="CHANGE_DESC">Perubahan Harian (%)</option>}
              {!b4Enabled && <option value="PRICE_DESC">Harga Tertinggi</option>}
            </select>
          </div>
        </GlassPanel>
      )}

      {b4Enabled && symbols && snapshotState === 'loading' &&
        <p role="status" className="text-sm text-[#617287]">Memuat ringkasan pemindaian…</p>}
      {b4Enabled && symbols && snapshotState === 'error' && <div className="text-sm text-[#9B3B45]">
        <span role="alert">Ringkasan pemindaian belum dapat dimuat.</span>{' '}
        <button type="button" className="underline" onClick={() => setSnapshotRefresh((value) => value + 1)}>Muat ulang</button>
      </div>}
      {snapshot?.session && <p className="text-sm text-[#617287]">
        {snapshot.current ? 'Sesi pemindaian' : 'Ringkasan dari sesi sebelumnya'} {formatSession(snapshot.session)}
      </p>}

      {storageLoading && entries.length === 0 ? (
        <p role="status" className="text-sm text-[#617287]">Memuat Watchlist...</p>
      ) : entries.length === 0 ? (
        <GlassPanel strong className="p-8 text-center">
          <h2 className="text-lg font-bold text-[#223042]">
            Watchlist kamu masih kosong
          </h2>
          <p className="mt-1.5 text-sm text-[#617287]">
            Tambahkan saham dari pencarian Home, Profil Saham, Screener, atau kotak tambah cepat di atas.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <Link
              to="/home"
              className="rounded-xl bg-[#4A7296] px-4 py-2 text-xs font-semibold text-white hover:bg-[#355674]"
            >
              Cari Saham di Home
            </Link>
            <Link
              to="/screener"
              className="rounded-xl border border-[#C8D8E8] bg-white/80 px-4 py-2 text-xs font-semibold text-[#355674] hover:bg-white"
            >
              Jelajahi Screener
            </Link>
          </div>
        </GlassPanel>
      ) : enrichedItems.length === 0 ? (
        <GlassPanel crisp className="p-8 text-center text-sm text-[#617287]">
          Tidak ada saham di Watchlist yang cocok dengan kata kunci "{filterQuery}".
        </GlassPanel>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {enrichedItems.map(({ entry, stock, stoch, rsi, corpEvent }) => {
            if (!stock) {
              const row = snapshotRows.get(entry.ticker);
              const priceChange = row?.close != null && row.previous_close ? (row.close / row.previous_close - 1) * 100 : null;
              return (
                <GlassPanel key={entry.ticker} crisp className="p-4 flex items-center justify-between">
                  <div>
                    {b4Enabled ? <>
                      <Link to={stockPath(entry.ticker, row?.analysis_id)} className="font-mono text-base font-bold text-[#223042] underline">
                        {entry.ticker}
                      </Link>
                      {row?.close != null ? <p className="text-sm tabular-nums text-[#355674]">
                        {formatIdr(row.close)}{priceChange !== null && ` · ${formatPctSigned(priceChange)}`}
                      </p> : <p className="text-xs text-[#617287]">Harga dari pemindaian belum tersedia.</p>}
                      {(row?.stochastic || row?.rsi) && <p className="text-xs text-[#355674]">
                        {[row.stochastic, row.rsi].filter(Boolean).join(' · ')}
                      </p>}
                      <Link className="mt-1 inline-block text-xs font-semibold text-[#355674] underline"
                        to={stockPath(entry.ticker, row?.analysis_id, 'planner')}>Trade Planner</Link>
                    </> : <>
                    <p className="font-mono text-base font-bold text-[#223042]">
                      {entry.ticker}
                    </p>
                    <p className="text-xs text-[#C85D68]">
                      Data saham tidak tersedia pada katalog demo saat ini.
                    </p></>}
                  </div>
                  <button
                    type="button"
                    onClick={() => removeTicker(entry.ticker)}
                    aria-label={`Hapus ${entry.ticker} dari Watchlist`}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#C85D68]/35 px-3 py-1.5 text-xs font-semibold text-[#9B3B45]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Hapus</span>
                  </button>
                </GlassPanel>
              );
            }

            const positive = stock.dailyChangePct >= 0;

            return (
              <GlassPanel key={entry.ticker} crisp className="p-4 sm:p-5 flex flex-col justify-between gap-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-lg font-bold text-[#223042]">
                        {stock.ticker}
                      </span>
                      <span className="text-xs text-[#617287]">
                        {stock.liquidityLabel}
                      </span>
                    </div>
                    <p className="truncate text-sm font-medium text-[#355674]">
                      {stock.companyName}
                    </p>
                    <p className="text-xs text-[#617287]">{stock.sector}</p>
                  </div>

                  <div className="text-right font-mono tabular-nums shrink-0">
                    <p className="text-base font-bold text-[#223042]">
                      {formatIdr(stock.latestPrice)}
                    </p>
                    <p
                      className={cn(
                        'text-xs font-semibold',
                        positive ? 'text-[#13856E]' : 'text-[#C85D68]'
                      )}
                    >
                      {formatPctSigned(stock.dailyChangePct)}
                    </p>
                  </div>
                </div>

                {/* Signal & Corporate Action Indicators */}
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {stoch && (
                    <span
                      className={cn(
                        'rounded-md border px-2 py-0.5 font-semibold',
                        stoch.signalType === 'GOLDEN_CROSS'
                          ? 'border-[#13856E]/30 bg-[#13856E]/10 text-[#0F6956]'
                          : stoch.signalType === 'DEAD_CROSS'
                            ? 'border-[#C85D68]/35 bg-[#C85D68]/10 text-[#9B3B45]'
                            : 'border-[#D5A04A]/40 bg-[#D5A04A]/14 text-[#8A6118]'
                      )}
                    >
                      Stoch:{' '}
                      {stoch.signalType === 'GOLDEN_CROSS'
                        ? 'Golden Cross'
                        : stoch.signalType === 'DEAD_CROSS'
                          ? 'Dead Cross'
                          : 'Early Signal'}{' '}
                      ({stoch.signalAgeLabel})
                    </span>
                  )}

                  {rsi && (
                    <span className="rounded-md border border-[#4A7296]/30 bg-[#DCE9F5]/80 px-2 py-0.5 font-semibold text-[#355674]">
                      RSI Div: {rsi.direction === 'BULLISH' ? 'Bullish' : 'Bearish'} ({rsi.status})
                    </span>
                  )}

                  {corpEvent && (
                    <Link
                      to="/corporate-actions"
                      className="rounded-md border border-[#C8D8E8] bg-white px-2 py-0.5 font-semibold text-[#355674] hover:bg-[#DCE9F5]"
                    >
                      CA: {corpEvent.eventTypeLabel} · {formatDateId(corpEvent.primaryDate)}
                    </Link>
                  )}

                  {!stoch && !rsi && !corpEvent && (
                    <span className="text-[#617287]">
                      Belum ada sinyal aktif pada snapshot demo.
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-[#C8D8E8]/55 pt-3">
                  <button
                    type="button"
                    onClick={() => removeTicker(stock.ticker)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#C85D68]/30 bg-[#C85D68]/8 px-3 py-1.5 text-xs font-semibold text-[#9B3B45] hover:bg-[#C85D68]/15"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Hapus</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigate(`/stocks/${stock.ticker}`)}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#4A7296] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#355674]"
                  >
                    <span>Buka Profil</span>
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </GlassPanel>
            );
          })}
        </div>
      )}
    </div>
  );
}
