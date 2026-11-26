import {
  calculateExtendedVipPeriod,
  deriveMembershipState,
  TRIAL_DURATION_MS,
  validateIntegerIdr,
} from '../../lib/membership';
import type {
  AccountStatus,
  AdminAuditActionType,
  AdminAuditLogEntry,
  DemoAuthSession,
  CheckoutOrderStatus,
  DemoUser,
  DiscountType,
  HqOverviewMetrics,
  ManagedUserRecord,
  MembershipEntitlement,
  MembershipEvent,
  MembershipOrder,
  MembershipState,
  PaymentMethodType,
  VipPlan,
  VipPlanDurationMonths,
  Voucher,
  VoucherRedemption,
  VoucherValidationResult,
} from '../../types/domain';
import type { DemoPresetAccountKey } from '../contracts';
import { safeReadStorage, safeRemoveStorage, safeWriteStorage } from './storage';

const AUTH_STORAGE_KEY = 'deschart_v3_auth_session';
const MEMBERSHIP_STORE_KEY = 'deschart_v3_membership_store';

function isDevDemoAdminEnabled(): boolean {
  if (typeof import.meta !== 'undefined' && import.meta.env) {
    return Boolean(import.meta.env.DEV);
  }
  return typeof process !== 'undefined' && process.env?.NODE_ENV !== 'production';
}

