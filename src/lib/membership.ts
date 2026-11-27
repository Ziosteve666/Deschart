import type {
  AccountStatus,
  MembershipEntitlement,
  MembershipSource,
  MembershipState,
  VipPlanDurationMonths,
} from '../types/domain';

export const TRIAL_DURATION_HOURS = 72;
export const TRIAL_DURATION_MS = TRIAL_DURATION_HOURS * 60 * 60 * 1000;

/**
 * Calendar-aware month addition in UTC with end-of-month clamping.
 * Example: 2026-01-31 + 1 month -> 2026-02-28 (or Feb 29 on leap years).
 */
export function addCalendarMonths(baseDate: Date, months: number): Date {
  const year = baseDate.getUTCFullYear();
  const month = baseDate.getUTCMonth();
  const day = baseDate.getUTCDate();

  const totalMonths = month + months;
  const targetYear = year + Math.floor(totalMonths / 12);
  const targetMonth = ((totalMonths % 12) + 12) % 12;

  const daysInTargetMonth = new Date(
    Date.UTC(targetYear, targetMonth + 1, 0)
  ).getUTCDate();
  const clampedDay = Math.min(day, daysInTargetMonth);

  return new Date(
    Date.UTC(
      targetYear,
      targetMonth,
      clampedDay,
      baseDate.getUTCHours(),
      baseDate.getUTCMinutes(),
      baseDate.getUTCSeconds(),
      baseDate.getUTCMilliseconds()
    )
  );
}

export function deriveMembershipState(
  accountStatus: AccountStatus,
  entitlement: MembershipEntitlement | null,
  now: Date = new Date()
): MembershipState {
  if (accountStatus === 'DISABLED') {
    return 'DISABLED';
  }
  if (accountStatus === 'SUSPENDED') {
    return 'SUSPENDED';
  }
  if (!entitlement) {
    return 'MEMBERSHIP_UNAVAILABLE';
  }

  const nowMs = now.getTime();
  const vipExpMs = entitlement.vipExpiresAt
    ? Date.parse(entitlement.vipExpiresAt)
    : Number.NaN;
  if (!Number.isNaN(vipExpMs) && vipExpMs > nowMs) {
    return 'VIP_ACTIVE';
  }

  const trialExpMs = entitlement.trialExpiresAt
    ? Date.parse(entitlement.trialExpiresAt)
    : Number.NaN;
  if (!Number.isNaN(trialExpMs) && trialExpMs > nowMs) {
    return 'TRIAL_ACTIVE';
  }

  if (!Number.isNaN(vipExpMs)) {
    return 'VIP_EXPIRED';
  }
  return 'TRIAL_EXPIRED';
}

export function hasMemberFeatureAccess(state: MembershipState): boolean {
  return state === 'TRIAL_ACTIVE' || state === 'VIP_ACTIVE' || state === 'OWNER_ACTIVE';
}

/**
 * Shared VIP activation / extension calculation rule used consistently across:
 * - Paid VIP checkout verification
 * - Free VIP voucher redemption
 * - Admin manual grant / extend
 */
export function calculateExtendedVipPeriod(
  entitlement: MembershipEntitlement | null,
  durationMonths: VipPlanDurationMonths,
  now: Date = new Date()
): {
  vipStartAt: string;
  vipExpiresAt: string;
  previousExpiration: string | null;
  wasExtension: boolean;
} {
  const nowMs = now.getTime();
  const vipExpMs = entitlement?.vipExpiresAt
    ? Date.parse(entitlement.vipExpiresAt)
    : Number.NaN;

  if (entitlement && !Number.isNaN(vipExpMs) && vipExpMs > nowMs) {
    const nextExp = addCalendarMonths(new Date(vipExpMs), durationMonths);
    return {
      vipStartAt: entitlement.vipStartAt ?? now.toISOString(),
      vipExpiresAt: nextExp.toISOString(),
      previousExpiration: entitlement.vipExpiresAt,
      wasExtension: true,
    };
  }

  const trialExpMs = entitlement?.trialExpiresAt
    ? Date.parse(entitlement.trialExpiresAt)
    : Number.NaN;

  if (entitlement && !Number.isNaN(trialExpMs) && trialExpMs > nowMs) {
    const remainingTrialMs = trialExpMs - nowMs;
    const basePlusMonths = addCalendarMonths(now, durationMonths);
    const nextExp = new Date(basePlusMonths.getTime() + remainingTrialMs);
    return {
      vipStartAt: now.toISOString(),
      vipExpiresAt: nextExp.toISOString(),
      previousExpiration: entitlement.trialExpiresAt,
      wasExtension: false,
    };
  }

  const nextExp = addCalendarMonths(now, durationMonths);
  return {
    vipStartAt: now.toISOString(),
    vipExpiresAt: nextExp.toISOString(),
    previousExpiration:
      entitlement?.vipExpiresAt ?? entitlement?.trialExpiresAt ?? null,
    wasExtension: false,
  };
}

