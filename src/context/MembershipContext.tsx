import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  deriveMembershipState,
  hasMemberFeatureAccess,
} from '../lib/membership';
import { services } from '../services';
import type {
  DemoUser,
  MembershipEntitlement,
  MembershipState,
  VipPlan,
} from '../types/domain';
import { useAuth } from './AuthContext';

interface MembershipContextValue {
  profile: DemoUser | null;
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

const MembershipContext = createContext<MembershipContextValue | null>(null);

export function MembershipProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { session, refreshSession } = useAuth();
  const [profile, setProfile] = useState<DemoUser | null>(null);
  const [entitlement, setEntitlement] = useState<MembershipEntitlement | null>(
    null
  );
  const [vipPlans, setVipPlans] = useState<VipPlan[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [serviceError, setServiceError] = useState<string | null>(null);
  const [clockTick, setClockTick] = useState<number>(() => Date.now());

  const refreshPlans = useCallback(async () => {
    try {
      const plans = await services.pricing.listPublicPlans();
      setVipPlans(plans);
    } catch {
      setVipPlans([]);
    }
  }, []);

  const refreshMembership = useCallback(async () => {
    if (!session?.user.id) {
      setProfile(null);
      setEntitlement(null);
      setServiceError(null);
      return;
    }

    setLoading(true);
    setServiceError(null);
    try {
      const snapshot = await services.membership.getEntitlementSnapshot(
        session.user.id
      );
      setProfile(snapshot.profile);
      setEntitlement(snapshot.entitlement);
      refreshSession();
    } catch (err) {
      setProfile(null);
      setEntitlement(null);
      setServiceError(
        err instanceof Error
          ? err.message
          : 'Layanan data keanggotaan sementara tidak tersedia.'
      );
    } finally {
      setLoading(false);
    }
  }, [session?.user.id, refreshSession]);

  useEffect(() => {
    void refreshMembership();
    void refreshPlans();
  }, [refreshMembership, refreshPlans]);

  // Periodically re-evaluate time-based expiration during active sessions
  useEffect(() => {
    const timer = window.setInterval(() => {
      setClockTick(Date.now());
    }, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const membershipState: MembershipState = useMemo(() => {
    if (!session?.user.id) return 'MEMBERSHIP_UNAVAILABLE';
    if (serviceError || !profile) return 'MEMBERSHIP_UNAVAILABLE';
    return deriveMembershipState(
      profile.accountStatus,
      entitlement,
      new Date(clockTick)
    );
  }, [session?.user.id, serviceError, profile, entitlement, clockTick]);

  const hasMemberAccess = useMemo(
    () =>
      Boolean(session?.user.id) &&
      !serviceError &&
      hasMemberFeatureAccess(membershipState),
    [session?.user.id, serviceError, membershipState]
  );

  const isVipActive = membershipState === 'VIP_ACTIVE';

  const isDeveloperAdmin = Boolean(
    profile &&
      profile.accountStatus === 'ACTIVE' &&
      profile.adminRole === 'DEVELOPER_ADMIN' &&
      (profile.authProvider !== 'DEMO_PRESET' || import.meta.env.DEV)
  );

  return (
    <MembershipContext.Provider
      value={{
        profile,
        entitlement,
        membershipState,
        hasMemberAccess,
        isVipActive,
        isDeveloperAdmin,
        vipPlans,
        loading,
        serviceError,
        refreshMembership,
        refreshPlans,
      }}
    >
      {children}
    </MembershipContext.Provider>
  );
}

export function useMembership(): MembershipContextValue {
  const ctx = useContext(MembershipContext);
  if (!ctx) {
    throw new Error('useMembership must be used inside MembershipProvider');
  }
  return ctx;
}