interface MembershipDemoDatabase {
  schemaVersion: number;
  users: DemoUser[];
  entitlements: Record<string, MembershipEntitlement>;
  plans: VipPlan[];
  orders: MembershipOrder[];
  vouchers: Voucher[];
  redemptions: VoucherRedemption[];
  events: MembershipEvent[];
  auditLogs: AdminAuditLogEntry[];
}

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}-${hex}`;
}

export function generateSecureVoucherCode(prefix = 'DSC'): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const length = 8;
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let code = '';
  for (let i = 0; i < length; i += 1) {
    code += alphabet[bytes[i] % alphabet.length];
    if (i === 3) code += '-';
  }
  return `${prefix}-${code}`;
}

function createInitialDatabase(now: Date = new Date()): MembershipDemoDatabase {
  const nowMs = now.getTime();
  const iso = (offsetMs: number) => new Date(nowMs + offsetMs).toISOString();
  const HOUR = 60 * 60 * 1000;
  const DAY = 24 * HOUR;

  const users: DemoUser[] = [
    {
      id: 'usr-trial-01',
      name: 'Raka Pratama',
      email: 'raka.trial@deschart.id',
      mode: 'DEMO_LOCAL',
      authProvider: 'EMAIL_PASSWORD',
      accountStatus: 'ACTIVE',
      adminRole: null,
      createdAt: iso(-18 * HOUR),
    },
    {
      id: 'usr-vip-01',
      name: 'Nadia Kusuma',
      email: 'nadia.vip@deschart.id',
      mode: 'DEMO_LOCAL',
      authProvider: 'EMAIL_PASSWORD',
      accountStatus: 'ACTIVE',
      adminRole: null,
      createdAt: iso(-36 * DAY),
    },
    {
      id: 'usr-expired-01',
      name: 'Dimas Prakoso',
      email: 'dimas.expired@deschart.id',
      mode: 'DEMO_LOCAL',
      authProvider: 'EMAIL_PASSWORD',
      accountStatus: 'ACTIVE',
      adminRole: null,
      createdAt: iso(-5 * DAY),
    },
    {
      id: 'usr-vipexp-01',
      name: 'Sari Wijaya',
      email: 'sari.vipexp@deschart.id',
      mode: 'DEMO_LOCAL',
      authProvider: 'EMAIL_PASSWORD',
      accountStatus: 'ACTIVE',
      adminRole: null,
      createdAt: iso(-40 * DAY),
    },
    {
      id: 'usr-susp-01',
      name: 'Budi Santoso',
      email: 'budi.suspended@deschart.id',
      mode: 'DEMO_LOCAL',
      authProvider: 'EMAIL_PASSWORD',
      accountStatus: 'SUSPENDED',
      adminRole: null,
      createdAt: iso(-20 * DAY),
    },
    {
      id: 'usr-dev-01',
      name: 'Developer Preview',
      email: 'headquarter.preview@deschart.id',
      mode: 'DEMO_LOCAL',
      authProvider: 'DEMO_PRESET',
      accountStatus: 'ACTIVE',
      adminRole: 'DEVELOPER_ADMIN',
      createdAt: iso(-30 * DAY),
    },
  ];

  const entitlements: Record<string, MembershipEntitlement> = {
    'usr-trial-01': {
      userId: 'usr-trial-01',
      trialStartAt: iso(-18 * HOUR),
      trialExpiresAt: iso(54 * HOUR),
      vipStartAt: null,
      vipExpiresAt: null,
      source: 'TRIAL',
      sourceReference: 'TRIAL_SIGNUP',
      entitlementVersion: 1,
      updatedAt: iso(-18 * HOUR),
    },
    'usr-vip-01': {
      userId: 'usr-vip-01',
      trialStartAt: iso(-36 * DAY),
      trialExpiresAt: iso(-33 * DAY),
      vipStartAt: iso(-30 * DAY),
      vipExpiresAt: iso(60 * DAY),
      source: 'PURCHASE',
      sourceReference: 'ORD-DEMO-1001',
      entitlementVersion: 2,
      updatedAt: iso(-30 * DAY),
    },
    'usr-expired-01': {
      userId: 'usr-expired-01',
      trialStartAt: iso(-5 * DAY),
      trialExpiresAt: iso(-2 * DAY),
      vipStartAt: null,
      vipExpiresAt: null,
      source: 'TRIAL',
      sourceReference: 'TRIAL_SIGNUP',
      entitlementVersion: 1,
      updatedAt: iso(-5 * DAY),
    },
    'usr-vipexp-01': {
      userId: 'usr-vipexp-01',
      trialStartAt: iso(-40 * DAY),
      trialExpiresAt: iso(-37 * DAY),
      vipStartAt: iso(-35 * DAY),
      vipExpiresAt: iso(-5 * DAY),
      source: 'PURCHASE',
      sourceReference: 'ORD-DEMO-0998',
      entitlementVersion: 2,
      updatedAt: iso(-35 * DAY),
    },
    'usr-susp-01': {
      userId: 'usr-susp-01',
      trialStartAt: iso(-20 * DAY),
      trialExpiresAt: iso(-17 * DAY),
      vipStartAt: iso(-15 * DAY),
      vipExpiresAt: iso(15 * DAY),
      source: 'ADMIN_GRANT',
      sourceReference: 'ADM-SEED',
      entitlementVersion: 3,
      updatedAt: iso(-2 * DAY),
    },
    'usr-dev-01': {
      userId: 'usr-dev-01',
      trialStartAt: iso(-12 * HOUR),
      trialExpiresAt: iso(60 * HOUR),
      vipStartAt: null,
      vipExpiresAt: null,
      source: 'TRIAL',
      sourceReference: 'DEVELOPER_PREVIEW_TRIAL',
      entitlementVersion: 1,
      updatedAt: iso(-12 * HOUR),
    },
  };

  const plans: VipPlan[] = [
    {
      id: 'vip-1m',
      name: 'VIP 1 Bulan',
      durationMonths: 1,
      priceIdr: 149000,
      active: true,
      revision: 1,
      updatedAt: iso(-14 * DAY),
    },
    {
      id: 'vip-3m',
      name: 'VIP 3 Bulan',
      durationMonths: 3,
      priceIdr: 399000,
      active: true,
      revision: 1,
      updatedAt: iso(-14 * DAY),
    },
    {
      id: 'vip-6m',
      name: 'VIP 6 Bulan',
      durationMonths: 6,
      priceIdr: 749000,
      active: true,
      revision: 1,
      updatedAt: iso(-14 * DAY),
    },
    {
      id: 'vip-12m',
      name: 'VIP 1 Tahun',
      durationMonths: 12,
      priceIdr: 1349000,
      active: true,
      revision: 1,
      updatedAt: iso(-14 * DAY),
    },
  ];

  const orders: MembershipOrder[] = [
    {
      id: 'ORD-DEMO-1001',
      userId: 'usr-vip-01',
      userEmail: 'nadia.vip@deschart.id',
      userName: 'Nadia Kusuma',
      planId: 'vip-3m',
      planNameSnapshot: 'VIP 3 Bulan',
      durationMonthsSnapshot: 3,
      pricingRevisionSnapshot: 1,
      priceSnapshotIdr: 399000,
      appliedVoucherCode: 'HEMAT50K',
      appliedVoucherId: 'vch-disc-01',
      discountSnapshotIdr: 50000,
      payableAmountIdr: 349000,
      status: 'PAID',
      paymentMethod: 'QRIS_DEMO',
      paymentProvider: 'SIMULATED_QRIS_ADAPTER',
      providerReference: 'DEMO-PAY-1001',
      entitlementActivated: true,
      entitlementEventId: 'evt-seed-02',
      createdAt: iso(-30 * DAY),
      expiresAt: iso(-29 * DAY),
      paidAt: iso(-30 * DAY),
      updatedAt: iso(-30 * DAY),
    },
    {
      id: 'ORD-DEMO-0998',
      userId: 'usr-vipexp-01',
      userEmail: 'sari.vipexp@deschart.id',
      userName: 'Sari Wijaya',
      planId: 'vip-1m',
      planNameSnapshot: 'VIP 1 Bulan',
      durationMonthsSnapshot: 1,
      pricingRevisionSnapshot: 1,
      priceSnapshotIdr: 149000,
      appliedVoucherCode: null,
      appliedVoucherId: null,
      discountSnapshotIdr: 0,
      payableAmountIdr: 149000,
      status: 'PAID',
      paymentMethod: 'VIRTUAL_ACCOUNT_DEMO',
      paymentProvider: 'SIMULATED_VA_ADAPTER',
      providerReference: 'DEMO-PAY-0998',
      entitlementActivated: true,
      entitlementEventId: 'evt-seed-03',
      createdAt: iso(-35 * DAY),
      expiresAt: iso(-34 * DAY),
      paidAt: iso(-35 * DAY),
      updatedAt: iso(-35 * DAY),
    },
  ];

  const vouchers: Voucher[] = [
    {
      id: 'vch-disc-01',
      code: 'HEMAT50K',
      description: 'Potongan langsung Rp 50.000 untuk paket 3, 6, atau 12 bulan (Demo)',
      voucherType: 'DISCOUNT',
      discountType: 'FIXED_IDR',
      discountValue: 50000,
      durationMonths: null,
      eligiblePlanIds: ['vip-3m', 'vip-6m', 'vip-12m'],
      eligibleUserEmail: null,
      startsAt: iso(-40 * DAY),
      expiresAt: iso(90 * DAY),
      usageLimit: 100,
      perUserLimit: 1,
      usageCount: 1,
      active: true,
      createdBy: 'usr-dev-01',
      createdAt: iso(-40 * DAY),
      updatedAt: iso(-40 * DAY),
    },
    {
      id: 'vch-disc-02',
      code: 'DISKON20',
      description: 'Diskon 20% berlaku untuk semua durasi VIP (Demo)',
      voucherType: 'DISCOUNT',
      discountType: 'PERCENTAGE',
      discountValue: 20,
      durationMonths: null,
      eligiblePlanIds: ['vip-1m', 'vip-3m', 'vip-6m', 'vip-12m'],
      eligibleUserEmail: null,
      startsAt: iso(-10 * DAY),
      expiresAt: iso(60 * DAY),
      usageLimit: 50,
      perUserLimit: 1,
      usageCount: 0,
      active: true,
      createdBy: 'usr-dev-01',
      createdAt: iso(-10 * DAY),
      updatedAt: iso(-10 * DAY),
    },
    {
      id: 'vch-disc-exp',
      code: 'EXPIRED10',
      description: 'Contoh voucher diskon yang sudah kedaluwarsa (Demo)',
      voucherType: 'DISCOUNT',
      discountType: 'PERCENTAGE',
      discountValue: 10,
      durationMonths: null,
      eligiblePlanIds: ['vip-1m', 'vip-3m', 'vip-6m', 'vip-12m'],
      eligibleUserEmail: null,
      startsAt: iso(-30 * DAY),
      expiresAt: iso(-5 * DAY),
      usageLimit: 25,
      perUserLimit: 1,
      usageCount: 0,
      active: true,
      createdBy: 'usr-dev-01',
      createdAt: iso(-30 * DAY),
      updatedAt: iso(-30 * DAY),
    },
    {
      id: 'vch-free-01',
      code: 'FREEVIP1B',
      description: 'Voucher gratis VIP 1 Bulan kalender (Demo)',
      voucherType: 'FREE_VIP',
      discountType: null,
      discountValue: null,
      durationMonths: 1,
      eligiblePlanIds: [],
      eligibleUserEmail: null,
      startsAt: iso(-15 * DAY),
      expiresAt: iso(60 * DAY),
      usageLimit: 25,
      perUserLimit: 1,
      usageCount: 0,
      active: true,
      createdBy: 'usr-dev-01',
      createdAt: iso(-15 * DAY),
      updatedAt: iso(-15 * DAY),
    },
    {
      id: 'vch-free-02',
      code: 'VIP3BLN',
      description: 'Voucher gratis VIP 3 Bulan kalender (Demo)',
      voucherType: 'FREE_VIP',
      discountType: null,
      discountValue: null,
      durationMonths: 3,
      eligiblePlanIds: [],
      eligibleUserEmail: null,
      startsAt: iso(-15 * DAY),
      expiresAt: iso(60 * DAY),
      usageLimit: 10,
      perUserLimit: 1,
      usageCount: 0,
      active: true,
      createdBy: 'usr-dev-01',
      createdAt: iso(-15 * DAY),
      updatedAt: iso(-15 * DAY),
    },
    {
      id: 'vch-free-restricted',
      code: 'VIPKHUSUS',
      description: 'Voucher VIP 1 Bulan khusus akun dimas.expired@deschart.id (Demo)',
      voucherType: 'FREE_VIP',
      discountType: null,
      discountValue: null,
      durationMonths: 1,
      eligiblePlanIds: [],
      eligibleUserEmail: 'dimas.expired@deschart.id',
      startsAt: iso(-5 * DAY),
      expiresAt: iso(30 * DAY),
      usageLimit: 1,
      perUserLimit: 1,
      usageCount: 0,
      active: true,
      createdBy: 'usr-dev-01',
      createdAt: iso(-5 * DAY),
      updatedAt: iso(-5 * DAY),
    },
  ];

  const redemptions: VoucherRedemption[] = [
    {
      id: 'red-seed-01',
      voucherId: 'vch-disc-01',
      voucherCode: 'HEMAT50K',
      voucherType: 'DISCOUNT',
      userId: 'usr-vip-01',
      userEmail: 'nadia.vip@deschart.id',
      orderId: 'ORD-DEMO-1001',
      membershipEventId: 'evt-seed-02',
      discountAmountIdr: 50000,
      durationMonthsGranted: null,
      redeemedAt: iso(-30 * DAY),
    },
  ];

  const events: MembershipEvent[] = [
    {
      id: 'evt-seed-01',
      userId: 'usr-trial-01',
      eventType: 'TRIAL_STARTED',
      source: 'TRIAL',
      sourceReference: 'TRIAL_SIGNUP',
      previousExpiration: null,
      newExpiration: iso(54 * HOUR),
      actorId: 'usr-trial-01',
      reason: 'Aktivasi Free Trial 72 jam saat pendaftaran akun demo',
      createdAt: iso(-18 * HOUR),
    },
    {
      id: 'evt-seed-02',
      userId: 'usr-vip-01',
      eventType: 'VIP_ACTIVATED',
      source: 'PURCHASE',
      sourceReference: 'ORD-DEMO-1001',
      previousExpiration: iso(-33 * DAY),
      newExpiration: iso(60 * DAY),
      actorId: 'SIMULATED_PAYMENT_VERIFIER',
      reason: 'Verifikasi pembayaran demo paket VIP 3 Bulan',
      createdAt: iso(-30 * DAY),
    },
    {
      id: 'evt-seed-03',
      userId: 'usr-vipexp-01',
      eventType: 'VIP_ACTIVATED',
      source: 'PURCHASE',
      sourceReference: 'ORD-DEMO-0998',
      previousExpiration: iso(-37 * DAY),
      newExpiration: iso(-5 * DAY),
      actorId: 'SIMULATED_PAYMENT_VERIFIER',
      reason: 'Verifikasi pembayaran demo paket VIP 1 Bulan',
      createdAt: iso(-35 * DAY),
    },
    {
      id: 'evt-seed-04',
      userId: 'usr-susp-01',
      eventType: 'ACCOUNT_SUSPENDED',
      source: 'ADMIN_GRANT',
      sourceReference: 'ADM-SEED-SUSP',
      previousExpiration: iso(15 * DAY),
      newExpiration: iso(15 * DAY),
      actorId: 'usr-dev-01',
      reason: 'Contoh akun ditangguhkan untuk pengujian aturan status operasional',
      createdAt: iso(-2 * DAY),
    },
  ];

  const auditLogs: AdminAuditLogEntry[] = [
    {
      id: 'aud-seed-01',
      actionType: 'PRICING_UPDATED',
      adminUserId: 'usr-dev-01',
      adminEmail: 'headquarter.preview@deschart.id',
      targetType: 'VIP_PLAN',
      targetId: 'vip-1m..vip-12m',
      targetLabel: 'Konfigurasi Harga Awal 4 Paket VIP',
      beforeSummary: null,
      afterSummary: '1B Rp 149.000 · 3B Rp 399.000 · 6B Rp 749.000 · 12B Rp 1.349.000',
      reason: 'Inisialisasi katalog harga demo',
      result: 'SUCCESS',
      createdAt: iso(-14 * DAY),
      isSimulatedDemo: true,
    },
    {
      id: 'aud-seed-02',
      actionType: 'ACCOUNT_SUSPENDED',
      adminUserId: 'usr-dev-01',
      adminEmail: 'headquarter.preview@deschart.id',
      targetType: 'USER',
      targetId: 'usr-susp-01',
      targetLabel: 'budi.suspended@deschart.id',
      beforeSummary: 'ACTIVE',
      afterSummary: 'SUSPENDED',
      reason: 'Simulasi penangguhan akun operasional di Headquarter Demo',
      result: 'SUCCESS',
      createdAt: iso(-2 * DAY),
      isSimulatedDemo: true,
    },
  ];

  return {
    schemaVersion: 1,
    users,
    entitlements,
    plans,
    orders,
    vouchers,
    redemptions,
    events,
    auditLogs,
  };
}

let inMemoryFallbackDb: MembershipDemoDatabase | null = null;

function readDb(): MembershipDemoDatabase {
  const res = safeReadStorage<MembershipDemoDatabase | null>(
    MEMBERSHIP_STORE_KEY,
    null
  );
  if (res.value && Array.isArray(res.value.users) && Array.isArray(res.value.plans)) {
    return res.value;
  }
  if (inMemoryFallbackDb) {
    return inMemoryFallbackDb;
  }
  const initial = createInitialDatabase();
  inMemoryFallbackDb = initial;
  safeWriteStorage(MEMBERSHIP_STORE_KEY, initial);
  return initial;
}

function writeDb(db: MembershipDemoDatabase): void {
  inMemoryFallbackDb = db;
  safeWriteStorage(MEMBERSHIP_STORE_KEY, db);
}

function updateStoredSessionIfMatching(user: DemoUser): void {
  const current = safeReadStorage<DemoAuthSession | null>(AUTH_STORAGE_KEY, null).value;
  if (current && current.user.id === user.id) {
    safeWriteStorage<DemoAuthSession>(AUTH_STORAGE_KEY, {
      ...current,
      user,
    });
  }
}

function requireDeveloperAdmin(
  db: MembershipDemoDatabase,
  actorUserId: string
): DemoUser {
  const actor = db.users.find((u) => u.id === actorUserId);
  if (
    !actor ||
    actor.accountStatus !== 'ACTIVE' ||
    actor.adminRole !== 'DEVELOPER_ADMIN' ||
    (actor.authProvider === 'DEMO_PRESET' && !isDevDemoAdminEnabled())
  ) {
    throw new Error(
      'Akses ditolak: Hanya akun dengan peran DEVELOPER_ADMIN aktif yang diizinkan melakukan tindakan Headquarter.'
    );
  }
  return actor;
}

function appendAuditLog(
  db: MembershipDemoDatabase,
  entry: Omit<AdminAuditLogEntry, 'id' | 'createdAt' | 'isSimulatedDemo'>
): void {
  const full: AdminAuditLogEntry = {
    ...entry,
    id: makeId('aud'),
    createdAt: new Date().toISOString(),
    isSimulatedDemo: true,
  };
  db.auditLogs = [full, ...db.auditLogs];
}

function buildManagedUserRecord(
  db: MembershipDemoDatabase,
  user: DemoUser
): ManagedUserRecord {
  const entitlement = db.entitlements[user.id] ?? {
    userId: user.id,
    trialStartAt: null,
    trialExpiresAt: null,
    vipStartAt: null,
    vipExpiresAt: null,
    source: 'TRIAL',
    sourceReference: null,
    entitlementVersion: 0,
    updatedAt: user.createdAt,
  };
  const derivedState = deriveMembershipState(user.accountStatus, entitlement);
  const orders = db.orders
    .filter((o) => o.userId === user.id)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const events = db.events
    .filter((e) => e.userId === user.id)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  return {
    profile: user,
    entitlement,
    derivedState,
    orders,
    events,
  };
}

function computeDiscountIdr(
  planPriceIdr: number,
  discountType: DiscountType,
  discountValue: number
): number {
  if (discountType === 'FIXED_IDR') {
    const fixed = Math.max(0, Math.trunc(discountValue));
    return Math.min(planPriceIdr, fixed);
  }
  const pct = Math.min(100, Math.max(0, Math.trunc(discountValue)));
  const rawDiscount = Math.floor((planPriceIdr * pct) / 100);
  return Math.min(planPriceIdr, Math.max(0, rawDiscount));
}

function validateVoucherInternal(
  db: MembershipDemoDatabase,
  input: {
    userId: string;
    code: string;
    planId?: string | null;
    now?: Date;
  }
): VoucherValidationResult {
  const normalizedCode = input.code.trim().toUpperCase();
  if (!normalizedCode) {
    return {
      valid: false,
      reasonCode: 'NOT_FOUND',
      message: 'Masukkan kode voucher terlebih dahulu.',
    };
  }

  const user = db.users.find((u) => u.id === input.userId);
  if (!user) {
    return {
      valid: false,
      reasonCode: 'INELIGIBLE_ACCOUNT',
      message: 'Voucher tidak berlaku untuk akun ini.',
    };
  }

  const voucher = db.vouchers.find(
    (v) => v.code.trim().toUpperCase() === normalizedCode
  );
  if (!voucher) {
    return {
      valid: false,
      reasonCode: 'NOT_FOUND',
      message: 'Kode voucher tidak ditemukan.',
    };
  }

  if (!voucher.active) {
    return {
      valid: false,
      reasonCode: 'DISABLED',
      message: 'Voucher sedang dinonaktifkan dan tidak dapat digunakan.',
    };
  }

  const now = input.now ?? new Date();
  const nowMs = now.getTime();
  const startsMs = Date.parse(voucher.startsAt);
  const expiresMs = Date.parse(voucher.expiresAt);

  if (!Number.isNaN(startsMs) && nowMs < startsMs) {
    return {
      valid: false,
      reasonCode: 'NOT_STARTED',
      message: 'Periode penggunaan voucher belum dimulai.',
    };
  }
  if (!Number.isNaN(expiresMs) && nowMs > expiresMs) {
    return {
      valid: false,
      reasonCode: 'EXPIRED',
      message: 'Voucher sudah kedaluwarsa.',
    };
  }

  if (
    voucher.eligibleUserEmail &&
    voucher.eligibleUserEmail.trim().toLowerCase() !== user.email.toLowerCase()
  ) {
    return {
      valid: false,
      reasonCode: 'INELIGIBLE_ACCOUNT',
      message: 'Voucher tidak berlaku untuk akun ini.',
    };
  }

  if (voucher.usageLimit !== null && voucher.usageCount >= voucher.usageLimit) {
    return {
      valid: false,
      reasonCode: 'USAGE_LIMIT_REACHED',
      message: 'Batas penggunaan voucher sudah tercapai.',
    };
  }

  const userUsedCount = db.redemptions.filter(
    (r) => r.voucherId === voucher.id && r.userId === user.id
  ).length;
  if (userUsedCount >= voucher.perUserLimit) {
    return {
      valid: false,
      reasonCode: 'ALREADY_USED_BY_USER',
      message: 'Voucher sudah pernah digunakan.',
    };
  }

  if (voucher.voucherType === 'FREE_VIP') {
    const durationMonths = voucher.durationMonths ?? 1;
    const entitlement = db.entitlements[user.id] ?? null;
    const projected = calculateExtendedVipPeriod(entitlement, durationMonths, now);
    return {
      valid: true,
      voucher,
      kind: 'FREE_VIP',
      durationMonths,
      projectedVipExpiresAt: projected.vipExpiresAt,
      message: `Voucher valid! Memberikan akses VIP gratis selama ${
        durationMonths === 12 ? '1 Tahun (12 bulan)' : `${durationMonths} Bulan`
      }.`,
    };
  }

  // DISCOUNT voucher
  if (!input.planId) {
    const eligibleNames = db.plans
      .filter((p) => voucher.eligiblePlanIds.includes(p.id))
      .map((p) => p.name);
    return {
      valid: true,
      voucher,
      kind: 'DISCOUNT',
      discountAmountIdr: 0,
      finalPayableIdr: 0,
      message:
        eligibleNames.length > 0
          ? `Voucher diskon valid untuk: ${eligibleNames.join(', ')}. Pilih paket VIP untuk menerapkan potongan.`
          : 'Voucher diskon valid. Pilih paket VIP untuk menerapkan potongan.',
    };
  }

  if (
    voucher.eligiblePlanIds.length > 0 &&
    !voucher.eligiblePlanIds.includes(input.planId)
  ) {
    return {
      valid: false,
      reasonCode: 'INELIGIBLE_PLAN',
      message: 'Voucher tidak berlaku untuk paket ini.',
    };
  }

  const plan = db.plans.find((p) => p.id === input.planId);
  if (!plan || !plan.active || plan.priceIdr === null || plan.priceIdr <= 0) {
    return {
      valid: false,
      reasonCode: 'INELIGIBLE_PLAN',
      message: 'Paket VIP yang dipilih belum tersedia atau belum dikonfigurasi.',
    };
  }

  const discountAmountIdr = computeDiscountIdr(
    plan.priceIdr,
    voucher.discountType ?? 'FIXED_IDR',
    voucher.discountValue ?? 0
  );
  const finalPayableIdr = Math.max(0, plan.priceIdr - discountAmountIdr);

  return {
    valid: true,
    voucher,
    kind: 'DISCOUNT',
    discountAmountIdr,
    finalPayableIdr,
    message: `Voucher diskon ${voucher.code} diterapkan pada ${plan.name}.`,
  };
}

export const membershipDemoAuthAdapter = {
  getCurrentSession(): DemoAuthSession | null {
    const res = safeReadStorage<DemoAuthSession | null>(AUTH_STORAGE_KEY, null);
    if (!res.value || !res.value.user?.id) return null;
    const db = readDb();
    const freshUser = db.users.find((u) => u.id === res.value!.user.id);
    const resolved = freshUser ?? res.value.user;
    if (
      resolved.authProvider === 'DEMO_PRESET' &&
      resolved.adminRole === 'DEVELOPER_ADMIN' &&
      !isDevDemoAdminEnabled()
    ) {
      safeRemoveStorage(AUTH_STORAGE_KEY);
      return null;
    }
    return {
      ...res.value,
      user: resolved,
    };
  },

  async loginDemo(email: string, password: string): Promise<DemoAuthSession> {
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      throw new Error('Masukkan alamat email yang valid.');
    }
    if (!password || password.trim().length < 4) {
      throw new Error('Kata sandi demo minimal 4 karakter.');
    }

    const db = readDb();
    let user = db.users.find((u) => u.email.toLowerCase() === trimmedEmail);
    const now = new Date();
    const nowIso = now.toISOString();

    if (!user) {
      const namePart = trimmedEmail.split('@')[0].replace(/[._-]+/g, ' ');
      const formattedName = namePart
        .split(' ')
        .filter(Boolean)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');

      const newUserId = `usr-${trimmedEmail}`;
      user = {
        id: newUserId,
        name: formattedName || 'Investor Demo',
        email: trimmedEmail,
        mode: 'DEMO_LOCAL',
        authProvider: 'EMAIL_PASSWORD',
        accountStatus: 'ACTIVE',
        adminRole: null,
        createdAt: nowIso,
      };
      const trialExpiresIso = new Date(
        now.getTime() + TRIAL_DURATION_MS
      ).toISOString();
      db.users.push(user);
      db.entitlements[newUserId] = {
        userId: newUserId,
        trialStartAt: nowIso,
        trialExpiresAt: trialExpiresIso,
        vipStartAt: null,
        vipExpiresAt: null,
        source: 'TRIAL',
        sourceReference: 'TRIAL_LOGIN_INIT',
        entitlementVersion: 1,
        updatedAt: nowIso,
      };
      db.events.unshift({
        id: makeId('evt'),
        userId: newUserId,
        eventType: 'TRIAL_STARTED',
        source: 'TRIAL',
        sourceReference: 'TRIAL_LOGIN_INIT',
        previousExpiration: null,
        newExpiration: trialExpiresIso,
        actorId: newUserId,
        reason: 'Aktivasi Free Trial 72 jam pertama kali',
        createdAt: nowIso,
      });
      writeDb(db);
    }

    const session: DemoAuthSession = {
      user,
      issuedAt: nowIso,
      isDemo: true,
    };
    safeWriteStorage(AUTH_STORAGE_KEY, session);
    return session;
  },

  async loginQuickDemo(): Promise<DemoAuthSession> {
    return this.loginDemoPreset('TRIAL_ACTIVE');
  },

  async loginDemoPreset(preset: DemoPresetAccountKey): Promise<DemoAuthSession> {
    if (preset === 'DEVELOPER_PREVIEW' && !isDevDemoAdminEnabled()) {
      throw new Error(
        'Mode Demo Developer hanya tersedia pada environment pengembangan (development).'
      );
    }
    const db = readDb();
    const idMap: Record<DemoPresetAccountKey, string> = {
      TRIAL_ACTIVE: 'usr-trial-01',
      VIP_ACTIVE: 'usr-vip-01',
      TRIAL_EXPIRED: 'usr-expired-01',
      DEVELOPER_PREVIEW: 'usr-dev-01',
    };
    const user = db.users.find((u) => u.id === idMap[preset]);
    if (!user) {
      throw new Error('Akun preset demo tidak ditemukan.');
    }
    const session: DemoAuthSession = {
      user,
      issuedAt: new Date().toISOString(),
      isDemo: true,
    };
    safeWriteStorage(AUTH_STORAGE_KEY, session);
    return session;
  },

  async signupDemo(
    name: string,
    email: string,
    password: string
  ): Promise<{ accepted: boolean; message: string; session?: DemoAuthSession }> {
    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();
    if (trimmedName.length < 2) {
      throw new Error('Nama lengkap minimal 2 karakter.');
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      throw new Error('Format email tidak valid.');
    }
    if (password.trim().length < 6) {
      throw new Error('Kata sandi minimal 6 karakter.');
    }

    const db = readDb();
    const existing = db.users.find((u) => u.email.toLowerCase() === trimmedEmail);
    if (existing) {
      throw new Error(
        'Email ini sudah terdaftar pada sesi demo lokal. Silakan masuk melalui halaman Login (trial tidak dapat direset).'
      );
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const trialExpiresIso = new Date(
      now.getTime() + TRIAL_DURATION_MS
    ).toISOString();
    const userId = `usr-${trimmedEmail}`;

    const newUser: DemoUser = {
      id: userId,
      name: trimmedName,
      email: trimmedEmail,
      mode: 'DEMO_LOCAL',
      authProvider: 'EMAIL_PASSWORD',
      accountStatus: 'ACTIVE',
      adminRole: null,
      createdAt: nowIso,
    };

    db.users.push(newUser);
    db.entitlements[userId] = {
      userId,
      trialStartAt: nowIso,
      trialExpiresAt: trialExpiresIso,
      vipStartAt: null,
      vipExpiresAt: null,
      source: 'TRIAL',
      sourceReference: 'TRIAL_SIGNUP',
      entitlementVersion: 1,
      updatedAt: nowIso,
    };
    db.events.unshift({
      id: makeId('evt'),
      userId,
      eventType: 'TRIAL_STARTED',
      source: 'TRIAL',
      sourceReference: 'TRIAL_SIGNUP',
      previousExpiration: null,
      newExpiration: trialExpiresIso,
      actorId: userId,
      reason: 'Aktivasi otomatis Free Trial 72 jam saat pendaftaran',
      createdAt: nowIso,
    });
    writeDb(db);

    const session: DemoAuthSession = {
      user: newUser,
      issuedAt: nowIso,
      isDemo: true,
    };
    safeWriteStorage(AUTH_STORAGE_KEY, session);
    return {
      accepted: true,
      message:
        'Mode Demo: Free Trial 72 jam penuh telah diaktifkan secara lokal di browser (kata sandi tidak disimpan).',
      session,
    };
  },

  async requestPasswordResetDemo(
    email: string
  ): Promise<{ sent: boolean; message: string }> {
    const trimmedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      throw new Error('Masukkan alamat email yang valid untuk simulasi reset.');
    }
    return {
      sent: true,
      message: `Simulasi Demo: Tidak ada email sungguhan yang dikirim ke ${trimmedEmail}. Pada versi produksi, tautan reset akan dikirim melalui layanan autentikasi Supabase.`,
    };
  },

  async logout(): Promise<void> {
    safeRemoveStorage(AUTH_STORAGE_KEY);
  },
};

export const demoMembershipService = {
  async getEntitlementSnapshot(userId: string): Promise<{
    profile: DemoUser;
    entitlement: MembershipEntitlement;
    state: MembershipState;
  }> {
    const db = readDb();
    const profile = db.users.find((u) => u.id === userId);
    if (!profile) {
      throw new Error('Data keanggotaan tidak tersedia untuk akun ini.');
    }
    const entitlement = db.entitlements[userId];
    if (!entitlement) {
      throw new Error('Data entitlement keanggotaan tidak tersedia.');
    }
    return {
      profile,
      entitlement,
      state: deriveMembershipState(profile.accountStatus, entitlement),
    };
  },
};

export const demoPricingService = {
  async listPublicPlans(): Promise<VipPlan[]> {
    const db = readDb();
    return [...db.plans].sort((a, b) => a.durationMonths - b.durationMonths);
  },
};

export const demoVoucherService = {
  async validateVoucher(input: {
    userId: string;
    code: string;
    planId?: string | null;
  }): Promise<VoucherValidationResult> {
    const db = readDb();
    return validateVoucherInternal(db, input);
  },

  async redeemFreeVipVoucher(input: {
    userId: string;
    code: string;
  }): Promise<{
    entitlement: MembershipEntitlement;
    state: MembershipState;
    durationMonths: VipPlanDurationMonths;
    message: string;
  }> {
    const db = readDb();
    const user = db.users.find((u) => u.id === input.userId);
    if (!user || user.accountStatus !== 'ACTIVE') {
      throw new Error(
        'Akun sedang ditangguhkan atau dinonaktifkan sehingga tidak dapat menukar voucher.'
      );
    }

    const validation = validateVoucherInternal(db, {
      userId: input.userId,
      code: input.code,
    });
    if (!validation.valid) {
      throw new Error(validation.message);
    }
    if (validation.kind !== 'FREE_VIP') {
      throw new Error(
        'Kode ini adalah voucher diskon pembelian, bukan voucher VIP gratis. Pilih paket VIP untuk menerapkannya saat checkout.'
      );
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const voucher = db.vouchers.find((v) => v.id === validation.voucher.id)!;
    const currentEntitlement = db.entitlements[user.id] ?? null;
    const calc = calculateExtendedVipPeriod(
      currentEntitlement,
      validation.durationMonths,
      now
    );

    const eventId = makeId('evt');
    const updatedEntitlement: MembershipEntitlement = {
      userId: user.id,
      trialStartAt: currentEntitlement?.trialStartAt ?? null,
      trialExpiresAt: currentEntitlement?.trialExpiresAt ?? null,
      vipStartAt: calc.vipStartAt,
      vipExpiresAt: calc.vipExpiresAt,
      source: 'VOUCHER',
      sourceReference: voucher.code,
      entitlementVersion: (currentEntitlement?.entitlementVersion ?? 0) + 1,
      updatedAt: nowIso,
    };

    db.entitlements[user.id] = updatedEntitlement;
    voucher.usageCount += 1;
    voucher.updatedAt = nowIso;

    db.redemptions.unshift({
      id: makeId('red'),
      voucherId: voucher.id,
      voucherCode: voucher.code,
      voucherType: 'FREE_VIP',
      userId: user.id,
      userEmail: user.email,
      orderId: null,
      membershipEventId: eventId,
      discountAmountIdr: null,
      durationMonthsGranted: validation.durationMonths,
      redeemedAt: nowIso,
    });

    db.events.unshift({
      id: eventId,
      userId: user.id,
      eventType: 'VOUCHER_REDEEMED',
      source: 'VOUCHER',
      sourceReference: voucher.code,
      previousExpiration: calc.previousExpiration,
      newExpiration: calc.vipExpiresAt,
      actorId: user.id,
      reason: `Penukaran Free VIP Voucher ${voucher.code} (${validation.durationMonths} bulan)`,
      createdAt: nowIso,
    });

    appendAuditLog(db, {
      actionType: 'FREE_VIP_VOUCHER_REDEEMED',
      adminUserId: 'SYSTEM_VOUCHER_ENGINE',
      adminEmail: 'system@deschart.demo',
      targetType: 'USER',
      targetId: user.id,
      targetLabel: user.email,
      beforeSummary: calc.previousExpiration ?? 'Tidak ada VIP aktif',
      afterSummary: `VIP aktif hingga ${calc.vipExpiresAt} (Voucher ${voucher.code})`,
      reason: `Durasi ${validation.durationMonths} bulan`,
      result: 'SUCCESS',
    });

    writeDb(db);

    return {
      entitlement: updatedEntitlement,
      state: deriveMembershipState(user.accountStatus, updatedEntitlement, now),
      durationMonths: validation.durationMonths,
      message: `Voucher ${voucher.code} berhasil ditukarkan (Mode Demo). VIP aktif untuk ${
        validation.durationMonths === 12
          ? '1 Tahun (12 bulan)'
          : `${validation.durationMonths} Bulan`
      }.`,
    };
  },
};

export const demoCheckoutService = {
  async createOrder(input: {
    userId: string;
    planId: string;
    paymentMethod: PaymentMethodType;
    voucherCode?: string | null;
  }): Promise<MembershipOrder> {
    const db = readDb();
    const user = db.users.find((u) => u.id === input.userId);
    if (!user || user.accountStatus !== 'ACTIVE') {
      throw new Error(
        'Akun sedang ditangguhkan atau dinonaktifkan sehingga tidak dapat membuat pesanan baru.'
      );
    }

    const plan = db.plans.find((p) => p.id === input.planId);
    if (!plan || !plan.active || plan.priceIdr === null || plan.priceIdr <= 0) {
      throw new Error(
        'Paket VIP belum dikonfigurasi atau sedang tidak aktif. Hubungi admin.'
      );
    }

    let discountSnapshotIdr = 0;
    let appliedVoucherCode: string | null = null;
    let appliedVoucherId: string | null = null;

    if (input.voucherCode && input.voucherCode.trim()) {
      const vRes = validateVoucherInternal(db, {
        userId: user.id,
        code: input.voucherCode,
        planId: plan.id,
      });
      if (!vRes.valid) {
        throw new Error(vRes.message);
      }
      if (vRes.kind !== 'DISCOUNT') {
        throw new Error(
          'Kode ini adalah voucher VIP Gratis. Tukarkan langsung melalui tombol "Gunakan Voucher" tanpa checkout berbayar.'
        );
      }
      discountSnapshotIdr = vRes.discountAmountIdr;
      appliedVoucherCode = vRes.voucher.code;
      appliedVoucherId = vRes.voucher.id;
    }

    const payableAmountIdr = Math.max(0, plan.priceIdr - discountSnapshotIdr);
    const now = new Date();
    const nowIso = now.toISOString();
    const expiresIso = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
    const providerMap: Record<PaymentMethodType, string> = {
      QRIS_DEMO: 'SIMULATED_QRIS_ADAPTER',
      VIRTUAL_ACCOUNT_DEMO: 'SIMULATED_VA_ADAPTER',
      EWALLET_DEMO: 'SIMULATED_EWALLET_ADAPTER',
    };

    const order: MembershipOrder = {
      id: makeId('ORD-DEMO').toUpperCase(),
      userId: user.id,
      userEmail: user.email,
      userName: user.name,
      planId: plan.id,
      planNameSnapshot: plan.name,
      durationMonthsSnapshot: plan.durationMonths,
      pricingRevisionSnapshot: plan.revision,
      priceSnapshotIdr: plan.priceIdr,
      appliedVoucherCode,
      appliedVoucherId,
      discountSnapshotIdr,
      payableAmountIdr,
      status: 'AWAITING_PAYMENT',
      paymentMethod: input.paymentMethod,
      paymentProvider: providerMap[input.paymentMethod],
      providerReference: makeId('REF-DEMO').toUpperCase(),
      entitlementActivated: false,
      entitlementEventId: null,
      createdAt: nowIso,
      expiresAt: expiresIso,
      paidAt: null,
      updatedAt: nowIso,
    };

    db.orders.unshift(order);
    writeDb(db);
    return order;
  },

  async getOrder(orderId: string, userId: string): Promise<MembershipOrder | null> {
    const db = readDb();
    const order = db.orders.find((o) => o.id === orderId && o.userId === userId);
    return order ?? null;
  },

  async listUserOrders(userId: string): Promise<MembershipOrder[]> {
    const db = readDb();
    return db.orders
      .filter((o) => o.userId === userId)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  },

  async updateOrderMethod(
    orderId: string,
    userId: string,
    paymentMethod: PaymentMethodType
  ): Promise<MembershipOrder> {
    const db = readDb();
    const order = db.orders.find((o) => o.id === orderId && o.userId === userId);
    if (!order) throw new Error('Pesanan tidak ditemukan.');
    if (order.status !== 'ORDER_CREATED' && order.status !== 'AWAITING_PAYMENT') {
      throw new Error('Metode pembayaran tidak dapat diubah pada status pesanan saat ini.');
    }
    const providerMap: Record<PaymentMethodType, string> = {
      QRIS_DEMO: 'SIMULATED_QRIS_ADAPTER',
      VIRTUAL_ACCOUNT_DEMO: 'SIMULATED_VA_ADAPTER',
      EWALLET_DEMO: 'SIMULATED_EWALLET_ADAPTER',
    };
    order.paymentMethod = paymentMethod;
    order.paymentProvider = providerMap[paymentMethod];
    order.updatedAt = new Date().toISOString();
    writeDb(db);
    return order;
  },

  /**
   * Clicking "Saya Sudah Bayar" ONLY moves the order into PENDING_VERIFICATION.
   * It MUST NEVER activate VIP without trusted provider confirmation.
   */
  async submitUserPaymentClaim(
    orderId: string,
    userId: string
  ): Promise<MembershipOrder> {
    const db = readDb();
    const order = db.orders.find((o) => o.id === orderId && o.userId === userId);
    if (!order) throw new Error('Pesanan tidak ditemukan.');
    if (order.status === 'PAID') return order;
    if (
      order.status === 'FAILED' ||
      order.status === 'EXPIRED' ||
      order.status === 'CANCELLED'
    ) {
      throw new Error('Pesanan sudah berakhir dan tidak dapat dikonfirmasi lagi.');
    }
    order.status = 'PENDING_VERIFICATION';
    order.updatedAt = new Date().toISOString();
    writeDb(db);
    return order;
  },

  async simulateProviderVerification(
    orderId: string,
    userId: string,
    outcome: Extract<CheckoutOrderStatus, 'PAID' | 'FAILED' | 'EXPIRED' | 'CANCELLED'>
  ): Promise<{
    order: MembershipOrder;
    entitlement: MembershipEntitlement | null;
  }> {
    const db = readDb();
    const order = db.orders.find((o) => o.id === orderId && o.userId === userId);
    if (!order) throw new Error('Pesanan tidak ditemukan.');
    const user = db.users.find((u) => u.id === userId);
    if (!user) throw new Error('Pengguna tidak ditemukan.');

    // Idempotent callback handling: never grant VIP twice for the same PAID order
    if (order.status === 'PAID') {
      return {
        order,
        entitlement: db.entitlements[userId] ?? null,
      };
    }

    if (
      order.status === 'CANCELLED' ||
      order.status === 'EXPIRED' ||
      (order.status === 'FAILED' && outcome !== 'PAID')
    ) {
      throw new Error(
        `Pesanan dengan status ${order.status} tidak dapat diproses ulang.`
      );
    }

    const now = new Date();
    const nowIso = now.toISOString();

    if (outcome !== 'PAID') {
      order.status = outcome;
      order.updatedAt = nowIso;
      writeDb(db);
      return { order, entitlement: db.entitlements[userId] ?? null };
    }

    // Re-check voucher usage atomically before marking PAID
    if (order.appliedVoucherId) {
      const voucher = db.vouchers.find((v) => v.id === order.appliedVoucherId);
      if (voucher) {
        const alreadyRecordedForOrder = db.redemptions.some(
          (r) => r.orderId === order.id
        );
        if (!alreadyRecordedForOrder) {
          if (
            voucher.usageLimit !== null &&
            voucher.usageCount >= voucher.usageLimit
          ) {
            order.status = 'FAILED';
            order.updatedAt = nowIso;
            writeDb(db);
            throw new Error(
              'Batas kuota voucher tercapai saat verifikasi pembayaran.'
            );
          }
          voucher.usageCount += 1;
          voucher.updatedAt = nowIso;
          db.redemptions.unshift({
            id: makeId('red'),
            voucherId: voucher.id,
            voucherCode: voucher.code,
            voucherType: 'DISCOUNT',
            userId: user.id,
            userEmail: user.email,
            orderId: order.id,
            membershipEventId: null,
            discountAmountIdr: order.discountSnapshotIdr,
            durationMonthsGranted: null,
            redeemedAt: nowIso,
          });
        }
      }
    }

    const currentEntitlement = db.entitlements[user.id] ?? null;
    const calc = calculateExtendedVipPeriod(
      currentEntitlement,
      order.durationMonthsSnapshot,
      now
    );

    const eventId = makeId('evt');
    const nextEntitlement: MembershipEntitlement = {
      userId: user.id,
      trialStartAt: currentEntitlement?.trialStartAt ?? null,
      trialExpiresAt: currentEntitlement?.trialExpiresAt ?? null,
      vipStartAt: calc.vipStartAt,
      vipExpiresAt: calc.vipExpiresAt,
      source: 'PURCHASE',
      sourceReference: order.id,
      entitlementVersion: (currentEntitlement?.entitlementVersion ?? 0) + 1,
      updatedAt: nowIso,
    };

    db.entitlements[user.id] = nextEntitlement;
    order.status = 'PAID';
    order.paidAt = nowIso;
    order.updatedAt = nowIso;
    order.entitlementActivated = true;
    order.entitlementEventId = eventId;

    const redemptionRow = db.redemptions.find((r) => r.orderId === order.id);
    if (redemptionRow) {
      redemptionRow.membershipEventId = eventId;
    }

    db.events.unshift({
      id: eventId,
      userId: user.id,
      eventType: calc.wasExtension ? 'VIP_EXTENDED' : 'VIP_ACTIVATED',
      source: 'PURCHASE',
      sourceReference: order.id,
      previousExpiration: calc.previousExpiration,
      newExpiration: calc.vipExpiresAt,
      actorId: 'SIMULATED_PAYMENT_ADAPTER',
      reason: `Simulasi verifikasi pembayaran berhasil untuk ${order.planNameSnapshot}`,
      createdAt: nowIso,
    });

    writeDb(db);
    return {
      order,
      entitlement: nextEntitlement,
    };
  },
};

export const demoAdminHeadquarterService = {
  async getOverview(actorUserId: string): Promise<HqOverviewMetrics> {
    const db = readDb();
    requireDeveloperAdmin(db, actorUserId);

    let activeTrials = 0;
    let expiredTrials = 0;
    let activeVipMembers = 0;
    let expiredVipMembers = 0;
    let suspendedUsers = 0;

    for (const user of db.users) {
      const state = deriveMembershipState(
        user.accountStatus,
        db.entitlements[user.id] ?? null
      );
      if (state === 'TRIAL_ACTIVE') activeTrials += 1;
      else if (state === 'TRIAL_EXPIRED') expiredTrials += 1;
      else if (state === 'VIP_ACTIVE') activeVipMembers += 1;
      else if (state === 'VIP_EXPIRED') expiredVipMembers += 1;
      else if (state === 'SUSPENDED') suspendedUsers += 1;
    }

    const paidVipPurchases = db.orders.filter((o) => o.status === 'PAID').length;
    const nowMs = Date.now();
    const activeVouchers = db.vouchers.filter(
      (v) => v.active && Date.parse(v.expiresAt) > nowMs
    ).length;

    return {
      totalUsers: db.users.length,
      activeTrials,
      expiredTrials,
      activeVipMembers,
      expiredVipMembers,
      suspendedUsers,
      paidVipPurchases,
      activeVouchers,
      recentActions: db.auditLogs.slice(0, 8),
      recentEvents: db.events.slice(0, 8),
      isDemo: true,
    };
  },

  async listUsers(actorUserId: string): Promise<ManagedUserRecord[]> {
    const db = readDb();
    requireDeveloperAdmin(db, actorUserId);
    return db.users
      .map((u) => buildManagedUserRecord(db, u))
      .sort(
        (a, b) =>
          Date.parse(b.profile.createdAt) - Date.parse(a.profile.createdAt)
      );
  },

  async getUserDetail(
    actorUserId: string,
    targetUserId: string
  ): Promise<ManagedUserRecord | null> {
    const db = readDb();
    requireDeveloperAdmin(db, actorUserId);
    const user = db.users.find((u) => u.id === targetUserId);
    return user ? buildManagedUserRecord(db, user) : null;
  },

  async grantVip(input: {
    actorUserId: string;
    targetUserId: string;
    durationMonths: VipPlanDurationMonths;
    reason: string;
  }): Promise<ManagedUserRecord> {
    const db = readDb();
    const actor = requireDeveloperAdmin(db, input.actorUserId);
    const target = db.users.find((u) => u.id === input.targetUserId);
    if (!target) throw new Error('Pengguna target tidak ditemukan.');
    const trimmedReason = input.reason.trim();
    if (trimmedReason.length < 3) {
      throw new Error('Masukkan alasan/catatan pemberian VIP minimal 3 karakter.');
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const currentEntitlement = db.entitlements[target.id] ?? null;
    const calc = calculateExtendedVipPeriod(
      currentEntitlement,
      input.durationMonths,
      now
    );

    const eventId = makeId('evt');
    db.entitlements[target.id] = {
      userId: target.id,
      trialStartAt: currentEntitlement?.trialStartAt ?? null,
      trialExpiresAt: currentEntitlement?.trialExpiresAt ?? null,
      vipStartAt: calc.vipStartAt,
      vipExpiresAt: calc.vipExpiresAt,
      source: 'ADMIN_GRANT',
      sourceReference: `ADM-${eventId}`,
      entitlementVersion: (currentEntitlement?.entitlementVersion ?? 0) + 1,
      updatedAt: nowIso,
    };

    const actionType: AdminAuditActionType = calc.wasExtension
      ? 'VIP_EXTENDED'
      : 'VIP_GRANTED';

    db.events.unshift({
      id: eventId,
      userId: target.id,
      eventType: calc.wasExtension ? 'VIP_EXTENDED' : 'ADMIN_GRANTED',
      source: 'ADMIN_GRANT',
      sourceReference: eventId,
      previousExpiration: calc.previousExpiration,
      newExpiration: calc.vipExpiresAt,
      actorId: actor.id,
      reason: trimmedReason,
      createdAt: nowIso,
    });

    appendAuditLog(db, {
      actionType,
      adminUserId: actor.id,
      adminEmail: actor.email,
      targetType: 'USER',
      targetId: target.id,
      targetLabel: target.email,
      beforeSummary: calc.previousExpiration ?? 'Tidak ada VIP aktif',
      afterSummary: `VIP ${input.durationMonths} bulan -> berakhir ${calc.vipExpiresAt}`,
      reason: trimmedReason,
      result: 'SUCCESS',
    });

    writeDb(db);
    return buildManagedUserRecord(db, target);
  },

  async revokeVip(input: {
    actorUserId: string;
    targetUserId: string;
    reason: string;
  }): Promise<ManagedUserRecord> {
    const db = readDb();
    const actor = requireDeveloperAdmin(db, input.actorUserId);
    const target = db.users.find((u) => u.id === input.targetUserId);
    if (!target) throw new Error('Pengguna target tidak ditemukan.');
    const trimmedReason = input.reason.trim();
    if (trimmedReason.length < 3) {
      throw new Error('Alasan pencabutan VIP wajib diisi minimal 3 karakter.');
    }

    const nowIso = new Date().toISOString();
    const currentEntitlement = db.entitlements[target.id];
    const previousExpiration = currentEntitlement?.vipExpiresAt ?? null;

    if (currentEntitlement) {
      db.entitlements[target.id] = {
        ...currentEntitlement,
        vipExpiresAt: nowIso,
        entitlementVersion: currentEntitlement.entitlementVersion + 1,
        updatedAt: nowIso,
      };
    }

    db.events.unshift({
      id: makeId('evt'),
      userId: target.id,
      eventType: 'VIP_REVOKED',
      source: 'ADMIN_GRANT',
      sourceReference: 'ADMIN_REVOKE',
      previousExpiration,
      newExpiration: nowIso,
      actorId: actor.id,
      reason: trimmedReason,
      createdAt: nowIso,
    });

    appendAuditLog(db, {
      actionType: 'VIP_REVOKED',
      adminUserId: actor.id,
      adminEmail: actor.email,
      targetType: 'USER',
      targetId: target.id,
      targetLabel: target.email,
      beforeSummary: previousExpiration ?? 'Tidak aktif',
      afterSummary: `VIP dicabut efektif ${nowIso}`,
      reason: trimmedReason,
      result: 'SUCCESS',
    });

    writeDb(db);
    return buildManagedUserRecord(db, target);
  },

  async setAccountStatus(input: {
    actorUserId: string;
    targetUserId: string;
    status: AccountStatus;
    reason: string;
  }): Promise<ManagedUserRecord> {
    const db = readDb();
    const actor = requireDeveloperAdmin(db, input.actorUserId);
    const target = db.users.find((u) => u.id === input.targetUserId);
    if (!target) throw new Error('Pengguna target tidak ditemukan.');
    if (target.id === actor.id && input.status !== 'ACTIVE') {
      throw new Error('Anda tidak dapat menangguhkan akun Developer Anda sendiri.');
    }
    const trimmedReason = input.reason.trim();
    if (trimmedReason.length < 3) {
      throw new Error('Alasan perubahan status akun wajib diisi.');
    }

    const previous = target.accountStatus;
    target.accountStatus = input.status;
    updateStoredSessionIfMatching(target);

    const nowIso = new Date().toISOString();
    const entitlement = db.entitlements[target.id];

    db.events.unshift({
      id: makeId('evt'),
      userId: target.id,
      eventType:
        input.status === 'ACTIVE' ? 'ACCOUNT_REACTIVATED' : 'ACCOUNT_SUSPENDED',
      source: 'ADMIN_GRANT',
      sourceReference: 'STATUS_CHANGE',
      previousExpiration: entitlement?.vipExpiresAt ?? entitlement?.trialExpiresAt ?? null,
      newExpiration: entitlement?.vipExpiresAt ?? entitlement?.trialExpiresAt ?? null,
      actorId: actor.id,
      reason: trimmedReason,
      createdAt: nowIso,
    });

    appendAuditLog(db, {
      actionType:
        input.status === 'ACTIVE' ? 'ACCOUNT_REACTIVATED' : 'ACCOUNT_SUSPENDED',
      adminUserId: actor.id,
      adminEmail: actor.email,
      targetType: 'USER',
      targetId: target.id,
      targetLabel: target.email,
      beforeSummary: previous,
      afterSummary: input.status,
      reason: trimmedReason,
      result: 'SUCCESS',
    });

    writeDb(db);
    return buildManagedUserRecord(db, target);
  },

  async listAllPlans(actorUserId: string): Promise<VipPlan[]> {
    const db = readDb();
    requireDeveloperAdmin(db, actorUserId);
    return [...db.plans].sort((a, b) => a.durationMonths - b.durationMonths);
  },

  async updatePlansPricing(input: {
    actorUserId: string;
    updates: Array<{
      planId: string;
      priceIdr: number | null;
      active: boolean;
    }>;
  }): Promise<VipPlan[]> {
    const db = readDb();
    const actor = requireDeveloperAdmin(db, input.actorUserId);
    const nowIso = new Date().toISOString();

    const beforeParts: string[] = [];
    const afterParts: string[] = [];

    for (const upd of input.updates) {
      const plan = db.plans.find((p) => p.id === upd.planId);
      if (!plan) throw new Error(`Paket ${upd.planId} tidak ditemukan.`);

      if (upd.active) {
        const check = validateIntegerIdr(upd.priceIdr);
        if (!check.valid || check.value === null) {
          throw new Error(`${plan.name}: ${check.error}`);
        }
      } else if (upd.priceIdr !== null) {
        const check = validateIntegerIdr(upd.priceIdr);
        if (!check.valid) {
          throw new Error(`${plan.name}: ${check.error}`);
        }
      }

      beforeParts.push(
        `${plan.name}: ${plan.priceIdr ?? 'Unconfigured'} (${plan.active ? 'Aktif' : 'Nonaktif'})`
      );

      plan.priceIdr = upd.priceIdr !== null ? Math.trunc(upd.priceIdr) : null;
      plan.active = upd.active;
      plan.revision += 1;
      plan.updatedAt = nowIso;

      afterParts.push(
        `${plan.name}: ${plan.priceIdr ?? 'Unconfigured'} (${plan.active ? 'Aktif' : 'Nonaktif'})`
      );
    }

    appendAuditLog(db, {
      actionType: 'PRICING_UPDATED',
      adminUserId: actor.id,
      adminEmail: actor.email,
      targetType: 'VIP_PLAN',
      targetId: 'vip-plans-catalog',
      targetLabel: 'Pembaruan Harga Paket VIP',
      beforeSummary: beforeParts.join(' · '),
      afterSummary: afterParts.join(' · '),
      reason: 'Pembaruan harga melalui Developer Headquarter',
      result: 'SUCCESS',
    });

    writeDb(db);
    return [...db.plans].sort((a, b) => a.durationMonths - b.durationMonths);
  },

  async listVouchers(actorUserId: string): Promise<Voucher[]> {
    const db = readDb();
    requireDeveloperAdmin(db, actorUserId);
    return [...db.vouchers].sort(
      (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
    );
  },

  async listVoucherRedemptions(
    actorUserId: string,
    voucherId?: string
  ): Promise<VoucherRedemption[]> {
    const db = readDb();
    requireDeveloperAdmin(db, actorUserId);
    const items = voucherId
      ? db.redemptions.filter((r) => r.voucherId === voucherId)
      : db.redemptions;
    return [...items].sort(
      (a, b) => Date.parse(b.redeemedAt) - Date.parse(a.redeemedAt)
    );
  },

  async createDiscountVoucher(input: {
    actorUserId: string;
    code: string;
    description: string;
    discountType: DiscountType;
    discountValue: number;
    eligiblePlanIds: string[];
    startsAt: string;
    expiresAt: string;
    usageLimit: number | null;
    perUserLimit: number;
  }): Promise<Voucher> {
    const db = readDb();
    const actor = requireDeveloperAdmin(db, input.actorUserId);

    const code = input.code.trim().toUpperCase();
    if (!/^[A-Z0-9_-]{4,24}$/.test(code)) {
      throw new Error(
        'Kode voucher harus 4–24 karakter alfanumerik (huruf besar, angka, tanda hubung).'
      );
    }
    if (db.vouchers.some((v) => v.code.toUpperCase() === code)) {
      throw new Error(`Kode voucher ${code} sudah terdaftar.`);
    }
    if (!input.description.trim()) {
      throw new Error('Deskripsi voucher wajib diisi.');
    }
    if (input.eligiblePlanIds.length === 0) {
      throw new Error('Pilih minimal satu paket VIP yang memenuhi syarat.');
    }
    if (
      !Number.isInteger(input.discountValue) ||
      input.discountValue <= 0
    ) {
      throw new Error('Nilai diskon harus berupa bilangan bulat positif.');
    }
    if (input.discountType === 'PERCENTAGE' && input.discountValue > 100) {
      throw new Error('Persentase diskon harus antara 1% hingga 100%.');
    }
    if (Date.parse(input.expiresAt) <= Date.parse(input.startsAt)) {
      throw new Error('Tanggal kedaluwarsa harus lebih lambat dari tanggal mulai.');
    }
    if (
      input.usageLimit !== null &&
      (!Number.isInteger(input.usageLimit) || input.usageLimit < 1)
    ) {
      throw new Error('Batas penggunaan total minimal 1.');
    }
    if (!Number.isInteger(input.perUserLimit) || input.perUserLimit < 1) {
      throw new Error('Batas penggunaan per akun minimal 1.');
    }

    const nowIso = new Date().toISOString();
    const voucher: Voucher = {
      id: makeId('vch'),
      code,
      description: input.description.trim(),
      voucherType: 'DISCOUNT',
      discountType: input.discountType,
      discountValue: Math.trunc(input.discountValue),
      durationMonths: null,
      eligiblePlanIds: input.eligiblePlanIds,
      eligibleUserEmail: null,
      startsAt: input.startsAt,
      expiresAt: input.expiresAt,
      usageLimit: input.usageLimit,
      perUserLimit: input.perUserLimit,
      usageCount: 0,
      active: true,
      createdBy: actor.id,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    db.vouchers.unshift(voucher);
    appendAuditLog(db, {
      actionType: 'VOUCHER_CREATED',
      adminUserId: actor.id,
      adminEmail: actor.email,
      targetType: 'VOUCHER',
      targetId: voucher.id,
      targetLabel: voucher.code,
      beforeSummary: null,
      afterSummary: `Discount ${voucher.discountType} ${voucher.discountValue} (${voucher.eligiblePlanIds.join(', ')})`,
      reason: voucher.description,
      result: 'SUCCESS',
    });
    writeDb(db);
    return voucher;
  },

  async createFreeVipVoucher(input: {
    actorUserId: string;
    code: string;
    description: string;
    durationMonths: VipPlanDurationMonths;
    startsAt: string;
    expiresAt: string;
    usageLimit: number | null;
    perUserLimit: number;
    eligibleUserEmail: string | null;
  }): Promise<Voucher> {
    const db = readDb();
    const actor = requireDeveloperAdmin(db, input.actorUserId);

    const code = input.code.trim().toUpperCase();
    if (!/^[A-Z0-9_-]{4,24}$/.test(code)) {
      throw new Error(
        'Kode voucher harus 4–24 karakter alfanumerik (huruf besar, angka, tanda hubung).'
      );
    }
    if (db.vouchers.some((v) => v.code.toUpperCase() === code)) {
      throw new Error(`Kode voucher ${code} sudah terdaftar.`);
    }
    if (!input.description.trim()) {
      throw new Error('Deskripsi voucher wajib diisi.');
    }
    if (![1, 3, 6, 12].includes(input.durationMonths)) {
      throw new Error('Durasi voucher VIP gratis hanya mendukung 1, 3, 6, atau 12 bulan.');
    }
    if (Date.parse(input.expiresAt) <= Date.parse(input.startsAt)) {
      throw new Error('Tanggal kedaluwarsa harus lebih lambat dari tanggal mulai.');
    }
    const cleanEmail = input.eligibleUserEmail?.trim().toLowerCase() || null;
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw new Error('Format email pembatasan akun tidak valid.');
    }

    const nowIso = new Date().toISOString();
    const voucher: Voucher = {
      id: makeId('vch'),
      code,
      description: input.description.trim(),
      voucherType: 'FREE_VIP',
      discountType: null,
      discountValue: null,
      durationMonths: input.durationMonths,
      eligiblePlanIds: [],
      eligibleUserEmail: cleanEmail,
      startsAt: input.startsAt,
      expiresAt: input.expiresAt,
      usageLimit: input.usageLimit,
      perUserLimit: input.perUserLimit,
      usageCount: 0,
      active: true,
      createdBy: actor.id,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    db.vouchers.unshift(voucher);
    appendAuditLog(db, {
      actionType: 'VOUCHER_CREATED',
      adminUserId: actor.id,
      adminEmail: actor.email,
      targetType: 'VOUCHER',
      targetId: voucher.id,
      targetLabel: voucher.code,
      beforeSummary: null,
      afterSummary: `Free VIP ${voucher.durationMonths} bulan${cleanEmail ? ` (khusus ${cleanEmail})` : ''}`,
      reason: voucher.description,
      result: 'SUCCESS',
    });
    writeDb(db);
    return voucher;
  },

  async updateVoucher(input: {
    actorUserId: string;
    voucherId: string;
    description: string;
    active: boolean;
    expiresAt: string;
    usageLimit: number | null;
  }): Promise<Voucher> {
    const db = readDb();
    const actor = requireDeveloperAdmin(db, input.actorUserId);
    const voucher = db.vouchers.find((v) => v.id === input.voucherId);
    if (!voucher) throw new Error('Voucher tidak ditemukan.');

    if (
      input.usageLimit !== null &&
      input.usageLimit < voucher.usageCount
    ) {
      throw new Error(
        `Batas penggunaan baru (${input.usageLimit}) tidak boleh lebih kecil dari jumlah yang sudah digunakan (${voucher.usageCount}).`
      );
    }
    if (Date.parse(input.expiresAt) <= Date.parse(voucher.startsAt)) {
      throw new Error('Tanggal kedaluwarsa harus lebih lambat dari tanggal mulai.');
    }

    const beforeSummary = `active=${voucher.active}, limit=${voucher.usageLimit ?? '∞'}, exp=${voucher.expiresAt}`;
    voucher.description = input.description.trim() || voucher.description;
    voucher.active = input.active;
    voucher.expiresAt = input.expiresAt;
    voucher.usageLimit = input.usageLimit;
    voucher.updatedAt = new Date().toISOString();

    appendAuditLog(db, {
      actionType: input.active ? 'VOUCHER_UPDATED' : 'VOUCHER_DISABLED',
      adminUserId: actor.id,
      adminEmail: actor.email,
      targetType: 'VOUCHER',
      targetId: voucher.id,
      targetLabel: voucher.code,
      beforeSummary,
      afterSummary: `active=${voucher.active}, limit=${voucher.usageLimit ?? '∞'}, exp=${voucher.expiresAt}`,
      reason: 'Pembaruan metadata voucher',
      result: 'SUCCESS',
    });

    writeDb(db);
    return voucher;
  },

  async toggleVoucherActive(input: {
    actorUserId: string;
    voucherId: string;
    active: boolean;
    reason?: string;
  }): Promise<Voucher> {
    const db = readDb();
    const actor = requireDeveloperAdmin(db, input.actorUserId);
    const voucher = db.vouchers.find((v) => v.id === input.voucherId);
    if (!voucher) throw new Error('Voucher tidak ditemukan.');

    const prev = voucher.active;
    voucher.active = input.active;
    voucher.updatedAt = new Date().toISOString();

    appendAuditLog(db, {
      actionType: input.active ? 'VOUCHER_UPDATED' : 'VOUCHER_DISABLED',
      adminUserId: actor.id,
      adminEmail: actor.email,
      targetType: 'VOUCHER',
      targetId: voucher.id,
      targetLabel: voucher.code,
      beforeSummary: prev ? 'Aktif' : 'Nonaktif',
      afterSummary: input.active ? 'Aktif' : 'Nonaktif',
      reason:
        input.reason?.trim() ||
        (input.active ? 'Voucher diaktifkan kembali' : 'Voucher dinonaktifkan oleh admin'),
      result: 'SUCCESS',
    });

    writeDb(db);
    return voucher;
  },

  generateVoucherCode(): string {
    return generateSecureVoucherCode('DSC');
  },

  async listAllOrders(actorUserId: string): Promise<MembershipOrder[]> {
    const db = readDb();
    requireDeveloperAdmin(db, actorUserId);
    return [...db.orders].sort(
      (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
    );
  },

  async listAuditLogs(actorUserId: string): Promise<AdminAuditLogEntry[]> {
    const db = readDb();
    requireDeveloperAdmin(db, actorUserId);
    return [...db.auditLogs].sort(
      (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
    );
  },
};
