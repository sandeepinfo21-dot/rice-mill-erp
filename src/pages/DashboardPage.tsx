import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ShoppingBasket, Warehouse, Factory, Package, Recycle, IndianRupee,
  TrendingUp, TrendingDown, Users, ReceiptText, AlertTriangle,
  Scale, Plus, ArrowUpRight, Wrench, Wheat,
} from 'lucide-react';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid,
  PieChart, Pie, Cell, Legend, AreaChart, Area,
} from 'recharts';
import { supabase } from '@/lib/supabase';
import { useAppStore } from '@/store/appStore';
import { DatePreset, formatINR, formatWeight, getDateRangeForPreset } from '@/lib/formatters';
import { StatCard } from '@/components/common/StatCard';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';

const RECOVERY_COLORS = ['#059669', '#d97706', '#0284c7', '#64748b', '#e11d48'];

export function DashboardPage() {
  const { weightUnit, t } = useAppStore();
  const navigate = useNavigate();

  const [preset, setPreset] = useState<DatePreset>('financial_year');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState<any>(null);
  const [recentSales, setRecentSales] = useState<any[]>([]);
  const [recentProduction, setRecentProduction] = useState<any[]>([]);
  const [upcomingService, setUpcomingService] = useState<any[]>([]);

  const loadDashboard = async () => {
    setLoading(true);
    const { start, end } = getDateRangeForPreset(preset, customStart, customEnd);
    const [dashRes, salesRes, prodRes, machRes] = await Promise.all([
      supabase.rpc('rpc_get_dashboard_summary', { p_start_date: start, p_end_date: end }),
      supabase
        .from('sales')
        .select('id, invoice_no, invoice_date, total_amount, balance_amount, status, customers(name)')
        .order('invoice_date', { ascending: false })
        .limit(5),
      supabase
        .from('production_batches')
        .select('id, batch_no, production_date, paddy_variety, total_input_qtl, total_output_qtl, rice_recovery_pct, status')
        .order('production_date', { ascending: false })
        .limit(5),
      supabase
        .from('machinery')
        .select('id, machine_code, name, next_service_date, status')
        .order('next_service_date', { ascending: true })
        .limit(4),
    ]);

    if (dashRes.data) setSummary(dashRes.data);
    if (salesRes.data) setRecentSales(salesRes.data);
    if (prodRes.data) setRecentProduction(prodRes.data);
    if (machRes.data) setUpcomingService(machRes.data);
    setLoading(false);
  };

  useEffect(() => {
    loadDashboard();
  }, [preset, customStart, customEnd]);

  const k = summary?.kpis || {};
  const trend = summary?.trend || [];
  const stockBreakdown = summary?.stock_breakdown || [];
  const recAvg = summary?.recovery_avg || { rice_pct: 65, broken_pct: 8, bran_pct: 5, husk_pct: 20, loss_pct: 2 };
  const lowStock = summary?.low_stock || [];

  const recoveryPie = [
    { name: 'Head Rice', value: Number(recAvg.rice_pct || 65) },
    { name: 'Broken Rice', value: Number(recAvg.broken_pct || 8) },
    { name: 'Rice Bran', value: Number(recAvg.bran_pct || 5) },
    { name: 'Paddy Husk', value: Number(recAvg.husk_pct || 20) },
    { name: 'Milling Loss', value: Number(recAvg.loss_pct || 2) },
  ];

  const presets: { id: DatePreset; label: string }[] = [
    { id: 'today', label: t('filter_today') },
    { id: 'yesterday', label: t('filter_yesterday') },
    { id: 'this_week', label: t('filter_this_week') },
    { id: 'this_month', label: t('filter_this_month') },
    { id: 'financial_year', label: t('filter_financial_year') },
    { id: 'custom', label: t('filter_custom') },
  ];

  return (
    <div className="space-y-6">
      {/* Header & Filters */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">{t('nav_dashboard')}</h1>
          <p className="text-sm text-muted-foreground">
            Live operational, inventory & financial overview for Sri Lakshmi Agro Rice Mill
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 bg-white p-1.5 rounded-xl border border-border shadow-sm">
          {presets.map((p) => (
            <button
              key={p.id}
              onClick={() => setPreset(p.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                preset === p.id
                  ? 'bg-emerald-700 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {preset === 'custom' && (
        <div className="flex flex-wrap items-center gap-3 bg-white p-3 rounded-xl border border-border">
          <Input type="date" value={customStart} onChange={(e) => setCustomStart(e.target.value)} className="w-44 h-9" />
          <span className="text-xs text-muted-foreground font-medium">to</span>
          <Input type="date" value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} className="w-44 h-9" />
        </div>
      )}

      {/* Quick Actions Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-emerald-900 via-emerald-800 to-teal-800 p-4 sm:p-5 text-white shadow-md flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-xl bg-amber-400 text-emerald-950 flex items-center justify-center shrink-0">
            <Wheat className="h-6 w-6" />
          </div>
          <div>
            <p className="font-bold text-base">{t('quickActions')}</p>
            <p className="text-xs text-emerald-100/80">Single-click entry for daily mill yard & dispatch operations</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="amber" size="sm" onClick={() => navigate('/procurement')}>
            <Plus className="h-4 w-4" /> {t('qa_newPurchase')}
          </Button>
          <Button variant="secondary" size="sm" onClick={() => navigate('/weighbridge')}>
            <Scale className="h-4 w-4" /> {t('qa_newWeigh')}
          </Button>
          <Button variant="secondary" size="sm" onClick={() => navigate('/production')}>
            <Factory className="h-4 w-4" /> {t('qa_newBatch')}
          </Button>
          <Button variant="secondary" size="sm" onClick={() => navigate('/sales')}>
            <ReceiptText className="h-4 w-4" /> {t('qa_newInvoice')}
          </Button>
        </div>
      </div>

      {/* KPI Grid - Financial Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title={t('kpi_total_sales')}
          value={formatINR(k.total_sales_amt, true)}
          subtitle={`Monthly: ${formatINR(k.monthly_revenue, true)}`}
          icon={IndianRupee}
          tone="emerald"
        />
        <StatCard
          title={t('kpi_total_purchases')}
          value={formatINR(k.total_purchases_amt, true)}
          subtitle={`Paddy: ${formatWeight(k.paddy_purchased_qtl, weightUnit)}`}
          icon={ShoppingBasket}
          tone="amber"
        />
        <StatCard
          title={t('kpi_gross_profit')}
          value={formatINR(k.gross_profit, true)}
          subtitle={`Net: ${formatINR(k.net_profit, true)}`}
          icon={TrendingUp}
          tone="sky"
        />
        <StatCard
          title={t('kpi_monthly_exp')}
          value={formatINR(k.monthly_expenses, true)}
          subtitle={`Net Margin Active`}
          icon={TrendingDown}
          tone="rose"
        />
      </div>

      {/* KPI Grid - Stock & Production Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title={t('kpi_paddy_stock')}
          value={formatWeight(k.paddy_stock_qtl, weightUnit)}
          subtitle="Across Godown A & B"
          icon={Warehouse}
          tone="amber"
        />
        <StatCard
          title={t('kpi_rice_stock')}
          value={formatWeight(k.rice_stock_qtl, weightUnit)}
          subtitle={`Produced: ${formatWeight(k.rice_produced_qtl, weightUnit)}`}
          icon={Package}
          tone="emerald"
        />
        <StatCard
          title={t('kpi_daily_prod')}
          value={formatWeight(k.daily_production_qtl, weightUnit)}
          subtitle={`Recovery: ${recAvg.rice_pct}% avg`}
          icon={Factory}
          tone="violet"
        />
        <StatCard
          title={`${t('kpi_farmer_due')} / Recv`}
          value={formatINR(k.farmer_outstanding, true)}
          subtitle={`Cust Due: ${formatINR(k.customer_outstanding, true)}`}
          icon={Users}
          tone="slate"
        />
      </div>

      {/* Byproduct Snapshot Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          title={t('kpi_broken_stock')}
          value={formatWeight(k.broken_stock_qtl, weightUnit)}
          subtitle="Byproduct • Broken Rice"
          icon={Recycle}
          tone="sky"
        />
        <StatCard
          title={t('kpi_bran_stock')}
          value={formatWeight(k.bran_stock_qtl, weightUnit)}
          subtitle="Byproduct • Oil Grade Bran"
          icon={Recycle}
          tone="amber"
        />
        <StatCard
          title={t('kpi_husk_stock')}
          value={formatWeight(k.husk_stock_qtl, weightUnit)}
          subtitle="Byproduct • Boiler Fuel Husk"
          icon={Recycle}
          tone="slate"
        />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-8">
          <CardHeader>
            <CardTitle>{t('chart_trend')}</CardTitle>
            <CardDescription>Live monthly aggregation from Supabase PostgreSQL</CardDescription>
          </CardHeader>
          <CardContent className="h-80">
            {loading ? (
              <div className="h-full flex items-center justify-center text-sm text-muted-foreground">{t('loading')}</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={trend} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                  <YAxis tickFormatter={(v) => `₹${Math.round(v / 1000)}k`} tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(val: number) => formatINR(val)} />
                  <Legend />
                  <Bar dataKey="sales" name="Sales" fill="#059669" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="purchases" name="Purchases" fill="#d97706" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="expenses" name="Expenses" fill="#e11d48" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-4">
          <CardHeader>
            <CardTitle>{t('chart_recovery')}</CardTitle>
            <CardDescription>Average output breakdown per 100 Qtl paddy</CardDescription>
          </CardHeader>
          <CardContent className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={recoveryPie}
                  cx="50%"
                  cy="45%"
                  innerRadius={56}
                  outerRadius={88}
                  paddingAngle={3}
                  dataKey="value"
                >
                  {recoveryPie.map((_, idx) => (
                    <Cell key={idx} fill={RECOVERY_COLORS[idx % RECOVERY_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(val: number) => `${val}%`} />
                <Legend verticalAlign="bottom" height={48} />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Stock Valuation & Alerts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>{t('chart_stock')}</CardTitle>
            <CardDescription>Active godown quantities (Quintals)</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={stockBreakdown} margin={{ top: 10, right: 20, left: 0, bottom: 20 }}>
                <defs>
                  <linearGradient id="stockGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#059669" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#059669" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis
                  dataKey="product_name"
                  tick={{ fontSize: 10 }}
                  tickFormatter={(v) => String(v).slice(0, 14)}
                />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v: number) => `${v} Qtl`} />
                <Area type="monotone" dataKey="quantity_qtl" name="Stock (Qtl)" stroke="#059669" strokeWidth={2.5} fill="url(#stockGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-500" />
              {t('chart_alerts')}
            </CardTitle>
            <CardDescription>Low stock products & upcoming machine service</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {lowStock.map((ls: any) => (
              <div key={ls.id} className="flex items-center justify-between p-2.5 rounded-lg bg-amber-50 border border-amber-200/80 text-xs">
                <div>
                  <p className="font-semibold text-amber-950">{ls.name}</p>
                  <p className="text-amber-700">SKU: {ls.sku} • Threshold: {ls.low_stock_threshold_qtl} Qtl</p>
                </div>
                <Badge variant="amber">{ls.current_qtl} Qtl</Badge>
              </div>
            ))}
            {upcomingService.map((m: any) => {
              const isOverdue = m.next_service_date && new Date(m.next_service_date) < new Date();
              return (
                <div
                  key={m.id}
                  className={`flex items-center justify-between p-2.5 rounded-lg border text-xs ${
                    isOverdue ? 'bg-rose-50 border-rose-200' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Wrench className={`h-4 w-4 shrink-0 ${isOverdue ? 'text-rose-600' : 'text-slate-500'}`} />
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 truncate">{m.name}</p>
                      <p className="text-muted-foreground">Next Service: {m.next_service_date || 'N/A'}</p>
                    </div>
                  </div>
                  <Badge variant={isOverdue ? 'red' : 'blue'}>{isOverdue ? 'Overdue' : 'Scheduled'}</Badge>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>

      {/* Recent Activity Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <div>
              <CardTitle>Recent Sales Invoices</CardTitle>
              <CardDescription>Latest dispatches & billing</CardDescription>
            </div>
            <Button variant="ghost" size="sm" onClick={() => navigate('/sales')}>
              View All <ArrowUpRight className="h-3.5 w-3.5" />
            </Button>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase border-y">
                <tr>
                  <th className="px-4 py-2.5 text-left">Invoice</th>
                  <th className="px-4 py-2.5 text-left">Customer</th>
                  <th className="px-4 py-2.5 text-right">Amount</th>
                  <th className="px-4 py-2.5 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {recentSales.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-semibold text-emerald-800">{s.invoice_no}</td>
                    <td className="px-4 py-2.5">{s.customers?.name || '-'}</td>
                    <td className="px-4 py-2.5 text-right font-semibold">{formatINR(s.total_amount)}</td>
                    <td className="px-4 py-2.5 text-center"><StatusBadge status={s.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <div>
              <CardTitle>Recent Milling Batches</CardTitle>
              <CardDescription>Latest recovery & output reconciliation</CardDescription>
            </div>
            <Button variant="ghost" size="sm" onClick={() => navigate('/production')}>
              View All <ArrowUpRight className="h-3.5 w-3.5" />
            </Button>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase border-y">
                <tr>
                  <th className="px-4 py-2.5 text-left">Batch</th>
                  <th className="px-4 py-2.5 text-left">Variety</th>
                  <th className="px-4 py-2.5 text-right">Input</th>
                  <th className="px-4 py-2.5 text-right">Rice %</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {recentProduction.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-semibold text-emerald-800">{p.batch_no}</td>
                    <td className="px-4 py-2.5">{p.paddy_variety}</td>
                    <td className="px-4 py-2.5 text-right">{formatWeight(p.total_input_qtl, weightUnit)}</td>
                    <td className="px-4 py-2.5 text-right">
                      <Badge variant="default">{p.rice_recovery_pct}%</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
