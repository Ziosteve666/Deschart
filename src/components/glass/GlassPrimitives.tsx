import React from 'react';
import { AlertTriangle, Info } from 'lucide-react';
import { cn } from '../../lib/formatters';

export function GlassPanel({
  children,
  className,
  strong = false,
  crisp = false,
}: {
  children: React.ReactNode;
  className?: string;
  strong?: boolean;
  crisp?: boolean;
}) {
  return (
    <div
      className={cn(
        'rounded-2xl',
        crisp ? 'arctic-crisp-surface' : strong ? 'glass-panel-strong' : 'glass-panel',
        className
      )}
    >
      {children}
    </div>
  );
}

export function DemoBadge({
  label = 'DATA DEMO',
  className,
}: {
  label?: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md border border-[#4A7296]/25 bg-[#DCE9F5]/80 px-2 py-0.5 text-[11px] font-semibold tracking-wide text-[#355674] whitespace-nowrap shrink-0',
        className
      )}
    >
      {label}
    </span>
  );
}

export function FinalityTag({
  finality,
  className,
}: {
  finality: 'FINAL_EOD' | 'INTRADAY_PREVIEW';
  className?: string;
}) {
  const isIntraday = finality === 'INTRADAY_PREVIEW';
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap shrink-0',
        isIntraday
          ? 'border-[#D5A04A]/40 bg-[#D5A04A]/15 text-[#8A6118]'
          : 'border-[#4A7296]/25 bg-[#DCE9F5]/70 text-[#355674]',
        className
      )}
    >
      {isIntraday ? 'INTRADAY PREVIEW' : 'FINAL EOD'}
    </span>
  );
}

export function RiskDisclaimerBox({
  title = 'Catatan Risiko & Batasan Simulasi',
  children,
  variant = 'info',
  className,
}: {
  title?: string;
  children: React.ReactNode;
  variant?: 'info' | 'warning' | 'danger';
  className?: string;
}) {
  const styles =
    variant === 'danger'
      ? 'border-[#C85D68]/35 bg-[#C85D68]/10 text-[#6F262E]'
      : variant === 'warning'
        ? 'border-[#D5A04A]/40 bg-[#D5A04A]/12 text-[#6D4B12]'
        : 'border-[#4A7296]/25 bg-[#DCE9F5]/65 text-[#223042]';

  const Icon = variant === 'info' ? Info : AlertTriangle;

  return (
    <div
      role={variant === 'danger' ? 'alert' : 'note'}
      className={cn('rounded-xl border px-4 py-3 text-sm leading-relaxed', styles, className)}
    >
      <div className="flex items-start gap-2.5">
        <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <div className="min-w-0">
          <p className="font-semibold text-[#223042]">{title}</p>
          <div className="mt-1 text-[#355674]">{children}</div>
        </div>
      </div>
    </div>
  );
}

export function TableSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-3 p-4" aria-label="Memuat data...">
      {Array.from({ length: rows }).map((_, idx) => (
        <div
          key={idx}
          className="flex items-center justify-between gap-4 rounded-xl border border-white/50 bg-white/40 px-4 py-3"
        >
          <div className="flex items-center gap-3">
            <div className="skeleton-shimmer h-5 w-14 rounded-md" />
            <div className="skeleton-shimmer h-4 w-36 rounded-md" />
          </div>
          <div className="hidden sm:flex items-center gap-3">
            <div className="skeleton-shimmer h-4 w-20 rounded-md" />
            <div className="skeleton-shimmer h-4 w-16 rounded-md" />
          </div>
          <div className="skeleton-shimmer h-8 w-24 rounded-lg" />
        </div>
      ))}
    </div>
  );
}
