export type CandleFinality = 'FINAL_EOD' | 'INTRADAY_PREVIEW';

export type ScanMode = 'INTRADAY_PREVIEW' | 'FINAL_EOD';

export type ScanPhase =
  | 'IDLE'
  | 'PREPARING'
  | 'FETCHING'
  | 'VALIDATING'
  | 'CALCULATING'
  | 'COMPLETED'
  | 'PARTIAL_COMPLETION'
  | 'FAILED'
  | 'CANCELLED';

export type ScanDemoScenario =
  | 'NORMAL_COMPLETION'
  | 'PARTIAL_COMPLETION'
  | 'PROVIDER_ERROR'
  | 'NO_MATCHES';

export type AutoEodDemoState =
  | 'NORMAL'
  | 'RETRY_DATA_NOT_READY'
  | 'MARKET_HOLIDAY'
  | 'PARTIAL';

export type StochasticSignalType = 'GOLDEN_CROSS' | 'DEAD_CROSS' | 'EARLY_SIGNAL';

export type RsiDivergenceDirection = 'BULLISH' | 'BEARISH';
export type RsiDivergenceKind = 'REGULAR' | 'HIDDEN';
export type RsiDivergenceStatus = 'DEVELOPING' | 'CONFIRMED';

export type TradeScenarioType = 'BOW' | 'BOB';
export type TradeScenarioStatus =
  | 'SETUP_VALID'
  | 'WAITING'
  | 'BLOCKED'
  | 'DATA_UNAVAILABLE';

export type CorporateActionType =
  | 'CASH_DIVIDEND'
  | 'STOCK_SPLIT'
  | 'REVERSE_SPLIT'
  | 'RIGHTS_ISSUE'
  | 'SHARE_BUYBACK'
  | 'STOCK_DIVIDEND'
  | 'WARRANT'
  | 'TENDER_OFFER'
  | 'RUPS';

export type CorporateActionAnnouncementStatus =
  | 'OFFICIAL'
  | 'ANTICIPATED'
  | 'REVISED'
  | 'CANCELLED'
  | 'UNVERIFIED';

export type CorporateActionAssessmentLabel =
  | 'WORTH_MONITORING'
  | 'FAVORABLE_CONDITIONS'
  | 'CAUTION'
  | 'HIGH_RISK'
  | 'INSUFFICIENT_DATA';

export type NotificationCategory =
  | 'OFFICIAL_DIVIDEND_ANNOUNCED'
  | 'UPCOMING_CUM_DATE'
  | 'REVISED_SCHEDULE'
  | 'NEW_CORPORATE_EVENT'
  | 'DIVIDEND_WATCH_UPDATE'
  | 'CANCELLED_EVENT';

export type DrawingToolType =
  | 'horizontalStraightLine'
  | 'segment'
  | 'priceZoneRect';

export type AccountStatus = 'ACTIVE' | 'SUSPENDED' | 'DISABLED';
export type AdminRole = 'DEVELOPER_ADMIN' | null;
export type AuthProviderKind = 'EMAIL_PASSWORD' | 'DEMO_PRESET' | 'GOOGLE_OAUTH';

export interface DemoUser {
  id: string;
  name: string;
  email: string;
  mode: 'DEMO_LOCAL';
  authProvider: AuthProviderKind;
  accountStatus: AccountStatus;
  adminRole: AdminRole;
  createdAt: string;
}

export interface DemoAuthSession {
  user: DemoUser;
  issuedAt: string;
  isDemo: true;
}

export type AccountProfile = DemoUser | (Omit<DemoUser, 'mode'> & { mode: 'SUPABASE' });

export type AuthSession = DemoAuthSession | {
  user: Extract<AccountProfile, { mode: 'SUPABASE' }>;
  issuedAt: string;
  isDemo: false;
};

export interface TickerStock {
  ticker: string;
  companyName: string;
  sector: string;
  latestPrice: number;
  previousClose: number;
  dailyChangePct: number;
  volumeLots: number;
  avgTurnoverIdr: number;
  liquidityLabel: 'Tinggi' | 'Sedang' | 'Rendah';
  dataTimestamp: string;
  candleFinality: CandleFinality;
  snapshotId: string;
  dataSource: string;
  isDemo: true;
}

export interface TickerUniverseSnapshot {
  universeVersion: string;
  totalEligibleCount: number;
  tickers: string[];
  lastSyncedAt: string;
  sourceLabel: string;
  isDemo: true;
}

