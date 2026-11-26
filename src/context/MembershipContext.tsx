import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { deriveMembershipState, hasMemberFeatureAccess } from '../lib/membership';
import { services } from '../services';
import { b4Enabled } from '../services/b4/client';
import { getMembership } from '../services/b4/membership';
import type { AccountProfile, MembershipEntitlement, MembershipState, VipPlan } from '../types/domain';
import { useAuth } from './AuthContext';

interface MembershipContextValue {
  profile: AccountProfile | null;
  entitlement: MembershipEntitlement | null;
  membershipState: MembershipState;
  hasMemberAccess: boolean;
  isVipActive: boolean;
  isDeveloperAdmin: boolean;
  vipPlans: VipPlan[];
  loading: boolean;
  serviceError: string | null;
  refreshMembership: () => Promise<void>;
  refreshPlans: () => Promise<void>;
}

interface Snapshot {
  profile: AccountProfile;
  entitlement: MembershipEntitlement | null;
  state: MembershipState;
}

const MembershipContext = createContext<MembershipContextValue | null>(null);

export function MembershipProvider({ children }: { children: React.ReactNode }) {
  const { session, isAuthenticated, refreshSession } = useAuth();
  const currentUser = isAuthenticated ? session?.user : undefined;
  const currentUserId = currentUser?.id;
  const userRef = useRef(currentUser);
  userRef.current = currentUser;
  const request = useRef(0);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [vipPlans, setVipPlans] = useState<VipPlan[]>([]);
  const [loading, setLoading] = useState(false);
  const [serviceError, setServiceError] = useState<{ userId: string; message: string } | null>(null);
  const [clockTick, setClockTick] = useState(() => Date.now());

  const refreshPlans = useCallback(async () => {
    try {
      const plans = await services.pricing.listPublicPlans();
      setVipPlans(b4Enabled ? plans.map((plan) => ({ ...plan, priceIdr: null })) : plans);
    } catch {
      setVipPlans([]);
    }
  }, []);

  const refreshMembership = useCallback(async () => {
    const user = userRef.current;
    const version = ++request.current;
    if (!user) {
      setSnapshot(null);
      setServiceError(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setServiceError(null);
    try {
      const next = b4Enabled ? await getMembership(user) : await services.membership.getEntitlementSnapshot(user.id);
      if (request.current !== version || userRef.current?.id !== user.id) return;
      setSnapshot(next);
      if (!b4Enabled) refreshSession();
    } catch (err) {
      if (request.current !== version || userRef.current?.id !== user.id) return;
      setSnapshot(null);
      setServiceError({
        userId: user.id,
        message: err instanceof Error ? err.message : 'Layanan data keanggotaan sementara tidak tersedia.',
      });
    } finally {
      if (request.current === version && userRef.current?.id === user.id) setLoading(false);
    }
  }, [refreshSession]);

  useEffect(() => {
    void refreshMembership();
  }, [refreshMembership, currentUserId]);

  useEffect(() => {
    void refreshPlans();
  }, [refreshPlans]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setClockTick(Date.now());
      if (b4Enabled) void refreshMembership();
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [refreshMembership]);

  const visible = currentUserId && snapshot?.profile.id === currentUserId ? snapshot : null;
  const profile = visible?.profile ?? null;
  const entitlement = visible?.entitlement ?? null;
  const membershipState = visible
    ? b4Enabled ? visible.state : deriveMembershipState(visible.profile.accountStatus, entitlement, new Date(clockTick))
    : 'MEMBERSHIP_UNAVAILABLE';
  const error = currentUserId && serviceError?.userId === currentUserId ? serviceError.message : null;

  return (
    <MembershipContext.Provider value={{
      profile,
      entitlement,
      membershipState,
      hasMemberAccess: hasMemberFeatureAccess(membershipState),
      isVipActive: membershipState === 'VIP_ACTIVE',
      isDeveloperAdmin: Boolean(profile?.accountStatus === 'ACTIVE' && profile.adminRole === 'DEVELOPER_ADMIN' &&
        (profile.authProvider !== 'DEMO_PRESET' || import.meta.env.DEV)),
      vipPlans,
      loading: loading || Boolean(currentUserId && !visible && !error),
      serviceError: error,
      refreshMembership,
      refreshPlans,
    }}>
      {children}
    </MembershipContext.Provider>
  );
}

export function useMembership(): MembershipContextValue {
  const ctx = useContext(MembershipContext);
  if (!ctx) throw new Error('useMembership must be used inside MembershipProvider');
  return ctx;
}
