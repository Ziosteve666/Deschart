import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  ChevronDown,
  Crown,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
  UserRound,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useAuth } from '../../context/AuthContext';
import { useMembership } from '../../context/MembershipContext';
import { cn, formatDateTimeWib } from '../../lib/formatters';
import {
  formatCompactNavbarStatus,
  formatRemainingDurationId,
} from '../../lib/membership';
import { VipBadge } from '../glass/VipBadge';

const NAV_ITEMS = [
  { to: '/home', label: 'Home' },
  { to: '/screener', label: 'Screener' },
  { to: '/corporate-actions', label: 'Corporate Action' },
  { to: '/watchlist', label: 'Watchlist' },
];

export function AppNavbar() {
  const { session, logout } = useAuth();
  const {
    profile,
    entitlement,
    membershipState,
    isVipActive,
    isDeveloperAdmin,
  } = useMembership();
  const navigate = useNavigate();
  const location = useLocation();
  const [accountOpen, setAccountOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setAccountOpen(false);
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setAccountOpen(false);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setAccountOpen(false);
        setMobileOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, []);

  const [logoutError, setLogoutError] = useState('');
  const handleLogout = async () => {
    setAccountOpen(false);
    setMobileOpen(false);
    setLogoutError('');
    try {
      await logout();
      navigate('/', { replace: true });
    } catch (err) {
      setLogoutError(err instanceof Error ? err.message : 'Belum berhasil keluar.');
    }
  };

  const isAccountActive =
    location.pathname.startsWith('/account') ||
    location.pathname.startsWith('/membership') ||
    location.pathname.startsWith('/headquarter');

  const compactStatusLabel = formatCompactNavbarStatus(
    membershipState,
    entitlement
  );

  const dropdownStatusDetail = (() => {
    switch (membershipState) {
      case 'OWNER_ACTIVE':
        return 'Akses Riset Pemilik';
      case 'VIP_ACTIVE':
        return `VIP aktif · Berakhir ${formatDateTimeWib(entitlement?.vipExpiresAt ?? '')}`;
      case 'TRIAL_ACTIVE':
        return `Free Trial · ${formatRemainingDurationId(entitlement?.trialExpiresAt ?? null)}`;
      case 'FREE':
        return 'Free';
      case 'TRIAL_EXPIRED':
        return 'Masa Trial Berakhir';
      case 'VIP_EXPIRED':
        return 'VIP Berakhir';
      case 'SUSPENDED':
        return 'Akun Ditangguhkan';
      case 'DISABLED':
        return 'Akun Dinonaktifkan';
      case 'MEMBERSHIP_UNAVAILABLE':
        return 'Status Tidak Tersedia';
    }
  })();

  const displayName = profile?.name ?? session?.user.name ?? 'Investor Demo';
  const displayEmail = profile?.email ?? session?.user.email ?? 'demo@deschart.id';

  return (
    <header className="sticky top-0 z-40 px-3 pt-3 sm:px-6 sm:pt-4">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 rounded-2xl glass-nav px-4 py-2.5 sm:px-6">
        {/* Zone 1: Single text element wordmark */}
        <Link
          to="/home"
          className="text-xl font-bold tracking-tight text-[#223042] whitespace-nowrap shrink-0"
        >
          deschart.
        </Link>

        {/* Zone 2: Desktop primary navigation (unchanged) */}
        <nav
          aria-label="Navigasi utama"
          className="hidden md:flex items-center gap-1"
        >
          {NAV_ITEMS.map((item) => {
            const active =
              location.pathname === item.to ||
              location.pathname.startsWith(`${item.to}/`);
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={cn(
                  'relative rounded-xl px-3.5 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0',
                  active
                    ? 'text-[#223042]'
                    : 'text-[#617287] hover:text-[#223042]'
                )}
              >
                {active && (
                  <motion.span
                    layoutId="deschart-nav-indicator"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-xl bg-white/75 border border-white/80 shadow-xs"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10">{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        {/* Zone 3: Compact membership indicator + Account dropdown (desktop) + Mobile trigger */}
        <div className="flex items-center gap-2 shrink-0">
          {isVipActive ? (
            <VipBadge size="xs" className="hidden sm:inline-flex" />
          ) : (
            <span
              className={cn(
                'hidden sm:inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap shrink-0',
                membershipState === 'TRIAL_ACTIVE'
                  ? 'border-[#4A7296]/25 bg-[#DCE9F5]/65 text-[#355674]'
                  : 'border-[#C85D68]/30 bg-[#C85D68]/10 text-[#9B3B45]'
              )}
            >
              {compactStatusLabel}
            </span>
          )}

          <div className="relative hidden md:block" ref={menuRef}>
            <button
              type="button"
              onClick={() => setAccountOpen((o) => !o)}
              aria-expanded={accountOpen}
              aria-haspopup="menu"
              className={cn(
                'inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0',
                isAccountActive || accountOpen
                  ? 'bg-white/80 text-[#223042] border border-white/80 shadow-xs'
                  : 'text-[#355674] hover:bg-white/55 hover:text-[#223042]'
              )}
            >
              <UserRound className="h-4 w-4 text-[#4A7296]" aria-hidden="true" />
              <span>Account</span>
              <ChevronDown
                className={cn(
                  'h-3.5 w-3.5 transition-transform duration-150',
                  accountOpen && 'rotate-180'
                )}
                aria-hidden="true"
              />
            </button>

            {accountOpen && (
              <div
                role="menu"
                aria-label="Menu Akun"
                className="absolute right-0 mt-2 w-72 rounded-2xl glass-popover p-2"
              >
                <div className="border-b border-[#C8D8E8]/60 px-3 py-2.5 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-sm font-semibold text-[#223042]">
                      {displayName}
                    </p>
                    {isVipActive && <VipBadge size="xs" />}
                  </div>
                  <p className="truncate text-xs text-[#617287]">{displayEmail}</p>
                  <p className="text-[11px] font-medium text-[#355674] tabular-nums">
                    {dropdownStatusDetail}
                  </p>
                </div>

                <div className="mt-1 space-y-0.5">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setAccountOpen(false);
                      navigate('/account?section=profile');
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-[#223042] transition-colors hover:bg-[#DCE9F5]/75"
                  >
                    <UserRound className="h-4 w-4 text-[#4A7296]" aria-hidden="true" />
                    <span>Profile</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setAccountOpen(false);
                      navigate('/membership');
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm text-[#223042] transition-colors hover:bg-[#DCE9F5]/75"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Crown className="h-4 w-4 text-[#9B7018]" aria-hidden="true" />
                      <span>VIP Membership</span>
                    </span>
                    {!isVipActive && (
                      <span className="text-[11px] font-semibold text-[#4A7296]">
                        Paket
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setAccountOpen(false);
                      navigate('/account?section=settings');
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-[#223042] transition-colors hover:bg-[#DCE9F5]/75"
                  >
                    <Settings className="h-4 w-4 text-[#4A7296]" aria-hidden="true" />
                    <span>Settings</span>
                  </button>

                  {isDeveloperAdmin && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountOpen(false);
                        navigate('/headquarter');
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm font-medium text-[#223042] transition-colors hover:bg-[#DCE9F5]/75"
                    >
                      <span className="inline-flex items-center gap-2.5">
                        <ShieldCheck
                          className="h-4 w-4 text-[#355674]"
                          aria-hidden="true"
                        />
                        <span>Headquarter</span>
                      </span>
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-[#617287]">
                        Admin
                      </span>
                    </button>
                  )}

                  <div className="my-1 border-t border-[#C8D8E8]/50" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleLogout}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-medium text-[#C85D68] transition-colors hover:bg-[#C85D68]/10"
                  >
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    <span>Logout</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileOpen((o) => !o)}
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-[#223042] hover:bg-white/60 md:hidden"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile navigation sheet */}
      {mobileOpen && (
        <div className="mx-auto mt-2 max-w-7xl rounded-2xl glass-popover p-3 md:hidden">
          <nav aria-label="Navigasi seluler" className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const active =
                location.pathname === item.to ||
                location.pathname.startsWith(`${item.to}/`);
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={cn(
                    'flex min-h-[44px] items-center rounded-xl px-3.5 text-sm font-medium transition-colors',
                    active
                      ? 'bg-[#DCE9F5]/90 text-[#223042] font-semibold'
                      : 'text-[#355674] hover:bg-white/60'
                  )}
                >
                  {item.label}
                </NavLink>
              );
            })}
            <NavLink
              to="/membership"
              className={cn(
                'flex min-h-[44px] items-center justify-between rounded-xl px-3.5 text-sm font-medium transition-colors',
                location.pathname.startsWith('/membership')
                  ? 'bg-[#DCE9F5]/90 text-[#223042] font-semibold'
                  : 'text-[#355674] hover:bg-white/60'
              )}
            >
              <span className="inline-flex items-center gap-2">
                <Crown className="h-4 w-4 text-[#9B7018]" aria-hidden="true" />
                <span>VIP Membership</span>
              </span>
              {isVipActive && <VipBadge size="xs" />}
            </NavLink>
            <NavLink
              to="/account"
              className={cn(
                'flex min-h-[44px] items-center rounded-xl px-3.5 text-sm font-medium transition-colors',
                location.pathname.startsWith('/account')
                  ? 'bg-[#DCE9F5]/90 text-[#223042] font-semibold'
                  : 'text-[#355674] hover:bg-white/60'
              )}
            >
              Profile &amp; Settings
            </NavLink>
            {isDeveloperAdmin && (
              <NavLink
                to="/headquarter"
                className={cn(
                  'flex min-h-[44px] items-center gap-2 rounded-xl px-3.5 text-sm font-medium transition-colors',
                  location.pathname.startsWith('/headquarter')
                    ? 'bg-[#DCE9F5]/90 text-[#223042] font-semibold'
                    : 'text-[#355674] hover:bg-white/60'
                )}
              >
                <ShieldCheck className="h-4 w-4 text-[#355674]" aria-hidden="true" />
                <span>Headquarter</span>
              </NavLink>
            )}
            <div className="my-2 border-t border-[#C8D8E8]/60" />
            <div className="flex items-center justify-between gap-2 px-3 py-1.5">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <p className="truncate text-sm font-semibold text-[#223042]">
                    {displayName}
                  </p>
                  {isVipActive && <VipBadge size="xs" />}
                </div>
                <p className="truncate text-xs text-[#617287]">{displayEmail}</p>
                <p className="mt-0.5 text-[11px] font-medium text-[#355674]">
                  {dropdownStatusDetail}
                </p>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-[#C85D68] hover:bg-[#C85D68]/10 whitespace-nowrap shrink-0"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>Logout</span>
              </button>
            </div>
          </nav>
        </div>
      )}
      {logoutError && <p role="alert" className="mx-auto mt-2 max-w-7xl text-sm text-[#9B3B45]">{logoutError}</p>}
    </header>
  );
}