export function formatRemainingDurationId(
  targetIso: string | null,
  now: Date = new Date()
): string {
  if (!targetIso) return '—';
  const targetMs = Date.parse(targetIso);
  if (Number.isNaN(targetMs)) return '—';
  const diffMs = targetMs - now.getTime();
  if (diffMs <= 0) return 'Berakhir';

  const totalMinutes = Math.floor(diffMs / 60_000);
  const totalHours = Math.floor(totalMinutes / 60);
  const days = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;
  const remMinutes = totalMinutes % 60;

  if (days >= 1) {
    return remHours > 0 ? `${days} hari ${remHours} jam lagi` : `${days} hari lagi`;
  }
  if (totalHours >= 1) {
    return remMinutes > 0
      ? `${totalHours} jam ${remMinutes} menit lagi`
      : `${totalHours} jam lagi`;
  }
  return `${Math.max(1, totalMinutes)} menit lagi`;
}

export function formatCompactNavbarStatus(
  state: MembershipState,
  entitlement: MembershipEntitlement | null,
  now: Date = new Date()
): string {
  switch (state) {
    case 'OWNER_ACTIVE':
      return 'Pemilik';
    case 'VIP_ACTIVE':
      return 'VIP';
    case 'TRIAL_ACTIVE': {
      const expMs = entitlement?.trialExpiresAt
        ? Date.parse(entitlement.trialExpiresAt)
        : Number.NaN;
      if (Number.isNaN(expMs)) return 'Trial Aktif';
      const diffMs = Math.max(0, expMs - now.getTime());
      const hours = Math.ceil(diffMs / (60 * 60 * 1000));
      if (hours > 24) {
        const days = Math.ceil(diffMs / (24 * 60 * 60 * 1000));
        return `Trial · ${days} hari lagi`;
      }
      return `Trial · ${Math.max(1, hours)} jam lagi`;
    }
    case 'FREE':
      return 'Free';
    case 'TRIAL_EXPIRED':
      return 'Trial Berakhir';
    case 'VIP_EXPIRED':
      return 'VIP Berakhir';
    case 'SUSPENDED':
      return 'Ditangguhkan';
    case 'DISABLED':
      return 'Nonaktif';
    case 'MEMBERSHIP_UNAVAILABLE':
      return 'Status Tidak Tersedia';
  }
}

export function formatMembershipSourceId(source: MembershipSource): string {
  switch (source) {
    case 'PURCHASE':
      return 'Pembelian (Purchase)';
    case 'VOUCHER':
      return 'Voucher';
    case 'ADMIN_GRANT':
      return 'Pemberian Admin (Admin Grant)';
    case 'TRIAL':
      return 'Free Trial 72 Jam';
  }
}

export function formatPlanDurationLabel(months: VipPlanDurationMonths): string {
  if (months === 12) return '12 bulan kalender (1 tahun)';
  return `${months} bulan kalender`;
}

export function validateIntegerIdr(raw: string | number | null): {
  valid: boolean;
  value: number | null;
  error?: string;
} {
  if (raw === null || raw === '') {
    return { valid: false, value: null, error: 'Harga wajib diisi.' };
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    const isPlainDigits = /^\d+$/.test(trimmed);
    const isGroupedIdr = /^\d{1,3}(\.\d{3})+$/.test(trimmed);
    if (!isPlainDigits && !isGroupedIdr) {
      return {
        valid: false,
        value: null,
        error: 'Harga harus berupa bilangan bulat IDR tanpa desimal (contoh: 149000).',
      };
    }
    const cleaned = trimmed.replace(/\./g, '');
    const parsed = Number(cleaned);
    if (!Number.isSafeInteger(parsed) || parsed <= 0) {
      return {
        valid: false,
        value: null,
        error: 'Harga harus berupa bilangan bulat positif lebih dari Rp 0.',
      };
    }
    return { valid: true, value: parsed };
  }
  if (!Number.isInteger(raw) || raw <= 0 || !Number.isSafeInteger(raw)) {
    return {
      valid: false,
      value: null,
      error: 'Harga harus berupa bilangan bulat IDR positif.',
    };
  }
  return { valid: true, value: raw };
}
