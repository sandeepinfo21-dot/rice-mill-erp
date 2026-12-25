import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize transition-colors',
  {
    variants: {
      variant: {
        default: 'bg-emerald-100 text-emerald-800',
        amber: 'bg-amber-100 text-amber-800',
        blue: 'bg-sky-100 text-sky-800',
        red: 'bg-rose-100 text-rose-800',
        slate: 'bg-slate-100 text-slate-700',
        purple: 'bg-violet-100 text-violet-800',
      },
    },
    defaultVariants: {
      variant: 'slate',
    },
  }
);

export function Badge({
  className,
  variant,
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export function StatusBadge({ status }: { status?: string | null }) {
  const s = (status || 'pending').toLowerCase();
  let variant: 'default' | 'amber' | 'blue' | 'red' | 'slate' | 'purple' = 'slate';
  if (['completed', 'paid', 'active', 'approved', 'operational', 'present', 'received', 'posted'].includes(s)) variant = 'default';
  else if (['pending', 'first_weight', 'in_progress', 'maintenance', 'half_day', 'ordered', 'draft'].includes(s)) variant = 'amber';
  else if (['linked', 'confirmed', 'processed'].includes(s)) variant = 'blue';
  else if (['cancelled', 'rejected', 'breakdown', 'absent', 'overdue', 'depleted'].includes(s)) variant = 'red';
  return <Badge variant={variant}>{s.replace(/_/g, ' ')}</Badge>;
}
