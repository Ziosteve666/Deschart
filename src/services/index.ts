import {
  demoAdminHeadquarterService,
  demoAuthService,
  demoChartDrawingRepository,
  demoCheckoutService,
  demoCorporateActionService,
  demoDividendWatchService,
  demoIndicatorService,
  demoMarketDataService,
  demoMembershipService,
  demoNotesRepository,
  demoNotificationService,
  demoPreferencesRepository,
  demoPricingService,
  demoScanService,
  demoScreenerService,
  demoStockAnalysisService,
  demoTickerUniverseService,
  demoTradePlannerService,
  demoVoucherService,
  demoWatchlistRepository,
} from './demo/demoServices';

/**
 * Service Registry (Frontend Prototype)
 *
 * All interfaces below are currently bound to deterministic DEMO adapters.
 * Future Python (Zio-Quant) and Supabase integrations only need to swap the
 * adapter exports here without rewriting UI components.
 */
export const services = {
  auth: demoAuthService,
  membership: demoMembershipService,
  pricing: demoPricingService,
  checkout: demoCheckoutService,
  vouchers: demoVoucherService,
  adminHeadquarter: demoAdminHeadquarterService,
  tickerUniverse: demoTickerUniverseService,
  marketData: demoMarketDataService,
  indicators: demoIndicatorService,
  stockAnalysis: demoStockAnalysisService,
  tradePlanner: demoTradePlannerService,
  screener: demoScreenerService,
  scan: demoScanService,
  corporateActions: demoCorporateActionService,
  dividendWatch: demoDividendWatchService,
  notifications: demoNotificationService,
  watchlist: demoWatchlistRepository,
  drawings: demoChartDrawingRepository,
  notes: demoNotesRepository,
  preferences: demoPreferencesRepository,
};
