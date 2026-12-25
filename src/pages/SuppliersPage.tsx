import React, { useEffect, useState } from 'react';
import { Plus, Truck, IndianRupee, Package } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/authStore';
import { useAppStore } from '@/store/appStore';
import { formatDate, formatINR, todayISO } from '@/lib/formatters';
import { DataTable, ColumnDef } from '@/components/common/DataTable';
import { StatCard } from '@/components/common/StatCard';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { Input, Label, Select } from '@/components/ui/input';
import { Badge, StatusBadge } from '@/components/ui/badge';

export function SuppliersPage() {
  const { organization, hasPermission } = useAuthStore();
  const { t, toast } = useAppStore();
  const [tab, setTab] = useState<'purchases' | 'suppliers'>('purchases');
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [purchases, setPurchases] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [supOpen, setSupOpen] = useState(false);
  const [poOpen, setPoOpen] = useState(false);

  const [supForm, setSupForm] = useState({ supplier_code: '', name: '', mobile: '', address: '', gstin: '', category: 'Packing Bags' });
  const [poForm, setPoForm] = useState({
    purchase_date: todayISO(),
    supplier_id: '',
    item_category: 'Packing Bags',
    description: '',
    quantity: '1000',
    unit: 'nos',
    unit_rate: '16',
    gst_amount: '0',
    paid_amount: '0',
    payment_mode: 'bank',
  });

  const load = async () => {
    setLoading(true);
    const [sRes, pRes] = await Promise.all([
      supabase.from('suppliers').select('*').order('created_at', { ascending: false }),
      supabase.from('supplier_purchases').select('*, suppliers(name)').order('purchase_date', { ascending: false }),
    ]);
    setSuppliers(sRes.data || []);
    setPurchases(pRes.data || []);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const saveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!organization) return;
    const { error } = await supabase.from('suppliers').insert({ ...supForm, organization_id: organization.id });
    if (error) return toast(error.message, 'error');
    toast('Supplier added.');
    setSupOpen(false);
    load();
  };

  const savePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    const { error } = await supabase.rpc('rpc_create_supplier_purchase', {
      p_purchase_date: poForm.purchase_date,
      p_supplier_id: poForm.supplier_id,
      p_item_category: poForm.item_category,
      p_description: poForm.description,
      p_quantity: Number(poForm.quantity),
      p_unit: poForm.unit,
      p_unit_rate: Number(poForm.unit_rate),
      p_gst_amount: Number(poForm.gst_amount || 0),
      p_paid_amount: Number(poForm.paid_amount || 0),
      p_payment_mode: poForm.payment_mode,
    });
    if (error) return toast(error.message, 'error');
    toast('Supplier PO & GRN posted to accounting.');
    setPoOpen(false);
    load();
  };

  const totalDue = suppliers.reduce((s, x) => s + Number(x.outstanding_balance || 0), 0);
  const totalPur = purchases.reduce((s, x) => s + Number(x.total_amount || 0), 0);

  const poCols: ColumnDef<any>[] = [
    { key: 'po_no', header: 'PO / GRN', render: (r) => <div><p className="font-semibold text-emerald-800">{r.po_no}</p><p className="text-[11px] text-muted-foreground">{r.grn_no}</p></div> },
    { key: 'purchase_date', header: t('date'), render: (r) => formatDate(r.purchase_date) },
    { key: 'supplier', header: 'Supplier', render: (r) => r.suppliers?.name || '-' },
    { key: 'item_category', header: 'Category', render: (r) => <Badge variant="blue">{r.item_category}</Badge> },
    { key: 'description', header: 'Item' },
    { key: 'quantity', header: 'Qty', align: 'right', render: (r) => `${r.quantity} ${r.unit}` },
    { key: 'total_amount', header: 'Total', align: 'right', render: (r) => <strong>{formatINR(r.total_amount)}</strong> },
    { key: 'balance_amount', header: 'Balance', align: 'right', render: (r) => <span className={Number(r.balance_amount) > 0 ? 'font-bold text-rose-600' : 'text-emerald-700'}>{formatINR(r.balance_amount)}</span> },
    { key: 'status', header: t('status'), align: 'center', render: (r) => <StatusBadge status={r.status} /> },
  ];

  const supCols: ColumnDef<any>[] = [
    { key: 'supplier_code', header: 'Code', render: (r) => <span className="font-semibold text-emerald-800">{r.supplier_code}</span> },
    { key: 'name', header: 'Supplier Name' },
    { key: 'category', header: 'Category', render: (r) => <Badge variant="amber">{r.category}</Badge> },
    { key: 'mobile', header: 'Mobile' },
    { key: 'gstin', header: 'GSTIN' },
    { key: 'total_purchased', header: 'Total Purchases', align: 'right', render: (r) => formatINR(r.total_purchased) },
    { key: 'outstanding_balance', header: 'Payable', align: 'right', render: (r) => <span className={Number(r.outstanding_balance) > 0 ? 'font-bold text-rose-600' : 'text-emerald-700'}>{formatINR(r.outstanding_balance)}</span> },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{t('nav_suppliers')}</h1>
          <p className="text-sm text-muted-foreground">Gunny/BOPP bags, diesel, lubricants, spare parts & supplier payables</p>
        </div>
        {hasPermission('suppliers', 'create') && (
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => { setSupForm((f) => ({ ...f, supplier_code: `SUP-${String(suppliers.length + 1).padStart(3, '0')}` })); setSupOpen(true); }}><Plus className="h-4 w-4" /> Supplier</Button>
            <Button onClick={() => { setPoForm((f) => ({ ...f, supplier_id: suppliers[0]?.id || '' })); setPoOpen(true); }}><Plus className="h-4 w-4" /> New Purchase / GRN</Button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard title="Active Suppliers" value={String(suppliers.length)} icon={Truck} tone="emerald" />
        <StatCard title="Total Stores Purchased" value={formatINR(totalPur)} icon={Package} tone="amber" />
        <StatCard title="Supplier Payables" value={formatINR(totalDue)} icon={IndianRupee} tone="rose" />
      </div>

      <div className="flex bg-white border rounded-lg p-1 w-fit">
        <button onClick={() => setTab('purchases')} className={`px-3.5 py-1.5 text-xs font-semibold rounded-md ${tab === 'purchases' ? 'bg-emerald-700 text-white' : 'text-slate-600'}`}>PO & Goods Receipts</button>
        <button onClick={() => setTab('suppliers')} className={`px-3.5 py-1.5 text-xs font-semibold rounded-md ${tab === 'suppliers' ? 'bg-emerald-700 text-white' : 'text-slate-600'}`}>Supplier Directory</button>
      </div>

      {tab === 'purchases' ? (
        <DataTable data={purchases} columns={poCols} loading={loading} title="Supplier Purchases" exportFilename="supplier-purchases" />
      ) : (
        <DataTable data={suppliers} columns={supCols} loading={loading} title="Suppliers" exportFilename="suppliers" />
      )}

      <Modal open={supOpen} onClose={() => setSupOpen(false)} title="Add Non-Paddy Supplier">
        <form onSubmit={saveSupplier} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="space-y-1"><Label>Code *</Label><Input required value={supForm.supplier_code} onChange={(e) => setSupForm({ ...supForm, supplier_code: e.target.value })} /></div>
          <div className="space-y-1"><Label>Name *</Label><Input required value={supForm.name} onChange={(e) => setSupForm({ ...supForm, name: e.target.value })} /></div>
          <div className="space-y-1"><Label>Mobile *</Label><Input required value={supForm.mobile} onChange={(e) => setSupForm({ ...supForm, mobile: e.target.value })} /></div>
          <div className="space-y-1"><Label>Category</Label><Select value={supForm.category} onChange={(e) => setSupForm({ ...supForm, category: e.target.value })}><option>Packing Bags</option><option>Gunny Bags</option><option>Diesel & Fuel</option><option>Machinery Spares</option><option>Lubricants</option><option>Maintenance</option></Select></div>
          <div className="space-y-1"><Label>GSTIN</Label><Input value={supForm.gstin} onChange={(e) => setSupForm({ ...supForm, gstin: e.target.value })} /></div>
          <div className="space-y-1"><Label>Address</Label><Input value={supForm.address} onChange={(e) => setSupForm({ ...supForm, address: e.target.value })} /></div>
          <div className="sm:col-span-2 flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setSupOpen(false)}>{t('cancel')}</Button><Button type="submit">{t('save')}</Button></div>
        </form>
      </Modal>

      <Modal open={poOpen} onClose={() => setPoOpen(false)} title="New Non-Paddy Purchase (PO + GRN)">
        <form onSubmit={savePurchase} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="space-y-1"><Label>Date *</Label><Input type="date" required value={poForm.purchase_date} onChange={(e) => setPoForm({ ...poForm, purchase_date: e.target.value })} /></div>
          <div className="space-y-1"><Label>Supplier *</Label><Select required value={poForm.supplier_id} onChange={(e) => setPoForm({ ...poForm, supplier_id: e.target.value })}>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></div>
          <div className="space-y-1"><Label>Category</Label><Select value={poForm.item_category} onChange={(e) => setPoForm({ ...poForm, item_category: e.target.value })}><option>Packing Bags</option><option>Gunny Bags</option><option>Diesel & Fuel</option><option>Machinery Spares</option><option>Lubricants</option></Select></div>
          <div className="space-y-1"><Label>Description *</Label><Input required value={poForm.description} onChange={(e) => setPoForm({ ...poForm, description: e.target.value })} /></div>
          <div className="space-y-1"><Label>Quantity *</Label><Input type="number" step="0.01" required value={poForm.quantity} onChange={(e) => setPoForm({ ...poForm, quantity: e.target.value })} /></div>
          <div className="space-y-1"><Label>Unit</Label><Input value={poForm.unit} onChange={(e) => setPoForm({ ...poForm, unit: e.target.value })} placeholder="nos / litres / sets" /></div>
          <div className="space-y-1"><Label>Unit Rate (₹) *</Label><Input type="number" step="0.01" required value={poForm.unit_rate} onChange={(e) => setPoForm({ ...poForm, unit_rate: e.target.value })} /></div>
          <div className="space-y-1"><Label>GST (₹)</Label><Input type="number" step="0.01" value={poForm.gst_amount} onChange={(e) => setPoForm({ ...poForm, gst_amount: e.target.value })} /></div>
          <div className="space-y-1"><Label>Paid Now (₹)</Label><Input type="number" step="0.01" value={poForm.paid_amount} onChange={(e) => setPoForm({ ...poForm, paid_amount: e.target.value })} /></div>
          <div className="space-y-1"><Label>Payment Mode</Label><Select value={poForm.payment_mode} onChange={(e) => setPoForm({ ...poForm, payment_mode: e.target.value })}><option value="bank">Bank</option><option value="cash">Cash</option><option value="upi">UPI</option></Select></div>
          <div className="sm:col-span-2 flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setPoOpen(false)}>{t('cancel')}</Button><Button type="submit">Record PO & GRN</Button></div>
        </form>
      </Modal>
    </div>
  );
}
