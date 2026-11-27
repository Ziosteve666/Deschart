/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AdminRoute } from './components/layout/AdminRoute';
import { AppShell } from './components/layout/AppShell';
import { MemberAccessRoute } from './components/layout/MemberAccessRoute';
import { ProtectedRoute } from './components/layout/ProtectedRoute';
import { AuthProvider, useAuth } from './context/AuthContext';
import { MembershipProvider } from './context/MembershipContext';
import { PreferencesProvider } from './context/PreferencesContext';
import { ScanProvider } from './context/ScanContext';
import { b4Enabled } from './services/b4/client';
import { WatchlistProvider } from './context/WatchlistContext';
import { AccountPage } from './features/account/AccountPage';
import { OfficialCorporateActions } from './features/corporate-actions/OfficialCorporateActions';
import { CorporateActionsPage } from './features/corporate-actions/CorporateActionsPage';
import { HeadquarterPage } from './features/headquarter/HeadquarterPage';
import { HomePage } from './features/home/HomePage';
import { CheckoutPage } from './features/membership/CheckoutPage';
import { MembershipPage } from './features/membership/MembershipPage';
import { ForgotPasswordPage } from './features/public/ForgotPasswordPage';
import { LandingPage } from './features/public/LandingPage';
import { LoginPage } from './features/public/LoginPage';
import { ResetPasswordPage } from './features/public/ResetPasswordPage';
import { SignupPage } from './features/public/SignupPage';
import { ScreenerPage } from './features/screener/ScreenerPage';
import { WatchlistPage } from './features/watchlist/WatchlistPage';

const StockProfilePage = lazy(() =>
  import('./features/stocks/StockProfilePage').then((m) => ({
    default: m.StockProfilePage,
  }))
);

const LiveHeadquarter = lazy(() => import('./features/headquarter/LiveHeadquarter').then(module => ({ default: module.LiveHeadquarter })));
const LiveMembership = lazy(() => import('./features/membership/LiveMembership').then(module => ({ default: module.LiveMembership })));
const LiveCheckout = lazy(() => import('./features/membership/LiveCheckout').then(module => ({ default: module.LiveCheckout })));
const loadingWorkspace = <p role="status" className="glass-panel rounded-2xl p-5 text-sm text-[#355674]">Memuat halaman…</p>;

function ProtectedWorkspace({ children }: { children: React.ReactNode }) {
  return (
    <ProtectedRoute>
      <AppShell>{children}</AppShell>
    </ProtectedRoute>
  );
}

function ProtectedMemberResearch({ children }: { children: React.ReactNode }) {
  return (
    <ProtectedWorkspace>
      <MemberAccessRoute>{children}</MemberAccessRoute>
    </ProtectedWorkspace>
  );
}

function ResearchProviders({ children }: { children: React.ReactNode }) {
  const { session, isAuthenticated } = useAuth();
  const account = b4Enabled && isAuthenticated ? session?.user.id : undefined;
  return (
    <PreferencesProvider key={account ?? 'guest'}>
      <WatchlistProvider>
        <ScanProvider>{children}</ScanProvider>
      </WatchlistProvider>
    </PreferencesProvider>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <MembershipProvider>
          <ResearchProviders>
                <Routes>
                  {/* Public Routes */}
                  <Route path="/" element={<LandingPage />} />
                  <Route path="/login" element={<LoginPage />} />
                  <Route path="/signup" element={<SignupPage />} />
                  <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                  <Route path="/reset-password" element={<ResetPasswordPage />} />

                  {/* Protected Stock Research Workspace Routes (Require Active Trial or VIP) */}
                  <Route
                    path="/home"
                    element={
                      <ProtectedMemberResearch>
                        <HomePage />
                      </ProtectedMemberResearch>
                    }
                  />
                  <Route
                    path="/screener"
                    element={
                      <ProtectedMemberResearch>
                        <ScreenerPage />
                      </ProtectedMemberResearch>
                    }
                  />
                  <Route
                    path="/corporate-actions"
                    element={
                      <ProtectedMemberResearch>
                        {b4Enabled ? <OfficialCorporateActions /> : <CorporateActionsPage />}
                      </ProtectedMemberResearch>
                    }
                  />
                  <Route
                    path="/watchlist"
                    element={
                      <ProtectedMemberResearch>
                        <WatchlistPage />
                      </ProtectedMemberResearch>
                    }
                  />
                  <Route
                    path="/stocks/:ticker"
                    element={
                      <ProtectedMemberResearch>
                        <Suspense
                          fallback={
                            <div className="rounded-2xl glass-panel p-8 text-center text-sm text-[#617287]">
                              Memuat grafik dan profil saham...
                            </div>
                          }
                        >
                          <StockProfilePage />
                        </Suspense>
                      </ProtectedMemberResearch>
                    }
                  />

                  {/* Authenticated Account & Membership Routes (Accessible even if Trial/VIP Expired) */}
                  <Route
                    path="/account"
                    element={
                      <ProtectedWorkspace>
                        <AccountPage />
                      </ProtectedWorkspace>
                    }
                  />
                  <Route
                    path="/membership"
                    element={
                      <ProtectedWorkspace>
                        {b4Enabled ? <Suspense fallback={loadingWorkspace}><LiveMembership /></Suspense> : <MembershipPage />}
                      </ProtectedWorkspace>
                    }
                  />
                  <Route
                    path="/membership/checkout"
                    element={
                      <ProtectedWorkspace>
                        {b4Enabled ? <Suspense fallback={loadingWorkspace}><LiveCheckout /></Suspense> : <CheckoutPage />}
                      </ProtectedWorkspace>
                    }
                  />

                  {/* Developer Admin Protected Route */}
                  <Route
                    path="/headquarter"
                    element={
                      <ProtectedWorkspace>
                        <AdminRoute>
                          {b4Enabled ? <Suspense fallback={loadingWorkspace}><LiveHeadquarter /></Suspense> : <HeadquarterPage />}
                        </AdminRoute>
                      </ProtectedWorkspace>
                    }
                  />

                  {/* Fallback */}
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
          </ResearchProviders>
        </MembershipProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
