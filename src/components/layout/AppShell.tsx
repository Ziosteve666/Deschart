import React from 'react';
import { AppNavbar } from './AppNavbar';

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col">
      <AppNavbar />
      <main className="flex-1 mx-auto w-full max-w-7xl px-3 py-5 sm:px-6 sm:py-7">
        {children}
      </main>
    </div>
  );
}
