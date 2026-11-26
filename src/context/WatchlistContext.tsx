import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { services } from '../services';
import { b4Enabled } from '../services/b4/client';
import { getWatchlist, setWatchlistItem } from '../services/b4/research';
import type { WatchlistEntry } from '../types/domain';
import { useAuth } from './AuthContext';

interface WatchlistContextValue {
  entries: WatchlistEntry[];
  storageError: string | null;
  storageLoading: boolean;
  isInWatchlist: (ticker: string) => boolean;
  addTicker: (ticker: string) => void;
  removeTicker: (ticker: string) => void;
  toggleTicker: (ticker: string) => boolean;
  refreshFromStorage: () => void;
}

const WatchlistContext = createContext<WatchlistContextValue | null>(null);

export function WatchlistProvider({ children }: { children: React.ReactNode }) {
  const { session, isAuthenticated } = useAuth();
  const userId = isAuthenticated ? session?.user.id : undefined;
  const [result, setResult] = useState(() => b4Enabled
    ? { entries: [] as WatchlistEntry[], storageError: null as string | null }
    : services.watchlist.list());
  const [storageLoading, setStorageLoading] = useState(Boolean(b4Enabled && userId));
  const queue = useRef(Promise.resolve());
  const pending = useRef(new Set<string>());

  const enqueue = useCallback((operation: () => Promise<void>) => {
    queue.current = queue.current.then(operation).catch((err: unknown) => {
      setResult((current) => ({
        ...current, storageError: err instanceof Error ? err.message : 'Watchlist belum dapat disinkronkan.',
      }));
    });
  }, []);

  const refreshFromStorage = useCallback(() => {
    if (!b4Enabled) {
      setResult(services.watchlist.list());
    } else if (userId) {
      setStorageLoading(true);
      enqueue(async () => {
        try {
          setResult({ entries: await getWatchlist(userId), storageError: null });
        } finally {
          setStorageLoading(false);
        }
      });
    }
  }, [userId, enqueue]);

  useEffect(() => {
    refreshFromStorage();
  }, [refreshFromStorage]);

  const changeTicker = useCallback((ticker: string, add: boolean) => {
    const symbol = ticker.toUpperCase();
    if (!b4Enabled) {
      setResult(add ? services.watchlist.add(symbol) : services.watchlist.remove(symbol));
    } else if (userId && !pending.current.has(symbol)) {
      pending.current.add(symbol);
      enqueue(async () => {
        try {
          await setWatchlistItem(userId, symbol, add);
          setResult({ entries: await getWatchlist(userId), storageError: null });
        } finally {
          pending.current.delete(symbol);
        }
      });
    }
  }, [userId, enqueue]);

  const isInWatchlist = (ticker: string) => result.entries.some((entry) => entry.ticker === ticker.toUpperCase());

  return (
    <WatchlistContext.Provider value={{
      ...result,
      storageLoading,
      isInWatchlist,
      addTicker: (ticker) => changeTicker(ticker, true),
      removeTicker: (ticker) => changeTicker(ticker, false),
      toggleTicker: (ticker) => {
        const add = !isInWatchlist(ticker);
        changeTicker(ticker, add);
        return add;
      },
      refreshFromStorage,
    }}>
      {children}
    </WatchlistContext.Provider>
  );
}

export function useWatchlist(): WatchlistContextValue {
  const ctx = useContext(WatchlistContext);
  if (!ctx) throw new Error('useWatchlist must be used inside WatchlistProvider');
  return ctx;
}
