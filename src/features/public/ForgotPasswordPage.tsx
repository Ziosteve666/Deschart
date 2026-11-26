import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { DemoBadge, GlassPanel } from '../../components/glass/GlassPrimitives';
import { PublicHeader } from '../../components/layout/PublicHeader';
import { b4Enabled } from '../../services/b4/client';
import { useAuth } from '../../context/AuthContext';

export function ForgotPasswordPage() {
  const { requestPasswordReset } = useAuth();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await requestPasswordReset(email);
      setFeedback(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Format email tidak valid.');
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
            <h1 className="text-2xl font-bold text-[#223042]">Reset Kata Sandi</h1>
            {!b4Enabled && <DemoBadge label="AUTH DEMO" />}
          </div>
          <p className="mt-1.5 text-sm text-[#617287]">
            {b4Enabled ? 'Masukkan email akun DESCHART untuk meminta tautan pemulihan.' : 'Masukkan email untuk melihat alur simulasi pemulihan akses pada prototype frontend ini.'}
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

          {feedback && (
            <div
              role="status"
              className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#4A7296]/35 bg-[#DCE9F5]/80 px-3.5 py-3 text-sm text-[#223042]"
            >
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0 text-[#4A7296]"
                aria-hidden="true"
              />
              <span>{feedback}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
            <div>
              <label
                htmlFor="reset-email"
                className="block text-xs font-semibold text-[#355674]"
              >
                Email Terdaftar
              </label>
              <input
                id="reset-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@email.com"
                className="glass-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 text-sm text-[#223042]"
                required
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-[#4A7296] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#355674] disabled:opacity-60"
            >
              {submitting ? 'Memproses...' : b4Enabled ? 'Kirim Tautan Reset' : 'Kirim Simulasi Reset'}
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-[#617287]">
            <Link
              to="/login"
              className="font-semibold text-[#4A7296] hover:text-[#223042] hover:underline"
            >
              Kembali ke halaman Masuk
            </Link>
          </p>
        </GlassPanel>
      </main>
    </div>
  );
}
