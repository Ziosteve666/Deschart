import React, { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Clock } from 'lucide-react';
import { DemoBadge, GlassPanel } from '../../components/glass/GlassPrimitives';
import { PublicHeader } from '../../components/layout/PublicHeader';
import { b4Enabled } from '../../services/b4/client';
import { useAuth } from '../../context/AuthContext';

export function SignupPage() {
  const { isAuthenticated, loading, signup } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [demoNotice, setDemoNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (b4Enabled || !isAuthenticated || !demoNotice) return;
    const timer = window.setTimeout(() => navigate('/home', { replace: true }), 900);
    return () => window.clearTimeout(timer);
  }, [demoNotice, isAuthenticated, navigate]);

  if (isAuthenticated && !demoNotice) {
    return <Navigate to="/home" replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || loading) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await signup(name, email, password);
      setDemoNotice(res.message);
      if (b4Enabled && res.session) navigate('/home', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Validasi pendaftaran gagal.');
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
            <h1 className="text-2xl font-bold text-[#223042]">Buat Akun</h1>
            {!b4Enabled && <DemoBadge label="TRIAL 72 JAM · DEMO" />}
          </div>
          <p className="mt-1.5 text-sm text-[#617287]">
            {b4Enabled ? 'Daftarkan akun dengan alamat email yang dapat kamu akses.' : 'Setiap akun baru memperoleh akses penuh fitur riset DESCHART selama 72 jam (3 hari). Dalam mode demo, akun disimpan secara lokal di browser dan kata sandi tidak disimpan.'}
          </p>

          {!b4Enabled && <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-[#4A7296]/25 bg-[#DCE9F5]/65 px-3.5 py-2.5 text-xs text-[#223042]">
            <Clock className="h-4 w-4 shrink-0 text-[#4A7296]" aria-hidden="true" />
            <span>
              Akses Trial 3 Hari aktif otomatis sejak akun dibuat tanpa perlu kartu pembayaran.
            </span>
          </div>}

          {error && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#C85D68]/35 bg-[#C85D68]/10 px-3.5 py-2.5 text-sm text-[#6F262E]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {demoNotice && (
            <div
              role="status"
              className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#13856E]/35 bg-[#13856E]/10 px-3.5 py-2.5 text-sm text-[#0F5E4E]"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{demoNotice}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
            <div>
              <label
                htmlFor="signup-name"
                className="block text-xs font-semibold text-[#355674]"
              >
                Nama Lengkap
              </label>
              <input
                id="signup-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Contoh: Raka Pratama"
                className="glass-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 text-sm text-[#223042]"
                required
              />
            </div>

            <div>
              <label
                htmlFor="signup-email"
                className="block text-xs font-semibold text-[#355674]"
              >
                Email
              </label>
              <input
                id="signup-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@email.com"
                className="glass-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 text-sm text-[#223042]"
                required
              />
            </div>

            <div>
              <label
                htmlFor="signup-password"
                className="block text-xs font-semibold text-[#355674]"
              >
                Kata Sandi{!b4Enabled && ' (Tidak disimpan di browser)'}
              </label>
              <input
                id="signup-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                placeholder={b4Enabled ? 'Minimal 8 karakter' : 'Minimal 6 karakter'}
                className="glass-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 text-sm text-[#223042]"
                required
              />
            </div>

            <button
              type="submit"
              disabled={submitting || loading}
              className="w-full rounded-xl bg-[#4A7296] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#355674] disabled:opacity-60"
            >
              {submitting ? 'Memproses...' : b4Enabled ? 'Buat Akun' : 'Buat Akun & Aktifkan Trial 3 Hari'}
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-[#617287]">
            Sudah memiliki akun?{' '}
            <Link
              to="/login"
              className="font-semibold text-[#4A7296] hover:text-[#223042] hover:underline"
            >
              Masuk
            </Link>
          </p>
        </GlassPanel>
      </main>
    </div>
  );
}