export interface OhlcvCandle {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface IndicatorSeriesBundle {
  ticker: string;
  snapshotId: string;
  candleFinality: CandleFinality;
  calculatedAt: string;
  isDemoSeries: true;
  ma20: Array<number | null>;
  ma50: Array<number | null>;
  rsi14: Array<number | null>;
  stochasticK: Array<number | null>;
  stochasticD: Array<number | null>;
}

export interface StochasticScreenerMatch {
  ticker: string;
  companyName: string;
  sector: string;
  signalType: StochasticSignalType;
  signalAgeDays: number;
  signalAgeLabel: string; // e.g., "H-0", "H-1", "H-2"
  stochK: number;
  stochD: number;
  trendContext: string;
  volumeContext: string;
  liquidityLabel: 'Tinggi' | 'Sedang' | 'Rendah';
  latestPrice: number;
  dailyChangePct: number;
  dataFreshness: string;
  candleFinality: CandleFinality;
  snapshotId: string;
  isDemo: true;
}

export interface RsiDivergenceMatch {
  ticker: string;
  companyName: string;
  sector: string;
  direction: RsiDivergenceDirection;
  kind: RsiDivergenceKind;
  status: RsiDivergenceStatus;
  t1Date: string;
  t2Date: string;
  signalAgeLabel: string;
  rsiT1: number;
  rsiT2: number;
  priceT1: number;
  priceT2: number;
  trendContext: string;
  latestPrice: number;
  dailyChangePct: number;
  dataFreshness: string;
  candleFinality: CandleFinality;
  snapshotId: string;
  technicalExplanation: string;
  isDemo: true;
}

export interface StockSignalDetail {
  ticker: string;
  snapshotId: string;
  stochastic: {
    available: boolean;
    statusLabel: string;
    signalType?: StochasticSignalType;
    signalAgeLabel?: string;
    explanationId: string;
    timestamp: string;
    dataFreshness: string;
    supportingConditions: string[];
    riskNotes: string[];
    technicalMeta?: {
      kValue: number;
      dValue: number;
      params: string;
    };
  };
  rsiDivergence: {
    available: boolean;
    statusLabel: string;
    direction?: RsiDivergenceDirection;
    kind?: RsiDivergenceKind;
    status?: RsiDivergenceStatus;
    explanationId: string;
    timestamp: string;
    dataFreshness: string;
    supportingConditions: string[];
    riskNotes: string[];
    technicalMeta?: {
      t1Date: string;
      t2Date: string;
      rsiT1: number;
      rsiT2: number;
    };
  };
  isDemo: true;
}

export interface TradePlanScenario {
  ticker: string;
  scenarioType: TradeScenarioType;
  status: TradeScenarioStatus;
  statusLabelId: string;
  titleId: string;
  entryZone: {
    min: number;
    max: number;
  } | null;
  stopLoss: number | null;
  tp1: number | null;
  tp2: number | null;
  riskRewardRatio: string | null;
  criticalWarnings: string[];
  invalidationConditions: string[];
  supportingConditions: string[];
  priceTimestamp: string;
  candleFinality: CandleFinality;
  snapshotId: string;
  isDemo: boolean;
}

export interface StockTradePlanBundle {
  ticker: string;
  BOW: TradePlanScenario;
  BOB: TradePlanScenario;
}

export interface ScanProgressState {
  jobId: string | null;
  mode: ScanMode;
  scenario: ScanDemoScenario;
  phase: ScanPhase;
  universeVersion: string;
  universeCount: number;
  processedCount: number;
  successCount: number;
  failedCount: number;
  skippedCount: number;
  matchesFound: number;
  progressPct: number;
  startedAt: string | null;
  completedAt: string | null;
  dataTimestamp: string;
  lastScanDate: string;
  errorMessage: string | null;
  interruptedMessage: string | null;
  isDemo: true;
}

export interface AutoEodScheduleStatus {
  enabled: boolean;
  scheduleTimeWib: string; // "19:00 WIB (Asia/Jakarta)"
  nextExpectedScan: string;
  lastSuccessfulScan: string;
  lastScanResultLabel: string;
  dataDate: string;
  universeCoverage: string;
  failureStatus: string | null;
  operationalMessage: string;
  demoState: AutoEodDemoState;
  isDemo: true;
}

export interface CorporateActionEvent {
  id: string;
  ticker: string;
  companyName: string;
  eventType: CorporateActionType;
  eventTypeLabel: string;
  title: string;
  announcementStatus: CorporateActionAnnouncementStatus;
  verificationStatus: 'VERIFIED_DEMO' | 'ESTIMATED_SEASONAL' | 'NEEDS_REVIEW';
  primaryDate: string; // YYYY-MM-DD for calendar placement
  importantDates: Array<{ label: string; date: string }>;
  numericHighlights: Array<{ label: string; value: string }>;
  sourceReference: string; // Plain demo reference, never fake official URL
  assessmentLabel?: CorporateActionAssessmentLabel;
  assessmentSummary?: string;
  attentionRequired?: boolean;
  opportunityCandidate?: boolean;
  riskNotes: string[];
  updatedAt: string;
  isDemo: true;
}

export interface DividendWatchItem {
  id: string;
  ticker: string;
  companyName: string;
  historicalPattern: string;
  previousDatesSummary: string;
  priorDividendPerShareIdr: number | null;
  priorPaymentYear: number;
  estimatedSeasonalWindow: string;
  announcementStatus: 'BELUM_DIUMUMKAN_RESMI' | 'PANTAUAN_MUSIMAN';
  dataCompleteness: 'LENGKAP' | 'PARSIAL';
  monitoringStatus: 'AKTIF_DIPANTAU' | 'MENDEKATI_JENDELA' | 'MENUNGGU_RUPS';
  assessmentLabel: CorporateActionAssessmentLabel;
  riskNotes: string[];
  isDemo: true;
}

export interface OfficialDividendItem {
  id: string;
  eventId: string;
  ticker: string;
  companyName: string;
  dividendPerShareIdr: number;
  estimatedYieldPct: number;
  announcementDate: string;
  cumDate: string;
  exDate: string;
  recordingDate: string;
  paymentDate: string;
  sourceLabel: string;
  revisionStatus: 'TETAP' | 'REVISI' | 'BARU';
  assessmentLabel: CorporateActionAssessmentLabel;
  riskNotes: string[];
  isDemo: true;
}

export interface CorporateNotificationItem {
  id: string;
  category: NotificationCategory;
  categoryLabel: string;
  ticker: string;
  relatedEventId: string;
  title: string;
  message: string;
  createdAt: string;
  isRead: boolean;
  isDemo: true;
}

export interface DrawingAnchorPoint {
  timestamp: number;
  value: number;
  dataIndex?: number;
}

export interface SavedChartDrawing {
  id: string;
  ticker: string;
  toolType: DrawingToolType;
  points: DrawingAnchorPoint[];
  label: string;
  color: string;
  createdAt: string;
  updatedAt: string;
}

export interface StockNote {
  ticker: string;
  content: string;
  updatedAt: string;
}

export interface WatchlistEntry {
  ticker: string;
  addedAt: string;
}

export interface UserPreferences {
  compactMode: boolean;
  showMa20ByDefault: boolean;
  showMa50ByDefault: boolean;
  showVolumeByDefault: boolean;
  showRsiByDefault: boolean;
  showStochasticByDefault: boolean;
  defaultPlannerScenario: TradeScenarioType;
  showTradeOverlaysByDefault: boolean;
  updatedAt: string;
}

export type MembershipState =
  | 'OWNER_ACTIVE'
  | 'FREE'
  | 'TRIAL_ACTIVE'
  | 'TRIAL_EXPIRED'
  | 'VIP_ACTIVE'
  | 'VIP_EXPIRED'
  | 'SUSPENDED'
  | 'DISABLED'
  | 'MEMBERSHIP_UNAVAILABLE';

export type MembershipSource = 'TRIAL' | 'PURCHASE' | 'VOUCHER' | 'ADMIN_GRANT';

export interface MembershipEntitlement {
  userId: string;
  trialStartAt: string | null;
  trialExpiresAt: string | null;
  vipStartAt: string | null;
  vipExpiresAt: string | null;
  source: MembershipSource;
  sourceReference: string | null;
  entitlementVersion: number;
  updatedAt: string;
}

export type MembershipEventType =
  | 'TRIAL_STARTED'
  | 'VIP_ACTIVATED'
  | 'VIP_EXTENDED'
  | 'VIP_REVOKED'
  | 'VOUCHER_REDEEMED'
  | 'ADMIN_GRANTED'
  | 'ACCOUNT_SUSPENDED'
  | 'ACCOUNT_REACTIVATED';

export interface MembershipEvent {
  id: string;
  userId: string;
  eventType: MembershipEventType;
  source: MembershipSource;
  sourceReference: string | null;
  previousExpiration: string | null;
  newExpiration: string | null;
  actorId: string;
  reason: string | null;
  createdAt: string;
}

export type VipPlanDurationMonths = 1 | 3 | 6 | 12;

export interface VipPlan {
  id: string;
  name: string;
  durationMonths: VipPlanDurationMonths;
  priceIdr: number | null;
  active: boolean;
  revision: number;
  updatedAt: string;
}

export type CheckoutOrderStatus =
  | 'ORDER_CREATED'
  | 'AWAITING_PAYMENT'
  | 'PENDING_VERIFICATION'
  | 'PAID'
  | 'FAILED'
  | 'EXPIRED'
  | 'CANCELLED';

export type PaymentMethodType =
  | 'QRIS_DEMO'
  | 'VIRTUAL_ACCOUNT_DEMO'
  | 'EWALLET_DEMO';

export interface MembershipOrder {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  planId: string;
  planNameSnapshot: string;
  durationMonthsSnapshot: VipPlanDurationMonths;
  pricingRevisionSnapshot: number;
  priceSnapshotIdr: number;
  appliedVoucherCode: string | null;
  appliedVoucherId: string | null;
  discountSnapshotIdr: number;
  payableAmountIdr: number;
  status: CheckoutOrderStatus;
  paymentMethod: PaymentMethodType;
  paymentProvider: string;
  providerReference: string;
  entitlementActivated: boolean;
  entitlementEventId: string | null;
  createdAt: string;
  expiresAt: string;
  paidAt: string | null;
  updatedAt: string;
}

export type VoucherType = 'DISCOUNT' | 'FREE_VIP';
export type DiscountType = 'FIXED_IDR' | 'PERCENTAGE';

export interface Voucher {
  id: string;
  code: string;
  description: string;
  voucherType: VoucherType;
  discountType: DiscountType | null;
  discountValue: number | null;
  durationMonths: VipPlanDurationMonths | null;
  eligiblePlanIds: string[];
  eligibleUserEmail: string | null;
  startsAt: string;
  expiresAt: string;
  usageLimit: number | null;
  perUserLimit: number;
  usageCount: number;
  active: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface VoucherRedemption {
  id: string;
  voucherId: string;
  voucherCode: string;
  voucherType: VoucherType;
  userId: string;
  userEmail: string;
  orderId: string | null;
  membershipEventId: string | null;
  discountAmountIdr: number | null;
  durationMonthsGranted: VipPlanDurationMonths | null;
  redeemedAt: string;
}

export type AdminAuditActionType =
  | 'VIP_GRANTED'
  | 'VIP_EXTENDED'
  | 'VIP_REVOKED'
  | 'PRICING_UPDATED'
  | 'VOUCHER_CREATED'
  | 'VOUCHER_UPDATED'
  | 'VOUCHER_DISABLED'
  | 'FREE_VIP_VOUCHER_REDEEMED'
  | 'ACCOUNT_SUSPENDED'
  | 'ACCOUNT_REACTIVATED';

export interface AdminAuditLogEntry {
  id: string;
  actionType: AdminAuditActionType;
  adminUserId: string;
  adminEmail: string;
  targetType: 'USER' | 'VIP_PLAN' | 'VOUCHER' | 'ORDER';
  targetId: string;
  targetLabel: string;
  beforeSummary: string | null;
  afterSummary: string | null;
  reason: string | null;
  result: 'SUCCESS' | 'REJECTED';
  createdAt: string;
  isSimulatedDemo: true;
}

export interface ManagedUserRecord {
  profile: DemoUser;
  entitlement: MembershipEntitlement;
  derivedState: MembershipState;
  orders: MembershipOrder[];
  events: MembershipEvent[];
}

export interface HqOverviewMetrics {
  totalUsers: number;
  activeTrials: number;
  expiredTrials: number;
  activeVipMembers: number;
  expiredVipMembers: number;
  suspendedUsers: number;
  paidVipPurchases: number;
  activeVouchers: number;
  recentActions: AdminAuditLogEntry[];
  recentEvents: MembershipEvent[];
  isDemo: true;
}

export type VoucherValidationResult =
  | {
      valid: true;
      voucher: Voucher;
      kind: 'DISCOUNT';
      discountAmountIdr: number;
      finalPayableIdr: number;
      message: string;
    }
  | {
      valid: true;
      voucher: Voucher;
      kind: 'FREE_VIP';
      durationMonths: VipPlanDurationMonths;
      projectedVipExpiresAt: string;
      message: string;
    }
  | {
      valid: false;
      reasonCode:
        | 'NOT_FOUND'
        | 'EXPIRED'
        | 'DISABLED'
        | 'NOT_STARTED'
        | 'INELIGIBLE_PLAN'
        | 'USAGE_LIMIT_REACHED'
        | 'ALREADY_USED_BY_USER'
        | 'INELIGIBLE_ACCOUNT'
        | 'SERVICE_UNAVAILABLE';
      message: string;
    };
