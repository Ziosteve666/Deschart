import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { cn } from '../../lib/formatters';

export function PublicHeader() {
  const { isAuthenticated } = useAuth();
  const location = useLocation();

  return (
    <header className="sticky top-0 z-40 px-4 pt-4 sm:px-6">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 rounded-2xl glass-nav px-3 sm:gap-6 sm:px-5 py-3">
        <Link
          to="/"
          className="text-xl font-bold tracking-tight text-[#223042] whitespace-nowrap shrink-0"
        >
          deschart.
        </Link>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {isAuthenticated ? (
            <Link
              to="/home"
              className="rounded-xl bg-[#4A7296] px-3 py-2 sm:px-4 text-sm font-semibold text-white transition-colors hover:bg-[#355674] whitespace-nowrap shrink-0"
            >
              Buka Workspace
            </Link>
          ) : (
            <>
              <Link
                to="/login"
                className={cn(
                  'rounded-xl px-3 py-2 sm:px-4 text-sm font-semibold transition-colors whitespace-nowrap shrink-0',
                  location.pathname === '/login'
                    ? 'bg-[#DCE9F5] text-[#223042]'
                    : 'text-[#355674] hover:bg-white/60 hover:text-[#223042]'
                )}
              >
                Masuk
              </Link>
              <Link
                to="/signup"
                className="rounded-xl bg-[#4A7296] px-3 py-2 sm:px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#355674] whitespace-nowrap shrink-0"
              >
                Buat Akun
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
