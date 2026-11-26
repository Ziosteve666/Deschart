import type {
  AccountStatus,
  AdminAuditLogEntry,
  DemoAuthSession,
  AutoEodDemoState,
  AutoEodScheduleStatus,
  CheckoutOrderStatus,
  CorporateActionEvent,
  CorporateNotificationItem,
  DiscountType,
  DividendWatchItem,
  HqOverviewMetrics,
  IndicatorSeriesBundle,
  ManagedUserRecord,
  MembershipEntitlement,
  MembershipOrder,
  MembershipState,
  OfficialDividendItem,
  OhlcvCandle,
  PaymentMethodType,
  RsiDivergenceMatch,
  SavedChartDrawing,
  ScanDemoScenario,
  ScanMode,
  ScanProgressState,
  StochasticScreenerMatch,
  StockNote,
  StockSignalDetail,
  StockTradePlanBundle,
  TickerStock,
  TickerUniverseSnapshot,
  UserPreferences,
  VipPlan,
  VipPlanDurationMonths,
  Voucher,
  VoucherRedemption,
  VoucherValidationResult,
  WatchlistEntry,
} from '../../types/domain';

export type DemoPresetAccountKey =
  | 'TRIAL_ACTIVE'
  | 'VIP_ACTIVE'
  | 'TRIAL_EXPIRED'
  | 'DEVELOPER_PREVIEW';

export interface AuthService {
  getCurrentSession(): DemoAuthSession | null;
  loginDemo(email: string, password: string): Promise<DemoAuthSession>;
  loginQuickDemo(): Promise<DemoAuthSession>;
  loginDemoPreset(preset: DemoPresetAccountKey): Promise<DemoAuthSession>;
  signupDemo(
    name: string,
    email: string,
    password: string
  ): Promise<{
    accepted: boolean;
    message: string;
    session?: DemoAuthSession;
  }>;
  requestPasswordResetDemo(email: string): Promise<{
    sent: boolean;
    message: string;
  }>;
  logout(): Promise<void>;
}

export interface MembershipService {
  getEntitlementSnapshot(userId: string): Promise<{
    profile: DemoAuthSession['user'];
    entitlement: MembershipEntitlement;
    state: MembershipState;
  }>;
}

export interface PricingService {
  listPublicPlans(): Promise<VipPlan[]>;
}

export interface CheckoutService {
  createOrder(input: {
    userId: string;
    planId: string;
    paymentMethod: PaymentMethodType;
    voucherCode?: string | null;
  }): Promise<MembershipOrder>;
  getOrder(orderId: string, userId: string): Promise<MembershipOrder | null>;
  listUserOrders(userId: string): Promise<MembershipOrder[]>;
  updateOrderMethod(
    orderId: string,
    userId: string,
    paymentMethod: PaymentMethodType
  ): Promise<MembershipOrder>;
  submitUserPaymentClaim(orderId: string, userId: string): Promise<MembershipOrder>;
  simulateProviderVerification(
    orderId: string,
    userId: string,
    outcome: Extract<CheckoutOrderStatus, 'PAID' | 'FAILED' | 'EXPIRED' | 'CANCELLED'>
  ): Promise<{
    order: MembershipOrder;
    entitlement: MembershipEntitlement | null;
  }>;
}

export interface VoucherService {
  validateVoucher(input: {
    userId: string;
    code: string;
    planId?: string | null;
  }): Promise<VoucherValidationResult>;
  redeemFreeVipVoucher(input: {
    userId: string;
    code: string;
  }): Promise<{
    entitlement: MembershipEntitlement;
    state: MembershipState;
    durationMonths: VipPlanDurationMonths;
    message: string;
  }>;
}

