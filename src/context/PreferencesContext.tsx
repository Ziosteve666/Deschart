import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { services } from '../services';
import { b4Enabled } from '../services/b4/client';
import { getPreferences, patchPreferences } from '../services/b4/research';
import { DEFAULT_USER_PREFERENCES } from '../services/demo/seedData';
import type { UserPreferences } from '../types/domain';
import { useAuth } from './AuthContext';

interface PreferencesContextValue {
  preferences: UserPreferences;
  updatePreferences: (patch: Partial<UserPreferences>) => Promise<void>;
  resetPreferences: () => Promise<void>;
  refreshPreferences: () => Promise<void>;
  preferencesError: string | null;
  preferencesReady: boolean;
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

export function PreferencesProvider({ children }: { children: React.ReactNode }) {
  const { session, isAuthenticated } = useAuth();
  const userId = isAuthenticated ? session?.user.id : undefined;
  const [preferences, setPreferences] = useState<UserPreferences>(() =>
    b4Enabled ? DEFAULT_USER_PREFERENCES : services.preferences.get()
  );
  const [preferencesReady, setPreferencesReady] = useState(!b4Enabled);
  const [preferencesError, setPreferencesError] = useState<string | null>(null);
  const queue = useRef(Promise.resolve());
  const current = useRef(preferences);

  const enqueue = useCallback((load: () => UserPreferences | Promise<UserPreferences>) => {
    const work = queue.current.then(async () => {
      const next = await load();
      current.current = next;
      setPreferences(next);
      setPreferencesReady(true);
      setPreferencesError(null);
    });
    queue.current = work.catch((err: unknown) => {
      setPreferencesError(err instanceof Error ? err.message : 'Preferensi belum dapat disinkronkan.');
    });
    return work;
  }, []);

  const refreshPreferences = useCallback(() => {
    if (b4Enabled && !userId) return Promise.resolve();
    return enqueue(() => userId && b4Enabled ? getPreferences(userId) : services.preferences.get());
  }, [enqueue, userId]);

  useEffect(() => {
    void refreshPreferences().catch(() => {});
  }, [refreshPreferences]);

  const updatePreferences = useCallback((patch: Partial<UserPreferences>) => {
    if (b4Enabled && !userId) return Promise.reject(new Error('Silakan masuk kembali.'));
    return enqueue(() => userId && b4Enabled ? patchPreferences(userId, patch)
      : services.preferences.save({ ...current.current, ...patch }));
  }, [enqueue, userId]);

  const resetPreferences = useCallback(() => updatePreferences(DEFAULT_USER_PREFERENCES), [updatePreferences]);

  return (
    <PreferencesContext.Provider value={{ preferences, updatePreferences, resetPreferences, refreshPreferences, preferencesError, preferencesReady }}>
      {children}
    </PreferencesContext.Provider>
  );
}

export function usePreferences(): PreferencesContextValue {
  const ctx = useContext(PreferencesContext);
  if (!ctx) throw new Error('usePreferences must be used inside PreferencesProvider');
  return ctx;
}
