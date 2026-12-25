import React, { useEffect, useState } from 'react';
import { ArrowRightLeft, ClipboardCheck, Warehouse, AlertTriangle } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/authStore';
import { useAppStore } from '@/store/appStore';
import { formatDate, formatINR, formatWeight } from '@/lib/formatters';
import { DataTable, ColumnDef } from '@/components/common/DataTable';
import { StatCard } from '@/components/common/StatCard';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { Input, Label, Select } from '@/components/ui/input';
import { Badge, StatusBadge } from '@/components/ui/badge';

export function PaddyStockPage({ mode = 'paddy' }: { mode?: 'paddy' | 'finished_goods' | 'byproducts' }) {
  const { hasPermission } = useAuthStore();
  const { weightUnit, t, toast } = useAppStore();
  const [batches, setBatches] = useState<any[]>([]);
  const [txns, setTxns] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'batches' | 'history'>('batches');
  const [moveBatch, setMoveBatch] = useState<any>(null);
  const [moveAction, setMoveAction] = useState<'transfer' | 'adjustment_in' | 'adjustment_out' | 'physical_audit'>('transfer');
  const [moveForm, setMoveForm] = useState({ target_warehouse_id: '', quantity_qtl: '', bag_count: '0', notes: '' });

  const kindFilter = mode === 'paddy' ? 'paddy' : mode === 'byproducts' ? 'byproduct' : 'finished_rice';
  const title = mode === 'paddy' ? t('nav_paddy_stock') : mode === 'byproducts' ? t('nav_byproducts') : t('nav_finished_goods');

  const load = async () => {
    setLoading(true);
    const [bRes, txRes, whRes] = await Promise.all([
      supabase
        .from('inventory_batches')
        .select('*, products!inner(name, sku, variety, grade, bag_size_kg, low_stock_threshold_qtl, default_rate, product_categories!inner(kind)), warehouses(name, code)')
        .eq('products.product_categories.kind', kindFilter)
        .order('purchase_date', { ascending: false }),
      supabase
        .from('inventory_transactions')
        .select('*, products!inner(name, product_categories!inner(kind)), warehouses(name)')
        .eq('products.product_categories.kind', kindFilter)
        .order('txn_date', { ascending: false })
        .limit(100),
      supabase.from('warehouses').select('*').eq('is_active', true),
    ]);
    setBatches(bRes.data || []);
    setTxns(txRes.data || []);
    setWarehouses(whRes.data || []);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, [kindFilter]);

  const handleMove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moveBatch) return;
    const { error } = await supabase.rpc('rpc_stock_movement', {
      p_action: moveAction,
      p_batch_id: moveBatch.id,
      p_target_warehouse_id: moveAction === 'transfer' ? moveForm.target_warehouse_id : null,
      p_quantity_qtl: Number(moveForm.quantity_qtl),
      p_bag_count: Number(moveForm.bag_count || 0),
      p_notes: moveForm.notes || moveAction,
    });
    if (error) return toast(error.message, 'error');
    toast('Inventory movement posted atomically.');
    setMoveBatch(null);
    load();
  };

  const activeBatches = batches.filter((b) => b.status === 'active');
  const totalQty = activeBatches.reduce((s, b) => s + Number(b.quantity_qtl || 0), 0);
  const totalVal = activeBatches.reduce((s, b) => s + Number(b.quantity_qtl || 0) * Number(b.avg_cost_per_qtl || 0), 0);
  const lowAlerts = activeBatches.filter((b) => Number(b.quantity_qtl) < Number(b.products?.low_stock_threshold_qtl || 0)).length;

  const batchCols: ColumnDef<any>[] = [
    { key: 'batch_no', header: 'Batch No', render: (r) => <span className="font-semibold text-emerald-800">{r.batch_no}</span> },
    { key: 'product', header: 'Product / Variety', render: (r) => <div><p className="font-semibold">{r.products?.name}</p><p className="text-[11px] text-muted-foreground">{r.variety || r.products?.variety} • {r.season || 'General'}</p></div>, exportValue: (r) => r.products?.name },
    { key: 'warehouse', header: 'Godown', render: (r) => r.warehouses?.name || '-', exportValue: (r) => r.warehouses?.name },
    { key: 'purchase_date', header: 'Date', render: (r) => formatDate(r.purchase_date) },
    ...(mode === 'paddy' ? [{ key: 'moisture_pct', header: 'Moisture', align: 'right' as const, render: (r: any) => (r.moisture_pct != null ? `${r.moisture_pct}%` : '-') }] : []),
    { key: 'quantity_qtl', header: 'Closing Qty', align: 'right', render: (r) => <strong className="text-slate-900">{formatWeight(r.quantity_qtl, weightUnit)}</strong>, exportValue: (r) => r.quantity_qtl },
    { key: 'bag_count', header: 'Bags', align: 'right', render: (r) => r.bag_count || '-' },
    { key: 'valuation', header: 'Valuation', align: 'right', render: (r) => formatINR(Number(r.quantity_qtl) * Number(r.avg_cost_per_qtl)), exportValue: (r) => Number(r.quantity_qtl) * Number(r.avg_cost_per_qtl) },
    { key: 'status', header: t('status'), align: 'center', render: (r) => <StatusBadge status={r.status} /> },
    {
      key: 'actions',
      header: t('actions'),
      align: 'center',
      render: (r) =>
        hasPermission('inventory', 'edit') && r.status === 'active' ? (
          <div className="flex items-center justify-center gap-1">
            <Button variant="ghost" size="icon" title="Transfer / Adjust" onClick={() => { setMoveBatch(r); setMoveAction('transfer'); setMoveForm({ target_warehouse_id: warehouses.find((w) => w.id !== r.warehouse_id)?.id || '', quantity_qtl: '', bag_count: '0', notes: '' }); }}>
              <ArrowRightLeft className="h-4 w-4 text-sky-600" />
            </Button>
            <Button variant="ghost" size="icon" title="Physical Audit" onClick={() => { setMoveBatch(r); setMoveAction('physical_audit'); setMoveForm({ target_warehouse_id: '', quantity_qtl: String(r.quantity_qtl), bag_count: String(r.bag_count || 0), notes: 'Physical count verified' }); }}>
              <ClipboardCheck className="h-4 w-4 text-emerald-700" />
            </Button>
          </div>
        ) : null,
    },
  ];

  const txCols: ColumnDef<any>[] = [
    { key: 'txn_date', header: 'Date', render: (r) => formatDate(r.txn_date) },
    { key: 'txn_type', header: 'Type', render: (r) => <Badge variant={r.direction === 'IN' ? 'default' : 'amber'}>{r.txn_type.replace(/_/g, ' ')}</Badge> },
    { key: 'product', header: 'Product', render: (r) => r.products?.name || '-', exportValue: (r) => r.products?.name },
    { key: 'warehouse', header: 'Godown', render: (r) => r.warehouses?.name || '-', exportValue: (r) => r.warehouses?.name },
    { key: 'direction', header: 'Dir', align: 'center', render: (r) => <span className={r.direction === 'IN' ? 'font-bold text-emerald-700' : 'font-bold text-rose-600'}>{r.direction}</span> },
    { key: 'quantity_qtl', header: 'Quantity', align: 'right', render: (r) => formatWeight(r.quantity_qtl, weightUnit), exportValue: (r) => r.quantity_qtl },
    { key: 'notes', header: 'Notes' },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
          <p className="text-sm text-muted-foreground">Godown-wise batches, transfers, adjustments, physical verification & valuation</p>
        </div>
        <div className="flex bg-white border rounded-lg p-1">
          <button onClick={() => setTab('batches')} className={`px-3 py-1.5 text-xs font-semibold rounded-md ${tab === 'batches' ? 'bg-emerald-700 text-white' : 'text-slate-600'}`}>Stock Batches</button>
          <button onClick={() => setTab('history')} className={`px-3 py-1.5 text-xs font-semibold rounded-md ${tab === 'history' ? 'bg-emerald-700 text-white' : 'text-slate-600'}`}>Movement History</button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard title="Active Closing Stock" value={formatWeight(totalQty, weightUnit)} icon={Warehouse} tone="emerald" />
        <StatCard title="Stock Valuation" value={formatINR(totalVal)} icon={ClipboardCheck} tone="amber" />
        <StatCard title="Low Stock Batches" value={String(lowAlerts)} icon={AlertTriangle} tone={lowAlerts > 0 ? 'rose' : 'sky'} />
      </div>

      {tab === 'batches' ? (
        <DataTable data={batches} columns={batchCols} loading={loading} title={`${title} Batches`} exportFilename={`${kindFilter}-stock`} />
      ) : (
        <DataTable data={txns} columns={txCols} loading={loading} title={`${title} Movements`} exportFilename={`${kindFilter}-movements`} />
      )}

      <Modal open={Boolean(moveBatch)} onClose={() => setMoveBatch(null)} title={`Stock Operation — ${moveBatch?.batch_no}`} size="md">
        <form onSubmit={handleMove} className="space-y-3.5">
          <div className="space-y-1">
            <Label>Action</Label>
            <Select value={moveAction} onChange={(e) => setMoveAction(e.target.value as any)}>
              <option value="transfer">Godown-to-Godown Transfer</option>
              <option value="adjustment_in">Stock Adjustment (+ IN)</option>
              <option value="adjustment_out">Stock Adjustment (- OUT)</option>
              <option value="physical_audit">Physical Stock Verification</option>
            </Select>
          </div>
          {moveAction === 'transfer' && (
            <div className="space-y-1">
              <Label>Target Warehouse *</Label>
              <Select required value={moveForm.target_warehouse_id} onChange={(e) => setMoveForm({ ...moveForm, target_warehouse_id: e.target.value })}>
                <option value="">Select Godown</option>
                {warehouses.filter((w) => w.id !== moveBatch?.warehouse_id).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </Select>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1"><Label>Quantity (Quintals) *</Label><Input type="number" step="0.01" required value={moveForm.quantity_qtl} onChange={(e) => setMoveForm({ ...moveForm, quantity_qtl: e.target.value })} /></div>
            <div className="space-y-1"><Label>Bag Count</Label><Input type="number" value={moveForm.bag_count} onChange={(e) => setMoveForm({ ...moveForm, bag_count: e.target.value })} /></div>
          </div>
          <div className="space-y-1"><Label>Audit Reason / Notes *</Label><Input required value={moveForm.notes} onChange={(e) => setMoveForm({ ...moveForm, notes: e.target.value })} /></div>
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setMoveBatch(null)}>{t('cancel')}</Button><Button type="submit">Post Movement</Button></div>
        </form>
      </Modal>
    </div>
  );
}
