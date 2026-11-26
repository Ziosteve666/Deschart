import React, { createContext, useCallback, useContext, useState } from 'react';
import { services } from '../services';
import type { WatchlistEntry } from '../types/domain';

interface WatchlistContextValue {
  entries: WatchlistEntry[];
  storageError: string | null;
  isInWatchlist: (ticker: string) => boolean;
  addTicker: (ticker: string) => void;
  removeTicker: (ticker: string) => void;
  toggleTicker: (ticker: string) => boolean;
  refreshFromStorage: () => void;
}

const WatchlistContext = createContext<WatchlistContextValue | null>(null);

export function WatchlistProvider({ children }: { children: React.ReactNode }) {
  const initial = services.watchlist.list();
  const [entries, setEntries] = useState<WatchlistEntry[]>(initial.entries);
  const [storageError, setStorageError] = useState<string | null>(
    initial.storageError
  );

  const refreshFromStorage = useCallback(() => {
    const res = services.watchlist.list();
    setEntries(res.entries);
    setStorageError(res.storageError);
  }, []);

  const isInWatchlist = useCallback(
    (ticker: string) => {
      const upper = ticker.toUpperCase();
      return entries.some((e) => e.ticker === upper);
    },
    [entries]
  );

  const addTicker = useCallback((ticker: string) => {
    const res = services.watchlist.add(ticker);
    setEntries(res.entries);
    setStorageError(res.storageError);
  }, []);

  const removeTicker = useCallback((ticker: string) => {
    const res = services.watchlist.remove(ticker);
    setEntries(res.entries);
    setStorageError(res.storageError);
  }, []);

  const toggleTicker = useCallback(
    (ticker: string) => {
      const upper = ticker.toUpperCase();
      if (entries.some((e) => e.ticker === upper)) {
        removeTicker(upper);
        return false;
      }
      addTicker(upper);
      return true;
    },
    [entries, addTicker, removeTicker]
  );

  return (
    <WatchlistContext.Provider
      value={{
        entries,
        storageError,
        isInWatchlist,
        addTicker,
        removeTicker,
        toggleTicker,
        refreshFromStorage,
      }}
    >
      {children}
    </WatchlistContext.Provider>
  );
}

export function useWatchlist(): WatchlistContextValue {
  const ctx = useContext(WatchlistContext);
  if (!ctx) {
    throw new Error('useWatchlist must be used inside WatchlistProvider');
  }
  return ctx;
}
