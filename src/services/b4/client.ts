import { createClient, type Session } from '@supabase/supabase-js';
import type { AuthSession } from '../../types/domain';

export const b4Enabled = import.meta.env.VITE_DESCHART_B4 === '1';

function configuredClient() {
  const url = import.meta.env.VITE_DESCHART_SUPABASE_URL?.replace(/\/$/, '') ?? '';
  const key = import.meta.env.VITE_DESCHART_SUPABASE_PUBLISHABLE_KEY ?? '';
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url) || !key.startsWith('sb_publishable_')) {
    return null;
  }
  return createClient(url, key, {
    auth: { storageKey: 'deschart-b4-auth', flowType: 'pkce', detectSessionInUrl: true },
  });
}

export const supabase = b4Enabled ? configuredClient() : null;

export function requireSupabase() {
  if (!supabase) throw new Error('Layanan akun belum dikonfigurasi.');
  return supabase;
}

export function accountSession(session: Session): AuthSession {
  const user = session.user;
  const name = typeof user.user_metadata.name === 'string' ? user.user_metadata.name : '';
  return {
    isDemo: false,
    issuedAt: new Date().toISOString(),
    user: {
      id: user.id,
      email: user.email ?? '',
      name: name.trim().slice(0, 100) || user.email || 'Pengguna DESCHART',
      mode: 'SUPABASE',
      authProvider: 'EMAIL_PASSWORD',
      accountStatus: 'ACTIVE',
      adminRole: null,
      createdAt: user.created_at,
    },
  };
}

export async function accountHeaders(): Promise<Record<string, string>> {
  const { data, error } = await requireSupabase().auth.getSession();
  if (error || !data.session) throw new Error('Sesi berakhir. Silakan masuk kembali.');
  return { Authorization: `Bearer ${data.session.access_token}` };
}
