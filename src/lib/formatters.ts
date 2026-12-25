export type WeightUnit = 'kg' | 'quintal' | 'ton';
export type DatePreset = 'today' | 'yesterday' | 'this_week' | 'this_month' | 'financial_year' | 'custom';

export function formatINR(value: number | string | null | undefined, compact = false): string {
  const num = Number(value || 0);
  if (compact) {
    const abs = Math.abs(num);
    const sign = num < 0 ? '-' : '';
    if (abs >= 10000000) return `${sign}₹${(abs / 10000000).toFixed(2)} Cr`;
    if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(2)} L`;
    if (abs >= 1000) return `${sign}₹${(abs / 1000).toFixed(1)} K`;
  }
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
    minimumFractionDigits: 0,
  }).format(num);
}

export function convertFromQuintal(qtyQtl: number | string | null | undefined, unit: WeightUnit): number {
  const q = Number(qtyQtl || 0);
  if (unit === 'kg') return q * 100;
  if (unit === 'ton') return q / 10;
  return q;
}

export function convertToKg(qty: number, unit: WeightUnit): number {
  if (unit === 'quintal') return qty * 100;
  if (unit === 'ton') return qty * 1000;
  return qty;
}

export function formatWeight(qtyQtl: number | string | null | undefined, unit: WeightUnit = 'quintal'): string {
  const converted = convertFromQuintal(qtyQtl, unit);
  const label = unit === 'kg' ? 'KG' : unit === 'ton' ? 'MT' : 'Qtl';
  return `${converted.toLocaleString('en-IN', { maximumFractionDigits: unit === 'ton' ? 2 : 1 })} ${label}`;
}

export function formatDate(dateStr: string | null | undefined): string {
  if (!dateStr) return '-';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function todayISO(): string {
  return new Date().toISOString().split('T')[0];
}

export function getDateRangeForPreset(preset: DatePreset, customStart?: string, customEnd?: string): { start: string; end: string } {
  const now = new Date();
  const fmt = (d: Date) => d.toISOString().split('T')[0];

  if (preset === 'today') {
    const t = fmt(now);
    return { start: t, end: t };
  }
  if (preset === 'yesterday') {
    const y = new Date(now);
    y.setDate(y.getDate() - 1);
    const ys = fmt(y);
    return { start: ys, end: ys };
  }
  if (preset === 'this_week') {
    const s = new Date(now);
    const day = s.getDay();
    s.setDate(s.getDate() - (day === 0 ? 6 : day - 1));
    return { start: fmt(s), end: fmt(now) };
  }
  if (preset === 'this_month') {
    const s = new Date(now.getFullYear(), now.getMonth(), 1);
    return { start: fmt(s), end: fmt(now) };
  }
  if (preset === 'financial_year') {
    const fyStartYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
    return { start: `${fyStartYear}-04-01`, end: fmt(now) };
  }
  return {
    start: customStart || fmt(new Date(now.getFullYear(), now.getMonth(), 1)),
    end: customEnd || fmt(now),
  };
}
