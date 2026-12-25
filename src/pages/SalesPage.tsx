import React, { useEffect, useState } from 'react';
import { Plus, Printer, XCircle, RotateCcw, ReceiptText, Users, IndianRupee } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/authStore';
import { useAppStore } from '@/store/appStore';
import { formatDate, formatINR, formatWeight, todayISO } from '@/lib/formatters';
import { printElementById } from '@/lib/exportUtils';
import { DataTable, ColumnDef } from '@/components/common/DataTable';
import { StatCard } from '@/components/common/StatCard';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { Input, Label, Select } from '@/components/ui/input';
import { Badge, StatusBadge } from '@/components/ui/badge';

export function SalesPage() {
  const { organization, hasPermission } = useAuthStore();
  const { weightUnit, t, toast } = useAppStore();
  const [tab, setTab] = useState<'invoices' | 'customers' | 'returns'>('invoices');
  const [sales, setSales] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [returns, setReturns] = useState<any[]>([]);
  const [fgBatches, setFgBatches] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [invOpen, setInvOpen] = useState(false);
  const [custOpen, setCustOpen] = useState(false);
  const [retOpen, setRetOpen] = useState<any>(null);
  const [printInv, setPrintInv] = useState<any>(null);

  const [invForm, setInvForm] = useState({
    doc_type: 'tax_invoice',
    invoice_date: todayISO(),
    customer_id: '',
    gst_mode: 'intra',
    batch_id: '',
    quantity_qtl: '10',
    bag_count: '40',
    rate_per_qtl: '5200',
    gst_rate: '5',
    discount_amount: '0',
    transport_charges: '0',
    paid_amount: '0',
    payment_mode: 'bank',
    vehicle_no: '',
    notes: '',
  });

  const [custForm, setCustForm] = useState({
    customer_code: '',
    name: '',
    mobile: '',
    address: '',
    city: 'Hyderabad',
    state: 'Telangana',
    gstin: '',
    customer_type: 'wholesaler',
    credit_limit: '500000',
    payment_terms_days: '15',
  });

  const [retForm, setRetForm] = useState({ quantity_qtl: '1', bag_count: '4', subtotal: '5200', gst_amount: '260', reason: 'Damaged bags' });

  const load = async () => {
    setLoading(true);
    const [sRes, cRes, rRes, bRes, wRes] = await Promise.all([
      supabase.from('sales').select('*, customers(name, gstin, address, city, mobile), sales_items(*, products(name, hsn_code))').order('invoice_date', { ascending: false }),
      supabase.from('customers').select('*').order('created_at', { ascending: false }),
      supabase.from('sales_returns').select('*, customers(name), products(name), sales(invoice_no)').order('return_date', { ascending: false }),
      supabase.from('inventory_batches').select('*, products!inner(name, variety, grade, bag_size_kg, gst_rate, default_rate, product_categories!inner(kind)), warehouses(name)').in('products.product_categories.kind', ['finished_rice', 'byproduct']).eq('status', 'active').gt('quantity_qtl', 0),
      supabase.from('warehouses').select('*'),
    ]);
    setSales(sRes.data || []);
    setCustomers(cRes.data || []);
    setReturns(rRes.data || []);
    setFgBatches(bRes.data || []);
    setWarehouses(wRes.data || []);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const taxable = Math.max(0, Number(invForm.quantity_qtl || 0) * Number(invForm.rate_per_qtl || 0) - Number(invForm.discount_amount || 0));
  const gstAmt = invForm.gst_mode === 'exempt' ? 0 : taxable * (Number(invForm.gst_rate || 0) / 100);
  const grandTotal = taxable + gstAmt + Number(invForm.transport_charges || 0);

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    const b = fgBatches.find((x) => x.id === invForm.batch_id);
    if (!b) return toast('Select a stock batch', 'error');

    const { error } = await supabase.rpc('rpc_create_sales_invoice', {
      p_doc_type: invForm.doc_type,
      p_invoice_date: invForm.invoice_date,
      p_customer_id: invForm.customer_id,
      p_gst_mode: invForm.gst_mode,
      p_discount_amount: Number(invForm.discount_amount || 0),
      p_transport_charges: Number(invForm.transport_charges || 0),
      p_paid_amount: Number(invForm.paid_amount || 0),
      p_payment_mode: invForm.payment_mode,
      p_vehicle_no: invForm.vehicle_no,
      p_notes: invForm.notes,
      p_items: [
        {
          product_id: b.product_id,
          inventory_batch_id: b.id,
          warehouse_id: b.warehouse_id,
          variety: b.variety || b.products?.variety,
          grade: b.products?.grade,
          input_unit: 'quintal',
          quantity_qtl: Number(invForm.quantity_qtl),
          bag_count: Number(invForm.bag_count || 0),
          rate_per_qtl: Number(invForm.rate_per_qtl),
          discount_amount: 0,
          gst_rate: Number(invForm.gst_rate || 0),
        },
      ],
    });
    if (error) return toast(error.message, 'error');
    toast('Sales document created! Stock & accounting updated.');
    setInvOpen(false);
    load();
  };

  const handleCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!organization) return;
    const { error } = await supabase.from('customers').insert({
      ...custForm,
      organization_id: organization.id,
      credit_limit: Number(custForm.credit_limit || 0),
      payment_terms_days: Number(custForm.payment_terms_days || 15),
    });
    if (error) return toast(error.message, 'error');
    toast('Customer added successfully');
    setCustOpen(false);
    load();
  };

  const handleCancelInvoice = async (s: any) => {
    const reason = window.prompt(`Reason for cancelling ${s.invoice_no}? (Restores stock & reverses ledger)`);
    if (!reason) return;
    const { error } = await supabase.rpc('rpc_cancel_sales_invoice', { p_sales_id: s.id, p_reason: reason });
    if (error) return toast(error.message, 'error');
    toast(`Invoice ${s.invoice_no} cancelled & stock restored.`);
    load();
  };

  const handleReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!retOpen) return;
    const item = retOpen.sales_items?.[0];
    const { error } = await supabase.rpc('rpc_create_sales_return', {
      p_sales_id: retOpen.id,
      p_product_id: item?.product_id,
      p_warehouse_id: item?.warehouse_id || warehouses[0]?.id,
      p_return_date: todayISO(),
      p_quantity_qtl: Number(retForm.quantity_qtl),
      p_bag_count: Number(retForm.bag_count || 0),
      p_subtotal: Number(retForm.subtotal),
      p_gst_amount: Number(retForm.gst_amount || 0),
      p_reason: retForm.reason,
    });
    if (error) return toast(error.message, 'error');
    toast('Credit Note issued & stock returned.');
    setRetOpen(null);
    load();
  };

  const totalSales = sales.filter((s) => s.status !== 'cancelled' && s.doc_type === 'tax_invoice').reduce((s, x) => s + Number(x.total_amount || 0), 0);
  const totalRecv = customers.reduce((s, c) => s + Number(c.outstanding_balance || 0), 0);

  const salesCols: ColumnDef<any>[] = [
    { key: 'invoice_no', header: 'Doc No', render: (r) => <div><p className="font-semibold text-emerald-800">{r.invoice_no}</p><p className="text-[10px] uppercase text-muted-foreground">{r.doc_type.replace('_', ' ')}</p></div> },
    { key: 'invoice_date', header: t('date'), render: (r) => formatDate(r.invoice_date) },
    { key: 'customer', header: 'Customer', render: (r) => r.customers?.name || '-', exportValue: (r) => r.customers?.name },
    { key: 'gst', header: 'GST', align: 'right', render: (r) => formatINR(Number(r.cgst_amount) + Number(r.sgst_amount) + Number(r.igst_amount)), exportValue: (r) => Number(r.cgst_amount) + Number(r.sgst_amount) + Number(r.igst_amount) },
    { key: 'total_amount', header: 'Total', align: 'right', render: (r) => <strong>{formatINR(r.total_amount)}</strong> },
    { key: 'balance_amount', header: 'Balance', align: 'right', render: (r) => <span className={Number(r.balance_amount) > 0 ? 'font-bold text-rose-600' : 'text-emerald-700'}>{formatINR(r.balance_amount)}</span> },
    { key: 'status', header: t('status'), align: 'center', render: (r) => <StatusBadge status={r.status} /> },
    {
      key: 'actions',
      header: t('actions'),
      align: 'center',
      render: (r) => (
        <div className="flex items-center justify-center gap-1">
          <Button variant="ghost" size="icon" onClick={() => setPrintInv(r)} title="Print Invoice"><Printer className="h-4 w-4 text-slate-600" /></Button>
          {r.status !== 'cancelled' && r.doc_type === 'tax_invoice' && hasPermission('sales', 'create') && (
            <Button variant="ghost" size="icon" onClick={() => setRetOpen(r)} title="Sales Return / Credit Note"><RotateCcw className="h-4 w-4 text-amber-600" /></Button>
          )}
          {r.status !== 'cancelled' && (hasPermission('sales', 'approve') || hasPermission('sales', 'delete')) && (
            <Button variant="ghost" size="icon" onClick={() => handleCancelInvoice(r)} title="Cancel"><XCircle className="h-4 w-4 text-rose-600" /></Button>
          )}
        </div>
      ),
    },
  ];

  const custCols: ColumnDef<any>[] = [
    { key: 'customer_code', header: 'Code', render: (r) => <span className="font-semibold text-emerald-800">{r.customer_code}</span> },
    { key: 'name', header: 'Customer Name', render: (r) => <div><p className="font-semibold">{r.name}</p><p className="text-[11px] text-muted-foreground">{r.city}, {r.state}</p></div> },
    { key: 'gstin', header: 'GSTIN', render: (r) => <span className="font-mono text-xs">{r.gstin || 'Unregistered'}</span> },
    { key: 'customer_type', header: 'Type', render: (r) => <Badge variant="blue">{r.customer_type}</Badge> },
    { key: 'credit_limit', header: 'Credit Limit', align: 'right', render: (r) => formatINR(r.credit_limit) },
    { key: 'total_sales', header: 'Total Sales', align: 'right', render: (r) => formatINR(r.total_sales) },
    { key: 'outstanding_balance', header: 'Receivable', align: 'right', render: (r) => <span className={Number(r.outstanding_balance) > 0 ? 'font-bold text-rose-600' : 'text-emerald-700'}>{formatINR(r.outstanding_balance)}</span> },
  ];

  const retCols: ColumnDef<any>[] = [
    { key: 'credit_note_no', header: 'Credit Note', render: (r) => <span className="font-semibold text-amber-800">{r.credit_note_no}</span> },
    { key: 'return_date', header: 'Date', render: (r) => formatDate(r.return_date) },
    { key: 'sales', header: 'Invoice', render: (r) => r.sales?.invoice_no || '-' },
    { key: 'customer', header: 'Customer', render: (r) => r.customers?.name || '-' },
    { key: 'quantity_qtl', header: 'Qty', align: 'right', render: (r) => formatWeight(r.quantity_qtl, weightUnit) },
    { key: 'total_credit', header: 'Credit Amt', align: 'right', render: (r) => formatINR(r.total_credit) },
    { key: 'reason', header: 'Reason' },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{t('nav_sales')}</h1>
          <p className="text-sm text-muted-foreground">GST Tax Invoices, Sales Orders, Delivery Challans, Returns & Customer Ledgers</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {hasPermission('sales', 'create') && (
            <>
              <Button variant="outline" onClick={() => { setCustForm((f) => ({ ...f, customer_code: `CUS-${String(customers.length + 1).padStart(3, '0')}` })); setCustOpen(true); }}><Plus className="h-4 w-4" /> Customer</Button>
              <Button onClick={() => {
                const b = fgBatches[0];
                setInvForm((f) => ({ ...f, customer_id: customers[0]?.id || '', batch_id: b?.id || '', rate_per_qtl: String(b?.products?.default_rate || 5200), gst_rate: String(b?.products?.gst_rate ?? 5) }));
                setInvOpen(true);
              }}><Plus className="h-4 w-4" /> New Invoice / Order</Button>
            </>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard title="Total Invoiced Sales" value={formatINR(totalSales)} icon={ReceiptText} tone="emerald" />
        <StatCard title="Customer Receivables" value={formatINR(totalRecv)} icon={IndianRupee} tone="rose" />
        <StatCard title="Active Customers" value={String(customers.length)} icon={Users} tone="sky" />
      </div>

      <div className="flex bg-white border rounded-lg p-1 w-fit">
        {(['invoices', 'customers', 'returns'] as const).map((tb) => (
          <button key={tb} onClick={() => setTab(tb)} className={`px-3.5 py-1.5 text-xs font-semibold rounded-md capitalize ${tab === tb ? 'bg-emerald-700 text-white' : 'text-slate-600'}`}>
            {tb === 'invoices' ? 'Invoices & Orders' : tb === 'customers' ? 'Customer Master' : 'Sales Returns / Credit Notes'}
          </button>
        ))}
      </div>

      {tab === 'invoices' && <DataTable data={sales} columns={salesCols} loading={loading} title="Sales Register" exportFilename="sales-invoices" />}
      {tab === 'customers' && <DataTable data={customers} columns={custCols} loading={loading} title="Customers" exportFilename="customers" />}
      {tab === 'returns' && <DataTable data={returns} columns={retCols} loading={loading} title="Sales Returns" exportFilename="sales-returns" />}

      {/* Create Invoice Modal */}
      <Modal open={invOpen} onClose={() => setInvOpen(false)} title="Create Sales Invoice / Order / Challan" size="xl">
        <form onSubmit={handleCreateInvoice} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="space-y-1"><Label>Document Type</Label><Select value={invForm.doc_type} onChange={(e) => setInvForm({ ...invForm, doc_type: e.target.value })}><option value="tax_invoice">Tax Invoice (GST)</option><option value="sales_order">Sales Order</option><option value="delivery_challan">Delivery Challan</option></Select></div>
            <div className="space-y-1"><Label>Date *</Label><Input type="date" required value={invForm.invoice_date} onChange={(e) => setInvForm({ ...invForm, invoice_date: e.target.value })} /></div>
            <div className="space-y-1"><Label>Customer *</Label><Select required value={invForm.customer_id} onChange={(e) => setInvForm({ ...invForm, customer_id: e.target.value })}><option value="">Select Customer</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></div>
            <div className="space-y-1 sm:col-span-2">
              <Label>Finished Goods / Byproduct Batch *</Label>
              <Select required value={invForm.batch_id} onChange={(e) => {
                const b = fgBatches.find((x) => x.id === e.target.value);
                setInvForm({ ...invForm, batch_id: e.target.value, rate_per_qtl: String(b?.products?.default_rate || invForm.rate_per_qtl), gst_rate: String(b?.products?.gst_rate ?? 5) });
              }}>
                <option value="">Select Batch</option>
                {fgBatches.map((b) => <option key={b.id} value={b.id}>{b.batch_no} — {b.products?.name} (Avail: {b.quantity_qtl} Qtl)</option>)}
              </Select>
            </div>
            <div className="space-y-1"><Label>GST Mode</Label><Select value={invForm.gst_mode} onChange={(e) => setInvForm({ ...invForm, gst_mode: e.target.value })}><option value="intra">Intra-State (CGST + SGST)</option><option value="inter">Inter-State (IGST)</option><option value="exempt">GST Exempt (0%)</option></Select></div>
            <div className="space-y-1"><Label>Quantity (Qtl) *</Label><Input type="number" step="0.01" required value={invForm.quantity_qtl} onChange={(e) => setInvForm({ ...invForm, quantity_qtl: e.target.value })} /></div>
            <div className="space-y-1"><Label>Bag Count</Label><Input type="number" value={invForm.bag_count} onChange={(e) => setInvForm({ ...invForm, bag_count: e.target.value })} /></div>
            <div className="space-y-1"><Label>Rate per Quintal (₹) *</Label><Input type="number" step="0.01" required value={invForm.rate_per_qtl} onChange={(e) => setInvForm({ ...invForm, rate_per_qtl: e.target.value })} /></div>
            <div className="space-y-1"><Label>GST Rate (%)</Label><Select value={invForm.gst_rate} onChange={(e) => setInvForm({ ...invForm, gst_rate: e.target.value })}><option value="0">0%</option><option value="5">5%</option><option value="12">12%</option><option value="18">18%</option></Select></div>
            <div className="space-y-1"><Label>Discount (₹)</Label><Input type="number" value={invForm.discount_amount} onChange={(e) => setInvForm({ ...invForm, discount_amount: e.target.value })} /></div>
            <div className="space-y-1"><Label>Transport Charges (₹)</Label><Input type="number" value={invForm.transport_charges} onChange={(e) => setInvForm({ ...invForm, transport_charges: e.target.value })} /></div>
            <div className="space-y-1"><Label>Paid Amount (₹)</Label><Input type="number" value={invForm.paid_amount} onChange={(e) => setInvForm({ ...invForm, paid_amount: e.target.value })} /></div>
            <div className="space-y-1"><Label>Payment Mode</Label><Select value={invForm.payment_mode} onChange={(e) => setInvForm({ ...invForm, payment_mode: e.target.value })}><option value="bank">Bank / NEFT</option><option value="upi">UPI</option><option value="cash">Cash</option></Select></div>
            <div className="space-y-1"><Label>Vehicle No</Label><Input value={invForm.vehicle_no} onChange={(e) => setInvForm({ ...invForm, vehicle_no: e.target.value })} /></div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 text-xs">
            <div><p>Taxable Subtotal</p><p className="text-base font-bold">{formatINR(taxable)}</p></div>
            <div><p>GST ({invForm.gst_mode === 'exempt' ? '0%' : `${invForm.gst_rate}%`})</p><p className="text-base font-bold">{formatINR(gstAmt)}</p></div>
            <div><p>Grand Total</p><p className="text-base font-bold text-emerald-900">{formatINR(grandTotal)}</p></div>
            <div><p>Balance Due</p><p className="text-base font-bold text-rose-600">{formatINR(Math.max(0, grandTotal - Number(invForm.paid_amount || 0)))}</p></div>
          </div>

          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setInvOpen(false)}>{t('cancel')}</Button><Button type="submit">Generate & Post</Button></div>
        </form>
      </Modal>

      {/* Add Customer Modal */}
      <Modal open={custOpen} onClose={() => setCustOpen(false)} title="Add New Customer">
        <form onSubmit={handleCreateCustomer} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="space-y-1"><Label>Code *</Label><Input required value={custForm.customer_code} onChange={(e) => setCustForm({ ...custForm, customer_code: e.target.value })} /></div>
          <div className="space-y-1"><Label>Business Name *</Label><Input required value={custForm.name} onChange={(e) => setCustForm({ ...custForm, name: e.target.value })} /></div>
          <div className="space-y-1"><Label>Mobile *</Label><Input required value={custForm.mobile} onChange={(e) => setCustForm({ ...custForm, mobile: e.target.value })} /></div>
          <div className="space-y-1"><Label>GSTIN</Label><Input value={custForm.gstin} onChange={(e) => setCustForm({ ...custForm, gstin: e.target.value.toUpperCase() })} /></div>
          <div className="space-y-1"><Label>City</Label><Input value={custForm.city} onChange={(e) => setCustForm({ ...custForm, city: e.target.value })} /></div>
          <div className="space-y-1"><Label>State</Label><Input value={custForm.state} onChange={(e) => setCustForm({ ...custForm, state: e.target.value })} /></div>
          <div className="space-y-1"><Label>Customer Type</Label><Select value={custForm.customer_type} onChange={(e) => setCustForm({ ...custForm, customer_type: e.target.value })}><option value="wholesaler">Wholesaler</option><option value="distributor">Distributor</option><option value="retailer">Retailer</option><option value="exporter">Exporter</option></Select></div>
          <div className="space-y-1"><Label>Credit Limit (₹)</Label><Input type="number" value={custForm.credit_limit} onChange={(e) => setCustForm({ ...custForm, credit_limit: e.target.value })} /></div>
          <div className="sm:col-span-2 flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setCustOpen(false)}>{t('cancel')}</Button><Button type="submit">{t('save')}</Button></div>
        </form>
      </Modal>

      {/* Sales Return Modal */}
      <Modal open={Boolean(retOpen)} onClose={() => setRetOpen(null)} title={`Credit Note / Return — ${retOpen?.invoice_no}`} size="sm">
        <form onSubmit={handleReturn} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1"><Label>Return Qty (Qtl)</Label><Input type="number" step="0.01" required value={retForm.quantity_qtl} onChange={(e) => setRetForm({ ...retForm, quantity_qtl: e.target.value })} /></div>
            <div className="space-y-1"><Label>Bags</Label><Input type="number" value={retForm.bag_count} onChange={(e) => setRetForm({ ...retForm, bag_count: e.target.value })} /></div>
            <div className="space-y-1"><Label>Subtotal (₹)</Label><Input type="number" required value={retForm.subtotal} onChange={(e) => setRetForm({ ...retForm, subtotal: e.target.value })} /></div>
            <div className="space-y-1"><Label>GST Amt (₹)</Label><Input type="number" value={retForm.gst_amount} onChange={(e) => setRetForm({ ...retForm, gst_amount: e.target.value })} /></div>
          </div>
          <div className="space-y-1"><Label>Reason *</Label><Input required value={retForm.reason} onChange={(e) => setRetForm({ ...retForm, reason: e.target.value })} /></div>
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setRetOpen(null)}>{t('cancel')}</Button><Button type="submit">Issue Credit Note</Button></div>
        </form>
      </Modal>

      {/* Printable Tax Invoice Modal */}
      <Modal open={Boolean(printInv)} onClose={() => setPrintInv(null)} title="Tax Invoice Preview" size="lg">
        {printInv && (
          <div>
            <div id="printable-area" className="space-y-4 p-4 border rounded-xl text-xs">
              <div className="flex justify-between items-start border-b pb-3">
                <div>
                  <h3 className="text-xl font-bold text-emerald-900">{organization?.name}</h3>
                  <p>{organization?.address}, {organization?.city}, {organization?.state}</p>
                  <p>GSTIN: <strong>{organization?.gstin}</strong> • Phone: {organization?.phone}</p>
                </div>
                <div className="text-right">
                  <Badge variant="default" className="mb-1 uppercase">{printInv.doc_type.replace('_', ' ')}</Badge>
                  <p className="font-bold text-sm">{printInv.invoice_no}</p>
                  <p>Date: {formatDate(printInv.invoice_date)}</p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-[10px] uppercase text-slate-500 font-bold">Bill To</p>
                  <p className="font-bold text-sm">{printInv.customers?.name}</p>
                  <p>{printInv.customers?.address}, {printInv.customers?.city}</p>
                  <p>GSTIN: {printInv.customers?.gstin || 'Unregistered'}</p>
                </div>
                <div className="text-right">
                  <p className="text-[10px] uppercase text-slate-500 font-bold">Dispatch</p>
                  <p>Vehicle: <strong>{printInv.vehicle_no || '-'}</strong></p>
                  <p>GST Mode: <span className="uppercase">{printInv.gst_mode}</span></p>
                </div>
              </div>
              <table className="w-full border">
                <thead className="bg-slate-100"><tr><th className="p-2 text-left">Product</th><th className="p-2 text-center">HSN</th><th className="p-2 text-right">Qty (Qtl)</th><th className="p-2 text-right">Bags</th><th className="p-2 text-right">Rate</th><th className="p-2 text-right">GST</th><th className="p-2 text-right">Total</th></tr></thead>
                <tbody>
                  {(printInv.sales_items || []).map((it: any) => (
                    <tr key={it.id} className="border-t">
                      <td className="p-2">{it.products?.name || it.variety}</td>
                      <td className="p-2 text-center">{it.products?.hsn_code || '1006'}</td>
                      <td className="p-2 text-right">{it.quantity_qtl}</td>
                      <td className="p-2 text-right">{it.bag_count}</td>
                      <td className="p-2 text-right">{formatINR(it.rate_per_qtl)}</td>
                      <td className="p-2 text-right">{formatINR(it.gst_amount)}</td>
                      <td className="p-2 text-right font-semibold">{formatINR(it.line_total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="flex justify-end">
                <div className="w-64 space-y-1 text-right">
                  <p>Subtotal: <strong>{formatINR(printInv.subtotal)}</strong></p>
                  {Number(printInv.cgst_amount) > 0 && <p>CGST: {formatINR(printInv.cgst_amount)} | SGST: {formatINR(printInv.sgst_amount)}</p>}
                  {Number(printInv.igst_amount) > 0 && <p>IGST: {formatINR(printInv.igst_amount)}</p>}
                  <p>Transport: {formatINR(printInv.transport_charges)}</p>
                  <p className="text-base font-bold text-emerald-900 border-t pt-1">Total: {formatINR(printInv.total_amount)}</p>
                  <p>Paid: {formatINR(printInv.paid_amount)} • Balance: <strong>{formatINR(printInv.balance_amount)}</strong></p>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 mt-4 no-print">
              <Button variant="outline" onClick={() => setPrintInv(null)}>{t('close')}</Button>
              <Button onClick={() => printElementById(printInv.invoice_no)}><Printer className="h-4 w-4" /> Print PDF</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
