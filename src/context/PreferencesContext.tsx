import React, { createContext, useCallback, useContext, useState } from 'react';
import { services } from '../services';
import type { UserPreferences } from '../types/domain';

interface PreferencesContextValue {
  preferences: UserPreferences;
  updatePreferences: (patch: Partial<UserPreferences>) => UserPreferences;
  resetPreferences: () => UserPreferences;
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

export function PreferencesProvider({ children }: { children: React.ReactNode }) {
  const [preferences, setPreferences] = useState<UserPreferences>(() =>
    services.preferences.get()
  );

  const updatePreferences = useCallback((patch: Partial<UserPreferences>) => {
    const next = services.preferences.save({
      ...preferences,
      ...patch,
    });
    setPreferences(next);
    return next;
  }, [preferences]);

  const resetPreferences = useCallback(() => {
    const fresh = services.preferences.reset();
    setPreferences(fresh);
    return fresh;
  }, []);

  return (
    <PreferencesContext.Provider
      value={{ preferences, updatePreferences, resetPreferences }}
    >
      {children}
    </PreferencesContext.Provider>
  );
}

export function usePreferences(): PreferencesContextValue {
  const ctx = useContext(PreferencesContext);
  if (!ctx) {
    throw new Error('usePreferences must be used inside PreferencesProvider');
  }
  return ctx;
}
