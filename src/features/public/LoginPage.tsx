import React, { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Crown, ShieldCheck, Timer, UserX } from 'lucide-react';
import { DemoBadge, GlassPanel } from '../../components/glass/GlassPrimitives';
import { PublicHeader } from '../../components/layout/PublicHeader';
import { useAuth } from '../../context/AuthContext';
import type { DemoPresetAccountKey } from '../../services/contracts';

const BASE_DEMO_PRESETS: Array<{
  key: DemoPresetAccountKey;
  label: string;
  caption: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    key: 'TRIAL_ACTIVE',
    label: 'Demo Trial Aktif',
    caption: 'Trial 72 jam berjalan',
    icon: Timer,
  },
  {
    key: 'VIP_ACTIVE',
    label: 'Demo VIP Aktif',
    caption: 'Anggota VIP aktif',
    icon: Crown,
  },
  {
    key: 'TRIAL_EXPIRED',
    label: 'Demo Trial Berakhir',
    caption: 'Akses riset terkunci',
    icon: UserX,
  },
];

const DEMO_PRESETS = import.meta.env.DEV
  ? [
      ...BASE_DEMO_PRESETS,
      {
        key: 'DEVELOPER_PREVIEW' as DemoPresetAccountKey,
        label: 'Demo Developer / Admin',
        caption: 'Pratinjau Headquarter (Dev)',
        icon: ShieldCheck,
      },
    ]
  : BASE_DEMO_PRESETS;

export function LoginPage() {
  const { isAuthenticated, loginDemo, loginDemoPreset } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const fromPath =
    (location.state as { from?: string } | null)?.from || '/home';

  const [email, setEmail] = useState('raka.trial@deschart.id');
  const [password, setPassword] = useState('demo1234');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (isAuthenticated) {
    return <Navigate to={fromPath} replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await loginDemo(email, password);
      navigate(fromPath, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal masuk ke sesi demo.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePreset = async (preset: DemoPresetAccountKey) => {
    setError(null);
    setSubmitting(true);
    try {
      await loginDemoPreset(preset);
      navigate('/home', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat akun preset demo.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      <PublicHeader />

      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <GlassPanel strong className="w-full max-w-md p-6 sm:p-8">
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-2xl font-bold text-[#223042]">Masuk</h1>
            <DemoBadge label="AUTH DEMO" />
          </div>
          <p className="mt-1.5 text-sm text-[#617287]">
            Masuk ke ruang kerja riset saham DESCHART. Sesi ini berjalan secara lokal di browser untuk demonstrasi prototype.
          </p>

          {error && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#C85D68]/35 bg-[#C85D68]/10 px-3.5 py-2.5 text-sm text-[#6F262E]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
            <div>
              <label
                htmlFor="login-email"
                className="block text-xs font-semibold text-[#355674]"
              >
                Email
              </label>
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@email.com"
                className="glass-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 text-sm text-[#223042]"
                required
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label
                  htmlFor="login-password"
                  className="block text-xs font-semibold text-[#355674]"
                >
                  Kata Sandi (Demo)
                </label>
                <Link
                  to="/forgot-password"
                  className="text-xs font-medium text-[#4A7296] hover:text-[#223042] hover:underline"
                >
                  Lupa kata sandi?
                </Link>
              </div>
              <input
                id="login-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimal 4 karakter"
                className="glass-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 text-sm text-[#223042]"
                required
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#4A7296] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#355674] disabled:opacity-60"
            >
              <span>{submitting ? 'Memproses...' : 'Masuk'}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>

          <div className="mt-6 border-t border-[#C8D8E8]/70 pt-5">
            <p className="text-xs font-semibold text-[#355674]">
              Akses Cepat Uji Coba (QA Demo Preset)
            </p>
            <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {DEMO_PRESETS.map((preset) => {
                const Icon = preset.icon;
                return (
                  <button
                    key={preset.key}
                    type="button"
                    onClick={() => handlePreset(preset.key)}
                    disabled={submitting}
                    className="flex items-start gap-2.5 rounded-xl border border-[#C8D8E8]/80 bg-white/75 px-3 py-2.5 text-left transition-colors hover:border-[#4A7296]/50 hover:bg-white disabled:opacity-60"
                  >
                    <Icon
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#4A7296]"
                      aria-hidden="true"
                    />
                    <span className="min-w-0">
                      <span className="block text-xs font-semibold text-[#223042]">
                        {preset.label}
                      </span>
                      <span className="block text-[11px] text-[#617287]">
                        {preset.caption}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <p className="mt-5 text-center text-xs text-[#617287]">
            Belum punya akun?{' '}
            <Link
              to="/signup"
              className="font-semibold text-[#4A7296] hover:text-[#223042] hover:underline"
            >
              Daftar &amp; Mulai Trial 3 Hari
            </Link>
          </p>
        </GlassPanel>
      </main>
    </div>
  );
}
