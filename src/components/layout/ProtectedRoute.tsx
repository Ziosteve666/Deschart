import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

export function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, loading, recovering } = useAuth();
  const location = useLocation();

  if (loading) return <p role="status" className="p-6 text-sm">Memeriksa sesi...</p>;
  if (recovering) return <Navigate to="/reset-password" replace />;

  if (!isAuthenticated) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    );
  }

  return <>{children}</>;
}
