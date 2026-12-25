import { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

interface StatCardProps {
  title: string;
  value: string;
  subtitle?: string;
  icon: LucideIcon;
  tone?: 'emerald' | 'amber' | 'sky' | 'rose' | 'violet' | 'slate';
}

const toneStyles = {
  emerald: {
    bg: 'bg-emerald-50 border-emerald-100/80',
    icon: 'bg-emerald-600 text-white shadow-emerald-600/20',
    accent: 'text-emerald-700',
  },
  amber: {
    bg: 'bg-amber-50 border-amber-100/80',
    icon: 'bg-amber-500 text-slate-950 shadow-amber-500/20',
    accent: 'text-amber-700',
  },
  sky: {
    bg: 'bg-sky-50 border-sky-100/80',
    icon: 'bg-sky-600 text-white shadow-sky-600/20',
    accent: 'text-sky-700',
  },
  rose: {
    bg: 'bg-rose-50 border-rose-100/80',
    icon: 'bg-rose-600 text-white shadow-rose-600/20',
    accent: 'text-rose-700',
  },
  violet: {
    bg: 'bg-violet-50 border-violet-100/80',
    icon: 'bg-violet-600 text-white shadow-violet-600/20',
    accent: 'text-violet-700',
  },
  slate: {
    bg: 'bg-slate-50 border-slate-200/80',
    icon: 'bg-slate-800 text-white shadow-slate-800/20',
    accent: 'text-slate-700',
  },
};

export function StatCard({ title, value, subtitle, icon: Icon, tone = 'emerald' }: StatCardProps) {
  const st = toneStyles[tone];
  return (
    <div className="erp-card p-4 flex items-start justify-between gap-3 relative overflow-hidden">
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-muted-foreground truncate">{title}</p>
        <p className="text-xl sm:text-2xl font-bold text-slate-900 mt-1.5 tracking-tight truncate">{value}</p>
        {subtitle && <p className={cn('text-[11px] font-medium mt-1 truncate', st.accent)}>{subtitle}</p>}
      </div>
      <div className={cn('h-10 w-10 rounded-xl flex items-center justify-center shrink-0 shadow-md', st.icon)}>
        <Icon className="h-5 w-5" />
      </div>
    </div>
  );
}
