import { useEffect, useState } from 'react';
import { BarChart3, Download, FileSpreadsheet } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAppStore } from '@/store/appStore';
import { formatDate, formatINR, formatWeight } from '@/lib/formatters';
import { exportToExcel, exportToPDF, ExportColumn } from '@/lib/exportUtils';
import { DataTable, ColumnDef } from '@/components/common/DataTable';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';

interface ReportDef {
  id: string;
  label: string;
  fetch: (start: string, end: string) => Promise<{ cols: ColumnDef<any>[]; rows: any[] }>;
}

export function ReportsPage() {
  const { weightUnit, t } = useAppStore();
  const [selected, setSelected] = useState('daily_paddy_purchase');
  const [startDate, setStartDate] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() - 3);
    return d.toISOString().split('T')[0];
  });
  const [endDate, setEndDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [rows, setRows] = useState<any[]>([]);
  const [cols, setCols] = useState<ColumnDef<any>[]>([]);
  const [loading, setLoading] = useState(false);

  const reportList: ReportDef[] = [
    {
      id: 'daily_paddy_purchase',
      label: '1. Daily Paddy Purchase',
      fetch: async (s, e) => {
        const { data } = await supabase.from('paddy_purchases').select('purchase_no, purchase_date, season, total_net_qtl, final_payable, balance_amount, status, farmers(name)').gte('purchase_date', s).lte('purchase_date', e).order('purchase_date', { ascending: false });
        return {
          cols: [
            { key: 'purchase_no', header: 'ID' },
            { key: 'purchase_date', header: 'Date', render: (r) => formatDate(r.purchase_date) },
            { key: 'farmer', header: 'Farmer', render: (r) => r.farmers?.name || '-', exportValue: (r) => r.farmers?.name },
            { key: 'season', header: 'Season' },
            { key: 'total_net_qtl', header: 'Net Qty', align: 'right', render: (r) => formatWeight(r.total_net_qtl, weightUnit), exportValue: (r) => r.total_net_qtl },
            { key: 'final_payable', header: 'Amount', align: 'right', render: (r) => formatINR(r.final_payable), exportValue: (r) => r.final_payable },
            { key: 'balance_amount', header: 'Balance', align: 'right', render: (r) => formatINR(r.balance_amount), exportValue: (r) => r.balance_amount },
          ],
          rows: data || [],
        };
      },
    },
    {
      id: 'farmer_wise_purchase',
      label: '2. Farmer-wise Purchase',
      fetch: async () => {
        const { data } = await supabase.rpc('rpc_get_farmers_list');
        return {
          cols: [
            { key: 'farmer_code', header: 'Code' },
            { key: 'name', header: 'Farmer' },
            { key: 'village', header: 'Village' },
            { key: 'total_purchased_qtl', header: 'Qty Purchased', align: 'right', render: (r) => formatWeight(r.total_purchased_qtl, weightUnit), exportValue: (r) => r.total_purchased_qtl },
            { key: 'total_payable', header: 'Total Payable', align: 'right', render: (r) => formatINR(r.total_payable), exportValue: (r) => r.total_payable },
            { key: 'total_paid', header: 'Paid', align: 'right', render: (r) => formatINR(r.total_paid), exportValue: (r) => r.total_paid },
          ],
          rows: data || [],
        };
      },
    },
    {
      id: 'paddy_stock',
      label: '3. Paddy Stock Report',
      fetch: async () => {
        const { data } = await supabase.from('inventory_batches').select('batch_no, variety, season, moisture_pct, quantity_qtl, avg_cost_per_qtl, products!inner(name, product_categories!inner(kind)), warehouses(name)').eq('products.product_categories.kind', 'paddy').eq('status', 'active');
        return {
          cols: [
            { key: 'batch_no', header: 'Batch' },
            { key: 'variety', header: 'Variety' },
            { key: 'season', header: 'Season' },
            { key: 'warehouse', header: 'Godown', render: (r) => r.warehouses?.name || '-', exportValue: (r) => r.warehouses?.name },
            { key: 'moisture_pct', header: 'Moisture %', align: 'right' },
            { key: 'quantity_qtl', header: 'Closing Qty', align: 'right', render: (r) => formatWeight(r.quantity_qtl, weightUnit), exportValue: (r) => r.quantity_qtl },
          ],
          rows: data || [],
        };
      },
    },
    {
      id: 'production_batch',
      label: '4. Production Batch Report',
      fetch: async (s, e) => {
        const { data } = await supabase.from('production_batches').select('*').gte('production_date', s).lte('production_date', e).order('production_date', { ascending: false });
        return {
          cols: [
            { key: 'batch_no', header: 'Batch' },
            { key: 'production_date', header: 'Date', render: (r) => formatDate(r.production_date) },
            { key: 'paddy_variety', header: 'Variety' },
            { key: 'total_input_qtl', header: 'Input', align: 'right', render: (r) => formatWeight(r.total_input_qtl, weightUnit), exportValue: (r) => r.total_input_qtl },
            { key: 'total_output_qtl', header: 'Output', align: 'right', render: (r) => formatWeight(r.total_output_qtl, weightUnit), exportValue: (r) => r.total_output_qtl },
            { key: 'processing_loss_qtl', header: 'Loss', align: 'right', render: (r) => formatWeight(r.processing_loss_qtl, weightUnit), exportValue: (r) => r.processing_loss_qtl },
          ],
          rows: data || [],
        };
      },
    },
    {
      id: 'rice_recovery',
      label: '5. Rice Recovery Report',
      fetch: async () => {
        const { data } = await supabase.from('production_batches').select('batch_no, production_date, paddy_variety, rice_recovery_pct, broken_pct, bran_pct, husk_pct, loss_pct').order('production_date', { ascending: false });
        return {
          cols: [
            { key: 'batch_no', header: 'Batch' },
            { key: 'paddy_variety', header: 'Variety' },
            { key: 'rice_recovery_pct', header: 'Rice %', align: 'right' },
            { key: 'broken_pct', header: 'Broken %', align: 'right' },
            { key: 'bran_pct', header: 'Bran %', align: 'right' },
            { key: 'husk_pct', header: 'Husk %', align: 'right' },
            { key: 'loss_pct', header: 'Loss %', align: 'right' },
          ],
          rows: data || [],
        };
      },
    },
    {
      id: 'finished_goods',
      label: '6. Finished Goods Stock',
      fetch: async () => {
        const { data } = await supabase.from('inventory_batches').select('batch_no, quantity_qtl, bag_count, avg_cost_per_qtl, products!inner(name, product_categories!inner(kind)), warehouses(name)').eq('products.product_categories.kind', 'finished_rice').eq('status', 'active');
        return {
          cols: [
            { key: 'batch_no', header: 'Batch' },
            { key: 'product', header: 'Product', render: (r) => r.products?.name || '-', exportValue: (r) => r.products?.name },
            { key: 'warehouse', header: 'Godown', render: (r) => r.warehouses?.name || '-', exportValue: (r) => r.warehouses?.name },
            { key: 'quantity_qtl', header: 'Qty', align: 'right', render: (r) => formatWeight(r.quantity_qtl, weightUnit), exportValue: (r) => r.quantity_qtl },
            { key: 'bag_count', header: 'Bags', align: 'right' },
          ],
          rows: data || [],
        };
      },
    },
    {
      id: 'byproduct_stock',
      label: '7. Byproduct Stock Report',
      fetch: async () => {
        const { data } = await supabase.from('inventory_batches').select('batch_no, quantity_qtl, avg_cost_per_qtl, products!inner(name, product_categories!inner(kind)), warehouses(name)').eq('products.product_categories.kind', 'byproduct').eq('status', 'active');
        return {
          cols: [
            { key: 'batch_no', header: 'Batch' },
            { key: 'product', header: 'Byproduct', render: (r) => r.products?.name || '-', exportValue: (r) => r.products?.name },
            { key: 'quantity_qtl', header: 'Qty', align: 'right', render: (r) => formatWeight(r.quantity_qtl, weightUnit), exportValue: (r) => r.quantity_qtl },
            { key: 'val', header: 'Valuation', align: 'right', render: (r) => formatINR(r.quantity_qtl * r.avg_cost_per_qtl), exportValue: (r) => r.quantity_qtl * r.avg_cost_per_qtl },
          ],
          rows: data || [],
        };
      },
    },
    {
      id: 'daily_sales',
      label: '8. Daily Sales Report',
      fetch: async (s, e) => {
        const { data } = await supabase.from('sales').select('invoice_no, invoice_date, subtotal, cgst_amount, sgst_amount, igst_amount, total_amount, balance_amount, customers(name)').gte('invoice_date', s).lte('invoice_date', e).neq('status', 'cancelled').order('invoice_date', { ascending: false });
        return {
          cols: [
            { key: 'invoice_no', header: 'Invoice' },
            { key: 'invoice_date', header: 'Date', render: (r) => formatDate(r.invoice_date) },
            { key: 'customer', header: 'Customer', render: (r) => r.customers?.name || '-', exportValue: (r) => r.customers?.name },
            { key: 'subtotal', header: 'Taxable', align: 'right', render: (r) => formatINR(r.subtotal), exportValue: (r) => r.subtotal },
            { key: 'total_amount', header: 'Total', align: 'right', render: (r) => formatINR(r.total_amount), exportValue: (r) => r.total_amount },
            { key: 'balance_amount', header: 'Balance', align: 'right', render: (r) => formatINR(r.balance_amount), exportValue: (r) => r.balance_amount },
          ],
          rows: data || [],
        };
      },
    },
    {
      id: 'customer_outstanding',
      label: '9. Customer Outstanding',
      fetch: async () => {
        const { data } = await supabase.from('customers').select('customer_code, name, mobile, city, total_sales, total_received, outstanding_balance').order('outstanding_balance', { ascending: false });
        return {
          cols: [
            { key: 'customer_code', header: 'Code' },
            { key: 'name', header: 'Customer' },
            { key: 'city', header: 'City' },
            { key: 'total_sales', header: 'Sales', align: 'right', render: (r) => formatINR(r.total_sales), exportValue: (r) => r.total_sales },
            { key: 'total_received', header: 'Received', align: 'right', render: (r) => formatINR(r.total_received), exportValue: (r) => r.total_received },
            { key: 'outstanding_balance', header: 'Due', align: 'right', render: (r) => formatINR(r.outstanding_balance), exportValue: (r) => r.outstanding_balance },
          ],
          rows: data || [],
        };
      },
    },
    {
      id: 'farmer_outstanding',
      label: '10. Farmer Outstanding',
      fetch: async () => {
        const { data } = await supabase.rpc('rpc_get_farmers_list');
        return {
          cols: [
            { key: 'farmer_code', header: 'Code' },
            { key: 'name', header: 'Farmer' },
            { key: 'mobile', header: 'Mobile' },
            { key: 'total_payable', header: 'Payable', align: 'right', render: (r) => formatINR(r.total_payable), exportValue: (r) => r.total_payable },
            { key: 'total_paid', header: 'Paid', align: 'right', render: (r) => formatINR(r.total_paid), exportValue: (r) => r.total_paid },
            { key: 'outstanding_balance', header: 'Due', align: 'right', render: (r) => formatINR(r.outstanding_balance), exportValue: (r) => r.outstanding_balance },
          ],
          rows: (data || []).filter((f: any) => Number(f.outstanding_balance) > 0),
        };
      },
    },
    {
      id: 'supplier_outstanding',
      label: '11. Supplier Outstanding',
      fetch: async () => {
        const { data } = await supabase.from('suppliers').select('supplier_code, name, category, total_purchased, total_paid, outstanding_balance').order('outstanding_balance', { ascending: false });
        return {
          cols: [
            { key: 'supplier_code', header: 'Code' },
            { key: 'name', header: 'Supplier' },
            { key: 'category', header: 'Category' },
            { key: 'total_purchased', header: 'Purchased', align: 'right', render: (r) => formatINR(r.total_purchased), exportValue: (r) => r.total_purchased },
            { key: 'outstanding_balance', header: 'Payable', align: 'right', render: (r) => formatINR(r.outstanding_balance), exportValue: (r) => r.outstanding_balance },
          ],
          rows: data || [],
        };
      },
    },
    {
      id: 'expense_report',
      label: '12. Expense Report',
      fetch: async (s, e) => {
        const { data } = await supabase.from('expenses').select('*').gte('expense_date', s).lte('expense_date', e).order('expense_date', { ascending: false });
        return {
          cols: [
            { key: 'expense_no', header: 'ID' },
            { key: 'expense_date', header: 'Date', render: (r) => formatDate(r.expense_date) },
            { key: 'category', header: 'Category' },
            { key: 'vendor_name', header: 'Vendor' },
            { key: 'amount', header: 'Amount', align: 'right', render: (r) => formatINR(r.amount), exportValue: (r) => r.amount },
            { key: 'approval_status', header: 'Status' },
          ],
          rows: data || [],
        };
      },
    },
    {
      id: 'pnl_report',
      label: '13. Profit & Loss Report',
      fetch: async () => {
        const { data } = await supabase.from('accounts').select('code, name, account_type, current_balance').in('account_type', ['income', 'expense']).order('code');
        return {
          cols: [
            { key: 'code', header: 'Code' },
            { key: 'name', header: 'Account' },
            { key: 'account_type', header: 'Type' },
            { key: 'current_balance', header: 'Amount', align: 'right', render: (r) => formatINR(r.current_balance), exportValue: (r) => r.current_balance },
          ],
          rows: data || [],
        };
      },
    },
    {
      id: 'cash_bank_report',
      label: '14. Cash & Bank Report',
      fetch: async () => {
        const { data } = await supabase.from('accounts').select('code, name, opening_balance, current_balance').in('sub_type', ['cash', 'bank']);
        return {
          cols: [
            { key: 'code', header: 'Code' },
            { key: 'name', header: 'Account' },
            { key: 'opening_balance', header: 'Opening', align: 'right', render: (r) => formatINR(r.opening_balance), exportValue: (r) => r.opening_balance },
            { key: 'current_balance', header: 'Closing Balance', align: 'right', render: (r) => formatINR(r.current_balance), exportValue: (r) => r.current_balance },
          ],
          rows: data || [],
        };
      },
    },
    {
      id: 'stock_valuation',
      label: '15. Stock Valuation Report',
      fetch: async () => {
        const { data } = await supabase.from('inventory_batches').select('batch_no, quantity_qtl, avg_cost_per_qtl, products(name, sku), warehouses(name)').eq('status', 'active');
        return {
          cols: [
            { key: 'batch_no', header: 'Batch' },
            { key: 'product', header: 'Product', render: (r) => r.products?.name || '-', exportValue: (r) => r.products?.name },
            { key: 'warehouse', header: 'Godown', render: (r) => r.warehouses?.name || '-', exportValue: (r) => r.warehouses?.name },
            { key: 'quantity_qtl', header: 'Qty', align: 'right', render: (r) => formatWeight(r.quantity_qtl, weightUnit), exportValue: (r) => r.quantity_qtl },
            { key: 'avg_cost_per_qtl', header: 'Avg Rate', align: 'right', render: (r) => formatINR(r.avg_cost_per_qtl), exportValue: (r) => r.avg_cost_per_qtl },
            { key: 'valuation', header: 'Total Value', align: 'right', render: (r) => formatINR(r.quantity_qtl * r.avg_cost_per_qtl), exportValue: (r) => r.quantity_qtl * r.avg_cost_per_qtl },
          ],
          rows: data || [],
        };
      },
    },
    {
      id: 'monthly_performance',
      label: '16. Monthly Business Performance',
      fetch: async (s, e) => {
        const { data } = await supabase.rpc('rpc_get_dashboard_summary', { p_start_date: s, p_end_date: e });
        return {
          cols: [
            { key: 'label', header: 'Month' },
            { key: 'sales', header: 'Sales Revenue', align: 'right', render: (r) => formatINR(r.sales), exportValue: (r) => r.sales },
            { key: 'purchases', header: 'Paddy Purchases', align: 'right', render: (r) => formatINR(r.purchases), exportValue: (r) => r.purchases },
            { key: 'production_qtl', header: 'Production (Qtl)', align: 'right', render: (r) => formatWeight(r.production_qtl, weightUnit), exportValue: (r) => r.production_qtl },
            { key: 'expenses', header: 'Expenses', align: 'right', render: (r) => formatINR(r.expenses), exportValue: (r) => r.expenses },
          ],
          rows: data?.trend || [],
        };
      },
    },
  ];

  const activeReport = reportList.find((r) => r.id === selected) || reportList[0];

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    activeReport.fetch(startDate, endDate).then((res) => {
      if (!cancelled) {
        setCols(res.cols);
        setRows(res.rows);
        setLoading(false);
      }
    });
    return () => { cancelled = true; };
  }, [selected, startDate, endDate, weightUnit]);

  const exportCols: ExportColumn[] = cols.map((c) => ({ header: c.header, key: c.key }));
  const exportRows = rows.map((r) => {
    const out: Record<string, unknown> = {};
    cols.forEach((c) => { out[c.key] = c.exportValue ? c.exportValue(r) : r[c.key] ?? ''; });
    return out;
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{t('nav_reports')}</h1>
          <p className="text-sm text-muted-foreground">All 16 operational, inventory & financial reports with Excel & PDF export</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => exportToExcel(activeReport.id, activeReport.label, exportCols, exportRows)}><FileSpreadsheet className="h-4 w-4 text-emerald-700" /> Excel</Button>
          <Button size="sm" onClick={() => exportToPDF(activeReport.label, `${startDate} to ${endDate}`, activeReport.id, exportCols, exportRows)}><Download className="h-4 w-4" /> Download PDF</Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-3 space-y-1.5 bg-white border rounded-xl p-3 h-fit">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 px-2 pb-1 flex items-center gap-1.5"><BarChart3 className="h-3.5 w-3.5" /> 16 ERP Reports</p>
          {reportList.map((r) => (
            <button
              key={r.id}
              onClick={() => setSelected(r.id)}
              className={`w-full text-left px-3 py-2 rounded-lg text-xs font-medium transition ${
                selected === r.id ? 'bg-emerald-700 text-white font-semibold' : 'text-slate-700 hover:bg-emerald-50'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>

        <div className="lg:col-span-9 space-y-4">
          <div className="bg-white border rounded-xl p-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900">{activeReport.label}</h2>
              <p className="text-xs text-muted-foreground">Live query from Supabase PostgreSQL</p>
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <div className="space-y-1"><Label>From</Label><Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="h-9 w-40" /></div>
              <div className="space-y-1"><Label>To</Label><Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="h-9 w-40" /></div>
            </div>
          </div>
          <DataTable data={rows} columns={cols} loading={loading} title={activeReport.label} exportFilename={activeReport.id} pageSize={15} />
        </div>
      </div>
    </div>
  );
}
