import React, { createContext, useCallback, useContext, useState } from 'react';
import { services } from '../services';
import type { DemoPresetAccountKey } from '../services/contracts';
import type { AuthSession } from '../types/domain';

interface AuthContextValue {
  session: AuthSession | null;
  isAuthenticated: boolean;
  loginDemo: (email: string, password: string) => Promise<AuthSession>;
  loginQuickDemo: () => Promise<AuthSession>;
  loginDemoPreset: (preset: DemoPresetAccountKey) => Promise<AuthSession>;
  signupDemo: (
    name: string,
    email: string,
    password: string
  ) => Promise<{ accepted: boolean; message: string; session?: AuthSession }>;
  requestPasswordResetDemo: (
    email: string
  ) => Promise<{ sent: boolean; message: string }>;
  refreshSession: () => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(() =>
    services.auth.getCurrentSession()
  );

  const refreshSession = useCallback(() => {
    setSession(services.auth.getCurrentSession());
  }, []);

  const loginDemo = useCallback(async (email: string, password: string) => {
    const next = await services.auth.loginDemo(email, password);
    setSession(next);
    return next;
  }, []);

  const loginQuickDemo = useCallback(async () => {
    const next = await services.auth.loginQuickDemo();
    setSession(next);
    return next;
  }, []);

  const loginDemoPreset = useCallback(async (preset: DemoPresetAccountKey) => {
    const next = await services.auth.loginDemoPreset(preset);
    setSession(next);
    return next;
  }, []);

  const signupDemo = useCallback(
    async (name: string, email: string, password: string) => {
      const res = await services.auth.signupDemo(name, email, password);
      if (res.session) {
        setSession(res.session);
      }
      return res;
    },
    []
  );

  const requestPasswordResetDemo = useCallback(async (email: string) => {
    return services.auth.requestPasswordResetDemo(email);
  }, []);

  const logout = useCallback(async () => {
    await services.auth.logout();
    setSession(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        session,
        isAuthenticated: Boolean(session),
        loginDemo,
        loginQuickDemo,
        loginDemoPreset,
        signupDemo,
        requestPasswordResetDemo,
        refreshSession,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
