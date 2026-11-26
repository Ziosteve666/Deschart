import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { GlassPanel } from '../../components/glass/GlassPrimitives';
import { PublicHeader } from '../../components/layout/PublicHeader';
import { useAuth } from '../../context/AuthContext';
import { b4Enabled } from '../../services/b4/client';

export function ResetPasswordPage() {
  const { recovering, loading, updatePassword } = useAuth();
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const navigate = useNavigate();

  if (!b4Enabled) return <Navigate to="/forgot-password" replace />;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    if (password !== confirmation) {
      setError('Konfirmasi kata sandi belum cocok.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await updatePassword(password);
      navigate('/account', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kata sandi belum dapat diperbarui.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col">
      <PublicHeader />
      <main className="flex flex-1 items-center justify-center px-4 py-10">
        <GlassPanel strong className="w-full max-w-md p-6 sm:p-8">
          <h1 className="text-2xl font-bold text-[#223042]">Atur Kata Sandi Baru</h1>
          {loading ? (
            <p role="status" className="mt-4 text-sm text-[#617287]">Memeriksa tautan pemulihan...</p>
          ) : recovering ? (
            <form onSubmit={submit} className="mt-5 space-y-4">
              <label className="block text-xs font-semibold text-[#355674]">
                Kata Sandi Baru
                <input className="glass-input mt-1.5 w-full p-2.5 text-sm" type="password" autoComplete="new-password"
                  required minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} />
              </label>
              <label className="block text-xs font-semibold text-[#355674]">
                Ulangi Kata Sandi Baru
                <input className="glass-input mt-1.5 w-full p-2.5 text-sm" type="password" autoComplete="new-password"
                  required minLength={8} value={confirmation} onChange={(event) => setConfirmation(event.target.value)} />
              </label>
              {error && <p role="alert" className="text-sm text-[#6F262E]">{error}</p>}
              <button type="submit" disabled={submitting}
                className="w-full rounded-xl bg-[#4A7296] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60">
                {submitting ? 'Menyimpan...' : 'Simpan Kata Sandi'}
              </button>
            </form>
          ) : (
            <div className="mt-4 space-y-2 text-sm text-[#355674]">
              <p>Tautan pemulihan tidak dapat digunakan.</p>
              <Link className="font-semibold underline" to="/forgot-password">Minta tautan baru</Link>
            </div>
          )}
        </GlassPanel>
      </main>
    </div>
  );
}
