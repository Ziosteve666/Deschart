import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { services } from '../services';
import { accountSession, b4Enabled, requireSupabase, supabase } from '../services/b4/client';
import type { DemoPresetAccountKey } from '../services/contracts';
import type { AuthSession } from '../types/domain';

interface AuthContextValue {
  session: AuthSession | null;
  isAuthenticated: boolean;
  loading: boolean;
  recovering: boolean;
  login: (email: string, password: string) => Promise<AuthSession>;
  loginQuickDemo: () => Promise<AuthSession>;
  loginDemoPreset: (preset: DemoPresetAccountKey) => Promise<AuthSession>;
  signup: (
    name: string,
    email: string,
    password: string
  ) => Promise<{ accepted: boolean; message: string; session?: AuthSession }>;
  requestPasswordReset: (email: string) => Promise<{ sent: boolean; message: string }>;
  updatePassword: (password: string) => Promise<void>;
  refreshSession: () => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(() =>
    b4Enabled ? null : services.auth.getCurrentSession()
  );
  const [loading, setLoading] = useState(Boolean(supabase));
  const [recovering, setRecovering] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, next) => {
      if (event === 'PASSWORD_RECOVERY') setRecovering(true);
      if (!next) setRecovering(false);
      setSession(next ? accountSession(next) : null);
      setLoading(false);
    });
    return () => subscription.unsubscribe();
  }, []);

  const refreshSession = useCallback(() => {
    if (!b4Enabled) setSession(services.auth.getCurrentSession());
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    let next: AuthSession;
    if (b4Enabled) {
      const { data, error } = await requireSupabase().auth.signInWithPassword({ email: email.trim(), password });
      if (error || !data.session) {
        if (error?.status === 429) throw new Error('Terlalu banyak percobaan. Coba lagi sebentar.');
        if (error?.status === 0 || (error?.status ?? 0) >= 500) throw new Error('Layanan masuk sementara tidak tersedia.');
        if (error?.code === 'email_not_confirmed') throw new Error('Konfirmasi alamat email sebelum masuk.');
        throw new Error('Email atau kata sandi tidak cocok.');
      }
      next = accountSession(data.session);
    } else {
      next = await services.auth.loginDemo(email, password);
    }
    setSession(next);
    return next;
  }, []);

  const loginQuickDemo = useCallback(async () => {
    if (b4Enabled) throw new Error('Gunakan akun DESCHART untuk masuk.');
    const next = await services.auth.loginQuickDemo();
    setSession(next);
    return next;
  }, []);

  const loginDemoPreset = useCallback(async (preset: DemoPresetAccountKey) => {
    if (b4Enabled) throw new Error('Gunakan akun DESCHART untuk masuk.');
    const next = await services.auth.loginDemoPreset(preset);
    setSession(next);
    return next;
  }, []);

  const signup = useCallback(async (name: string, email: string, password: string) => {
    if (!b4Enabled) {
      const res = await services.auth.signupDemo(name, email, password);
      if (res.session) setSession(res.session);
      return res;
    }
    if (!name.trim() || name.trim().length > 100 || !email.includes('@') || password.length < 8) {
      throw new Error('Isi nama, email yang valid, dan kata sandi minimal 8 karakter.');
    }
    const { data, error } = await requireSupabase().auth.signUp({
      email: email.trim(),
      password,
      options: { data: { name: name.trim() }, emailRedirectTo: `${window.location.origin}/login` },
    });
    if (error) throw new Error('Pendaftaran belum berhasil. Periksa data dan coba kembali sebentar.');
    const next = data.session ? accountSession(data.session) : undefined;
    if (next) setSession(next);
    return {
      accepted: true,
      session: next,
      message: next ? 'Akun DESCHART berhasil dibuat.' : 'Periksa email untuk mengonfirmasi akun. Jika sudah mendaftar, gunakan tautan Masuk.',
    };
  }, []);

  const requestPasswordReset = useCallback(async (email: string) => {
    if (!b4Enabled) return services.auth.requestPasswordResetDemo(email);
    if (!email.includes('@')) throw new Error('Masukkan alamat email yang valid.');
    const { error } = await requireSupabase().auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (error) throw new Error('Permintaan belum berhasil. Coba kembali sebentar.');
    return { sent: true, message: 'Jika email terdaftar, tautan reset akan dikirim. Buka tautan di browser yang sama.' };
  }, []);

  const logout = useCallback(async () => {
    if (b4Enabled) {
      const { error } = await requireSupabase().auth.signOut({ scope: 'local' });
      if (error) throw new Error('Belum berhasil keluar. Coba lagi saat koneksi tersedia.');
    } else {
      await services.auth.logout();
    }
    setSession(null);
    setRecovering(false);
  }, []);

  const updatePassword = useCallback(async (password: string) => {
    if (!recovering || !session || password.length < 8) throw new Error('Gunakan tautan pemulihan dan kata sandi minimal 8 karakter.');
    const { error } = await requireSupabase().auth.updateUser({ password });
    if (error) throw new Error('Kata sandi belum dapat diperbarui. Gunakan kata sandi baru dan coba lagi.');
    setRecovering(false);
  }, [recovering, session]);

  return (
    <AuthContext.Provider value={{
      session,
      isAuthenticated: Boolean(session) && !recovering,
      loading,
      recovering,
      login,
      loginQuickDemo,
      loginDemoPreset,
      signup,
      requestPasswordReset,
      updatePassword,
      refreshSession,
      logout,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
