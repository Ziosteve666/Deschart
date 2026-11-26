import type { AccountProfile, AccountStatus, MembershipEntitlement, MembershipState } from '../../types/domain';
import { accountHeaders } from './client';

interface MembershipResponse {
  user_id: string;
  state: MembershipState;
  account_status: AccountStatus;
  is_admin: boolean;
  trial_started_at: string | null;
  trial_ends_at: string | null;
  vip_started_at: string | null;
  vip_ends_at: string | null;
}

export async function getMembership(profile: AccountProfile): Promise<{
  profile: AccountProfile;
  entitlement: MembershipEntitlement | null;
  state: MembershipState;
}> {
  const response = await fetch('/api/b4/membership', { headers: await accountHeaders(), cache: 'no-store' });
  if (!response.ok) throw new Error('Status keanggotaan belum dapat diverifikasi.');
  const row: MembershipResponse = await response.json();
  if (row.user_id !== profile.id) throw new Error('Akun aktif telah berubah. Muat ulang halaman.');
  const entitlement = row.trial_started_at || row.vip_started_at ? {
    userId: row.user_id,
    trialStartAt: row.trial_started_at,
    trialExpiresAt: row.trial_ends_at,
    vipStartAt: row.vip_started_at,
    vipExpiresAt: row.vip_ends_at,
    source: row.vip_started_at ? 'ADMIN_GRANT' as const : 'TRIAL' as const,
    sourceReference: null,
    entitlementVersion: 1,
    updatedAt: row.vip_started_at ?? row.trial_started_at ?? '',
  } : null;
  return {
    profile: { ...profile, accountStatus: row.account_status, adminRole: row.is_admin ? 'DEVELOPER_ADMIN' : null },
    entitlement,
    state: row.state,
  };
}

export async function claimTrial() {
  const response = await fetch('/api/b4/trial', {
    method: 'POST', headers: await accountHeaders(), cache: 'no-store',
  });
  if (!response.ok) throw new Error('Trial belum dapat diaktifkan. Pastikan email sudah dikonfirmasi.');
}