export interface AdminHeadquarterService {
  getOverview(actorUserId: string): Promise<HqOverviewMetrics>;
  listUsers(actorUserId: string): Promise<ManagedUserRecord[]>;
  getUserDetail(actorUserId: string, targetUserId: string): Promise<ManagedUserRecord | null>;
  grantVip(input: {
    actorUserId: string;
    targetUserId: string;
    durationMonths: VipPlanDurationMonths;
    reason: string;
  }): Promise<ManagedUserRecord>;
  revokeVip(input: {
    actorUserId: string;
    targetUserId: string;
    reason: string;
  }): Promise<ManagedUserRecord>;
  setAccountStatus(input: {
    actorUserId: string;
    targetUserId: string;
    status: AccountStatus;
    reason: string;
  }): Promise<ManagedUserRecord>;
  listAllPlans(actorUserId: string): Promise<VipPlan[]>;
  updatePlansPricing(input: {
    actorUserId: string;
    updates: Array<{
      planId: string;
      priceIdr: number | null;
      active: boolean;
    }>;
  }): Promise<VipPlan[]>;
  listVouchers(actorUserId: string): Promise<Voucher[]>;
  listVoucherRedemptions(actorUserId: string, voucherId?: string): Promise<VoucherRedemption[]>;
  createDiscountVoucher(input: {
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
  }): Promise<Voucher>;
  createFreeVipVoucher(input: {
    actorUserId: string;
    code: string;
    description: string;
    durationMonths: VipPlanDurationMonths;
    startsAt: string;
    expiresAt: string;
    usageLimit: number | null;
    perUserLimit: number;
    eligibleUserEmail: string | null;
  }): Promise<Voucher>;
  updateVoucher(input: {
    actorUserId: string;
    voucherId: string;
    description: string;
    active: boolean;
    expiresAt: string;
    usageLimit: number | null;
  }): Promise<Voucher>;
  toggleVoucherActive(input: {
    actorUserId: string;
    voucherId: string;
    active: boolean;
    reason?: string;
  }): Promise<Voucher>;
  generateVoucherCode(): string;
  listAllOrders(actorUserId: string): Promise<MembershipOrder[]>;
  listAuditLogs(actorUserId: string): Promise<AdminAuditLogEntry[]>;
}

export interface TickerUniverseService {
  getTickerUniverse(): Promise<TickerUniverseSnapshot>;
  searchTickers(query: string): Promise<TickerStock[]>;
  getAllCatalogStocks(): Promise<TickerStock[]>;
}

export interface MarketDataService {
  getStockSummary(ticker: string): Promise<TickerStock | null>;
  getOhlcvHistory(ticker: string): Promise<OhlcvCandle[]>;
}

export interface IndicatorService {
  getIndicators(ticker: string): Promise<IndicatorSeriesBundle | null>;
}

export interface StockAnalysisService {
  getStockSignals(ticker: string): Promise<StockSignalDetail | null>;
}

export interface TradePlannerService {
  getTradePlan(ticker: string): Promise<StockTradePlanBundle | null>;
}

export interface ScreenerService {
  getStochasticMatches(scanSnapshotId?: string): Promise<StochasticScreenerMatch[]>;
  getRsiDivergenceMatches(scanSnapshotId?: string): Promise<RsiDivergenceMatch[]>;
}

export interface ScanService {
  getTickerUniverse(): Promise<TickerUniverseSnapshot>;
  startScan(mode: ScanMode, scenario: ScanDemoScenario): Promise<ScanProgressState>;
  getScanStatus(jobId: string): Promise<ScanProgressState | null>;
  getScanResults(jobId: string): Promise<{
    stochastic: StochasticScreenerMatch[];
    rsiDivergence: RsiDivergenceMatch[];
  }>;
  getLatestScan(): Promise<ScanProgressState | null>;
  getAutoEodSchedule(
    demoState?: AutoEodDemoState,
    enabled?: boolean
  ): Promise<AutoEodScheduleStatus>;
}

export interface CorporateActionService {
  listEvents(): Promise<CorporateActionEvent[]>;
  getEventById(id: string): Promise<CorporateActionEvent | null>;
  listOfficialDividends(): Promise<OfficialDividendItem[]>;
}

export interface DividendWatchService {
  listDividendWatch(): Promise<DividendWatchItem[]>;
}

export interface NotificationService {
  listNotifications(): Promise<CorporateNotificationItem[]>;
  markAsRead(id: string): Promise<CorporateNotificationItem[]>;
  markAllAsRead(): Promise<CorporateNotificationItem[]>;
}

export interface WatchlistRepository {
  list(): { entries: WatchlistEntry[]; storageError: string | null };
  add(ticker: string): { entries: WatchlistEntry[]; storageError: string | null };
  remove(ticker: string): { entries: WatchlistEntry[]; storageError: string | null };
  clear(): void;
}

export interface ChartDrawingRepository {
  getByTicker(ticker: string): { drawings: SavedChartDrawing[]; error: string | null };
  saveByTicker(
    ticker: string,
    drawings: SavedChartDrawing[]
  ): { ok: boolean; error: string | null };
  clearAll(): void;
}

export interface NotesRepository {
  getByTicker(ticker: string): { note: StockNote | null; error: string | null };
  saveByTicker(
    ticker: string,
    content: string
  ): { note: StockNote | null; error: string | null };
  clearAll(): void;
}

export interface PreferencesRepository {
  get(): UserPreferences;
  save(prefs: UserPreferences): UserPreferences;
  reset(): UserPreferences;
}
