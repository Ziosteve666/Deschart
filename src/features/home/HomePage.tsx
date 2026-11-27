import React, { useEffect, useId, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bookmark, Search, X } from 'lucide-react';
import { DemoBadge } from '../../components/glass/GlassPrimitives';
import { useWatchlist } from '../../context/WatchlistContext';
import { cn, formatIdr, formatPctSigned } from '../../lib/formatters';
import { b3, type DataMode } from '../../services/b3';
import { b4Enabled } from '../../services/b4/client';
import { services } from '../../services';
import type { TickerStock } from '../../types/domain';

type SearchResult = Pick<TickerStock, 'ticker'> & Partial<Pick<TickerStock, 'companyName' | 'sector' | 'dailyChangePct' | 'latestPrice'>>;

export function HomePage() {
  const navigate = useNavigate();
  const { isInWatchlist, toggleTicker, storageError } = useWatchlist();

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [mode, setMode] = useState<DataMode | null>(null);
  const [loading, setLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listboxId = useId();

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLookupError(null);
    const runSearch = async () => {
      try {
        const lookup = b4Enabled ? await b3.tickers(query, controller.signal) : null;
        const items = lookup ? lookup.symbols.map((ticker) => ({ ticker })) : await services.tickerUniverse.searchTickers(query);
        if (!controller.signal.aborted) {
          setMode(lookup?.mode ?? null);
          setResults(items);
          setActiveIndex(items.length > 0 ? 0 : -1);
        }
      } catch {
        if (!controller.signal.aborted) {
          setLookupError(b4Enabled ? 'Daftar saham dari penyedia belum dapat dimuat.' : 'Gagal memuat daftar saham demo.');
          setResults([]);
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    const timer = window.setTimeout(() => void runSearch(), b4Enabled ? 180 : 0);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [query]);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const openStock = (ticker: string) => {
    setIsOpen(false);
    navigate(`/stocks/${ticker}`);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setIsOpen(false);
      return;
    }
    if (!isOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      setIsOpen(true);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (results.length > 0) {
        setActiveIndex((prev) => (prev + 1) % results.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (results.length > 0) {
        setActiveIndex((prev) => (prev <= 0 ? results.length - 1 : prev - 1));
      }
    } else if (e.key === 'Enter' && !loading) {
      if (isOpen && activeIndex >= 0 && results[activeIndex]) {
        e.preventDefault();
        openStock(results[activeIndex].ticker);
      } else if (results.length === 1) {
        e.preventDefault();
        openStock(results[0].ticker);
      }
    }
  };

  const clearSearch = () => {
    setQuery('');
    setIsOpen(true);
    inputRef.current?.focus();
  };

  return (
    <div className="relative flex min-h-[calc(100vh-9.5rem)] flex-col items-center justify-center px-2 py-8">
      <div className="w-full max-w-2xl text-center">
        <h1 className="text-2xl font-bold tracking-tight text-[#223042] sm:text-4xl [text-wrap:balance]">
          Cari saham BEI untuk dianalisis
        </h1>
        {b4Enabled && <Link to="/screener" className="mt-3 inline-block text-sm font-semibold text-[#355674] underline">
          Buka Screener
        </Link>}

        <div ref={containerRef} className="relative mt-6 text-left">
          <div className="glass-panel-strong flex items-center gap-3 rounded-2xl px-4 py-3 sm:px-5 sm:py-3.5 focus-within:ring-2 focus-within:ring-[#4A7296]/40">
            <Search
              className="h-5 w-5 shrink-0 text-[#4A7296]"
              aria-hidden="true"
            />
            <input
              ref={inputRef}
              type="text"
              role="combobox"
              aria-expanded={isOpen}
              aria-controls={listboxId}
              aria-activedescendant={
                activeIndex >= 0 && results[activeIndex]
                  ? `stock-opt-${results[activeIndex].ticker}`
                  : undefined
              }
              aria-autocomplete="list"
              aria-label={b4Enabled ? 'Cari kode saham' : 'Cari kode saham atau nama perusahaan BEI'}
              value={query}
              onFocus={() => setIsOpen(true)}
              onChange={(e) => {
                setQuery(e.target.value);
                setIsOpen(true);
              }}
              onKeyDown={handleKeyDown}
              placeholder={b4Enabled ? 'Ketik kode saham...' : 'Ketik kode atau nama emiten (misal: BBCA, Bank Mandiri, ADRO)...'}
              className="w-full bg-transparent text-base text-[#223042] placeholder:text-[#617287]/80 focus:outline-none"
            />
            {query.length > 0 && (
              <button
                type="button"
                onClick={clearSearch}
                aria-label="Hapus kata kunci pencarian"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#617287] transition-colors hover:bg-[#DCE9F5]/80 hover:text-[#223042]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>

          {isOpen && (
            <div
              id={listboxId}
              role="listbox"
              aria-label="Hasil pencarian saham"
              className="absolute left-0 right-0 z-30 mt-2.5 max-h-80 overflow-y-auto rounded-2xl glass-popover p-2"
            >
              {loading && (
                <div className="px-4 py-6 text-center text-sm text-[#617287]">
                  Mencari emiten...
                </div>
              )}

              {!loading && lookupError && (
                <div className="px-4 py-5 text-center text-sm text-[#C85D68]">
                  {lookupError}
                </div>
              )}

              {!loading && !lookupError && results.length === 0 && (
                <div className="px-4 py-6 text-center">
                  <p className="text-sm font-semibold text-[#223042]">
                    Emiten tidak ditemukan
                  </p>
                  <p className="mt-1 text-xs text-[#617287]">
                    {b4Enabled ? `Tidak ada kode yang cocok dengan “${query}” pada daftar penyedia.`
                      : `Tidak ada kode atau nama perusahaan yang cocok dengan “${query}” dalam katalog demo saat ini.`}
                  </p>
                </div>
              )}

              {!loading && !lookupError && results.length > 0 && (
                <ul className="space-y-1">
                  {results.map((stock, idx) => {
                    const isSelected = idx === activeIndex;
                    const saved = isInWatchlist(stock.ticker);
                    const change = stock.dailyChangePct;

                    return (
                      <li
                        key={stock.ticker}
                        id={`stock-opt-${stock.ticker}`}
                        role="option"
                        aria-selected={isSelected}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => openStock(stock.ticker)}
                        className={cn(
                          'flex cursor-pointer items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 transition-colors',
                          isSelected
                            ? 'bg-[#DCE9F5]/90'
                            : 'hover:bg-white/75'
                        )}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-sm font-bold text-[#223042]">
                              {stock.ticker}
                            </span>
                            <span className="truncate text-sm text-[#355674]">
                              {stock.companyName}
                            </span>
                          </div>
                          <p className="mt-0.5 truncate text-xs text-[#617287]">
                            {stock.sector}
                          </p>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          {stock.latestPrice !== undefined && change !== undefined && <div className="text-right tabular-nums">
                            <p className="font-mono text-sm font-semibold text-[#223042]">
                              {formatIdr(stock.latestPrice)}
                            </p>
                            <p
                              className={cn(
                                'font-mono text-xs font-medium',
                                change >= 0 ? 'text-[#13856E]' : 'text-[#C85D68]'
                              )}
                            >
                              {formatPctSigned(change)}
                            </p>
                          </div>}

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleTicker(stock.ticker);
                            }}
                            aria-label={
                              saved
                                ? `Hapus ${stock.ticker} dari Watchlist`
                                : `Simpan ${stock.ticker} ke Watchlist`
                            }
                            className={cn(
                              'inline-flex h-9 w-9 items-center justify-center rounded-lg border transition-colors',
                              saved
                                ? 'border-[#4A7296]/35 bg-[#4A7296]/12 text-[#355674]'
                                : 'border-[#C8D8E8]/60 bg-white/60 text-[#617287] hover:text-[#223042]'
                            )}
                          >
                            <Bookmark
                              className={cn('h-4 w-4', saved && 'fill-current')}
                              aria-hidden="true"
                            />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </div>

        <p className="mt-4 text-xs text-[#617287] sm:text-sm">
          Gunakan tombol panah atas/bawah dan tekan Enter untuk membuka profil saham.
        </p>
      </div>

      {storageError && <p role="alert" className="mt-4 text-sm text-[#9B3B45]">{storageError}</p>}
      {(!b4Enabled || mode === 'fixture') && (
        <div className="mt-10 flex items-center gap-2 text-xs text-[#617287]">
          <DemoBadge label={b4Enabled ? 'DATA UJI SINTETIS' : 'DATA DEMO'} />
          <span>{b4Enabled ? 'Kode uji menggunakan emiten rekaan.' : 'Harga dan sinyal menggunakan fixture simulasi lokal.'}</span>
        </div>
      )}
    </div>
  );
}
