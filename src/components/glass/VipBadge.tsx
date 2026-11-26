import { Crown } from 'lucide-react';
import { cn } from '../../lib/formatters';

export function VipBadge({
  size = 'sm',
  className,
}: {
  size?: 'xs' | 'sm';
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border border-[#C69C43]/50 bg-gradient-to-r from-[#FAF1DA] via-[#F2E0B2] to-[#E9CE8B] font-semibold tracking-wide text-[#6B4A10] shadow-[0_1px_6px_rgba(198,156,67,0.22)] whitespace-nowrap shrink-0',
        size === 'xs' ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-0.5 text-[11px]',
        className
      )}
    >
      <Crown
        className={cn(size === 'xs' ? 'h-3 w-3' : 'h-3.5 w-3.5', 'text-[#9B7018]')}
        aria-hidden="true"
      />
      <span>VIP</span>
    </span>
  );
}
