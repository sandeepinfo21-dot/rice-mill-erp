import React, { useEffect, useState } from 'react';
import { Plus, Factory, CheckCircle2, AlertTriangle, TrendingUp } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Legend } from 'recharts';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/authStore';
import { useAppStore } from '@/store/appStore';
import { formatDate, formatWeight, todayISO } from '@/lib/formatters';
import { DataTable, ColumnDef } from '@/components/common/DataTable';
import { StatCard } from '@/components/common/StatCard';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label, Select } from '@/components/ui/input';
import { Badge, StatusBadge } from '@/components/ui/badge';

export function ProductionPage() {
  const { hasPermission } = useAuthStore();
  const { weightUnit, t, toast } = useAppStore();
  const [batches, setBatches] = useState<any[]>([]);
  const [paddyBatches, setPaddyBatches] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [machinery, setMachinery] = useState<any[]>([]);
  const [settings, setSettings] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);

  const [form, setForm] = useState({
    production_date: todayISO(),
    input_batch_id: '',
    machine_id: '',
    machine_line: 'Line A - Raw Milling',
    operator_name: 'Koteswara Rao V',
    input_qty_qtl: '100',
    rice_type: 'raw_rice',
    rice_product_id: '',
    rice_qty: '65',
    broken_qty: '8',
    bran_qty: '5',
    husk_qty: '20',
    loss_qty: '2',
    notes: '',
  });

  const load = async () => {
    setLoading(true);
    const [pbRes, inRes, prdRes, whRes, mRes, setRes] = await Promise.all([
      supabase.from('production_batches').select('*, production_outputs(*)').order('production_date', { ascending: false }),
      supabase.from('inventory_batches').select('*, products!inner(name, variety, product_categories!inner(kind))').eq('products.product_categories.kind', 'paddy').eq('status', 'active').gt('quantity_qtl', 0),
      supabase.from('products').select('*, product_categories!inner(kind)'),
      supabase.from('warehouses').select('*'),
      supabase.from('machinery').select('*'),
      supabase.from('application_settings').select('*').limit(1).maybeSingle(),
    ]);
    setBatches(pbRes.data || []);
    setPaddyBatches(inRes.data || []);
    setProducts(prdRes.data || []);
    setWarehouses(whRes.data || []);
    setMachinery(mRes.data || []);
    setSettings(setRes.data);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const applyExpectedRecovery = (inputQty: number) => {
    const r = Number(settings?.expected_rice_pct ?? 65) / 100;
    const brk = Number(settings?.expected_broken_pct ?? 8) / 100;
    const brn = Number(settings?.expected_bran_pct ?? 5) / 100;
    const hsk = Number(settings?.expected_husk_pct ?? 20) / 100;
    const loss = Number(settings?.expected_loss_pct ?? 2) / 100;
    setForm((f) => ({
      ...f,
      input_qty_qtl: String(inputQty),
      rice_qty: (inputQty * r).toFixed(2),
      broken_qty: (inputQty * brk).toFixed(2),
      bran_qty: (inputQty * brn).toFixed(2),
      husk_qty: (inputQty * hsk).toFixed(2),
      loss_qty: (inputQty * loss).toFixed(2),
    }));
  };

  const riceProducts = products.filter((p) => p.product_categories?.kind === 'finished_rice');
  const brokenProd = products.find((p) => p.sku === 'BYP-BRK');
  const branProd = products.find((p) => p.sku === 'BYP-BRN');
  const huskProd = products.find((p) => p.sku === 'BYP-HSK');
  const fgWh = warehouses.find((w) => w.warehouse_type === 'finished_goods') || warehouses[0];
  const bypWh = warehouses.find((w) => w.warehouse_type === 'byproduct') || warehouses[0];

  const inp = Number(form.input_qty_qtl || 0);
  const outSum = Number(form.rice_qty || 0) + Number(form.broken_qty || 0) + Number(form.bran_qty || 0) + Number(form.husk_qty || 0);
  const loss = Number(form.loss_qty || 0);
  const diff = inp - (outSum + loss);
  const balanced = Math.abs(diff) <= 0.05 && inp > 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!balanced) return toast(`Mass balance mismatch: Difference is ${diff.toFixed(2)} Qtl`, 'error');
    const inBatch = paddyBatches.find((b) => b.id === form.input_batch_id);
    if (!inBatch) return toast('Select an active paddy batch', 'error');

    const outputs = [
      {
        product_id: form.rice_product_id || riceProducts[0]?.id,
        warehouse_id: fgWh?.id,
        output_type: form.rice_type,
        quantity_qtl: Number(form.rice_qty),
        bag_count: Math.round((Number(form.rice_qty) * 100) / 25),
        valuation_rate: 4400,
      },
      brokenProd && {
        product_id: brokenProd.id,
        warehouse_id: bypWh?.id,
        output_type: 'broken_rice',
        quantity_qtl: Number(form.broken_qty),
        bag_count: Math.round((Number(form.broken_qty) * 100) / 50),
        valuation_rate: 2400,
      },
      branProd && {
        product_id: branProd.id,
        warehouse_id: bypWh?.id,
        output_type: 'bran',
        quantity_qtl: Number(form.bran_qty),
        bag_count: Math.round((Number(form.bran_qty) * 100) / 50),
        valuation_rate: 2200,
      },
      huskProd && {
        product_id: huskProd.id,
        warehouse_id: bypWh?.id,
        output_type: 'husk',
        quantity_qtl: Number(form.husk_qty),
        bag_count: 0,
        valuation_rate: 520,
      },
    ].filter(Boolean);

    const { error } = await supabase.rpc('rpc_create_production_batch', {
      p_production_date: form.production_date,
      p_paddy_variety: inBatch.variety || inBatch.products?.variety || 'Mixed',
      p_machine_id: form.machine_id || null,
      p_machine_line: form.machine_line,
      p_operator_name: form.operator_name,
      p_start_time: new Date().toISOString(),
      p_end_time: new Date().toISOString(),
      p_input_batch_id: form.input_batch_id,
      p_input_qty_qtl: inp,
      p_processing_loss_qtl: loss,
      p_outputs: outputs,
      p_notes: form.notes,
    });
    if (error) return toast(error.message, 'error');
    toast('Production batch completed! Paddy consumed & finished/byproduct stock added.');
    setModalOpen(false);
    load();
  };

  const totalInput = batches.reduce((s, b) => s + Number(b.total_input_qtl || 0), 0);
  const totalOut = batches.reduce((s, b) => s + Number(b.total_output_qtl || 0), 0);
  const avgRec = batches.length ? (batches.reduce((s, b) => s + Number(b.rice_recovery_pct || 0), 0) / batches.length).toFixed(2) : '65.00';

  const columns: ColumnDef<any>[] = [
    { key: 'batch_no', header: 'Batch ID', render: (r) => <span className="font-semibold text-emerald-800">{r.batch_no}</span> },
    { key: 'production_date', header: t('date'), render: (r) => formatDate(r.production_date) },
    { key: 'paddy_variety', header: 'Variety / Line', render: (r) => <div><p className="font-medium">{r.paddy_variety}</p><p className="text-[11px] text-muted-foreground">{r.machine_line}</p></div> },
    { key: 'total_input_qtl', header: 'Input Paddy', align: 'right', render: (r) => formatWeight(r.total_input_qtl, weightUnit), exportValue: (r) => r.total_input_qtl },
    { key: 'rice_recovery_pct', header: 'Rice %', align: 'right', render: (r) => <Badge variant="default">{r.rice_recovery_pct}%</Badge> },
    { key: 'broken_pct', header: 'Broken %', align: 'right', render: (r) => `${r.broken_pct}%` },
    { key: 'bran_pct', header: 'Bran %', align: 'right', render: (r) => `${r.bran_pct}%` },
    { key: 'husk_pct', header: 'Husk %', align: 'right', render: (r) => `${r.husk_pct}%` },
    { key: 'loss_pct', header: 'Loss %', align: 'right', render: (r) => <span className="text-rose-600 font-semibold">{r.loss_pct}%</span> },
    { key: 'status', header: t('status'), align: 'center', render: (r) => <StatusBadge status={r.status} /> },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{t('nav_production')}</h1>
          <p className="text-sm text-muted-foreground">Convert raw paddy into rice & byproducts with strict Input = Output + Loss reconciliation</p>
        </div>
        {hasPermission('production', 'create') && (
          <Button onClick={() => {
            setForm((f) => ({ ...f, input_batch_id: paddyBatches[0]?.id || '', rice_product_id: riceProducts[0]?.id || '', machine_id: machinery[0]?.id || '' }));
            setModalOpen(true);
          }}>
            <Plus className="h-4 w-4" /> New Milling Batch
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard title="Total Paddy Milled" value={formatWeight(totalInput, weightUnit)} icon={Factory} tone="amber" />
        <StatCard title="Total Finished + Byproducts" value={formatWeight(totalOut, weightUnit)} icon={CheckCircle2} tone="emerald" />
        <StatCard title="Average Head Rice Recovery" value={`${avgRec}%`} subtitle={`Target: ${settings?.expected_rice_pct ?? 65}%`} icon={TrendingUp} tone="sky" />
      </div>

      <Card>
        <CardHeader><CardTitle>Batch-wise Yield & Recovery (%)</CardTitle></CardHeader>
        <CardContent className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={batches.slice(0, 8).reverse()}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="batch_no" tick={{ fontSize: 11 }} />
              <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend />
              <Bar dataKey="rice_recovery_pct" stackId="a" name="Rice %" fill="#059669" />
              <Bar dataKey="broken_pct" stackId="a" name="Broken %" fill="#d97706" />
              <Bar dataKey="bran_pct" stackId="a" name="Bran %" fill="#0284c7" />
              <Bar dataKey="husk_pct" stackId="a" name="Husk %" fill="#64748b" />
              <Bar dataKey="loss_pct" stackId="a" name="Loss %" fill="#e11d48" />
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      <DataTable data={batches} columns={columns} loading={loading} title="Production Milling Register" exportFilename="production-batches" />

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="New Milling / Production Batch" subtitle="Reconciles Input = Rice + Broken + Bran + Husk + Loss atomically" size="xl">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="space-y-1"><Label>Production Date *</Label><Input type="date" required value={form.production_date} onChange={(e) => setForm({ ...form, production_date: e.target.value })} /></div>
            <div className="space-y-1 sm:col-span-2">
              <Label>Input Raw Paddy Batch *</Label>
              <Select required value={form.input_batch_id} onChange={(e) => setForm({ ...form, input_batch_id: e.target.value })}>
                <option value="">Select Paddy Batch</option>
                {paddyBatches.map((b) => <option key={b.id} value={b.id}>{b.batch_no} — {b.products?.name} (Avail: {b.quantity_qtl} Qtl)</option>)}
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Machine / Line</Label>
              <Select value={form.machine_id} onChange={(e) => {
                const m = machinery.find((x) => x.id === e.target.value);
                setForm((f) => ({ ...f, machine_id: e.target.value, machine_line: m?.name || f.machine_line }));
              }}>
                {machinery.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </Select>
            </div>
            <div className="space-y-1"><Label>Operator *</Label><Input required value={form.operator_name} onChange={(e) => setForm({ ...form, operator_name: e.target.value })} /></div>
            <div className="space-y-1">
              <Label>Input Paddy (Qtl) *</Label>
              <div className="flex gap-1.5">
                <Input type="number" step="0.01" required value={form.input_qty_qtl} onChange={(e) => setForm({ ...form, input_qty_qtl: e.target.value })} />
                <Button type="button" variant="outline" size="sm" onClick={() => applyExpectedRecovery(Number(form.input_qty_qtl || 100))}>Auto %</Button>
              </div>
            </div>
            <div className="space-y-1">
              <Label>Finished Rice Product *</Label>
              <Select value={form.rice_product_id} onChange={(e) => setForm({ ...form, rice_product_id: e.target.value })}>
                {riceProducts.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Output Type</Label>
              <Select value={form.rice_type} onChange={(e) => setForm({ ...form, rice_type: e.target.value })}>
                <option value="raw_rice">Raw Rice</option>
                <option value="boiled_rice">Boiled / Steam Rice</option>
              </Select>
            </div>
            <div className="space-y-1"><Label>Rice Output (Qtl)</Label><Input type="number" step="0.01" value={form.rice_qty} onChange={(e) => setForm({ ...form, rice_qty: e.target.value })} /></div>
            <div className="space-y-1"><Label>Broken Rice (Qtl)</Label><Input type="number" step="0.01" value={form.broken_qty} onChange={(e) => setForm({ ...form, broken_qty: e.target.value })} /></div>
            <div className="space-y-1"><Label>Rice Bran (Qtl)</Label><Input type="number" step="0.01" value={form.bran_qty} onChange={(e) => setForm({ ...form, bran_qty: e.target.value })} /></div>
            <div className="space-y-1"><Label>Paddy Husk (Qtl)</Label><Input type="number" step="0.01" value={form.husk_qty} onChange={(e) => setForm({ ...form, husk_qty: e.target.value })} /></div>
            <div className="space-y-1"><Label>Processing Loss (Qtl)</Label><Input type="number" step="0.01" value={form.loss_qty} onChange={(e) => setForm({ ...form, loss_qty: e.target.value })} /></div>
          </div>

          <div className={`rounded-xl p-3.5 border flex flex-wrap items-center justify-between gap-2 text-xs ${balanced ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-rose-50 border-rose-200 text-rose-800'}`}>
            <div className="flex items-center gap-2 font-semibold">
              {balanced ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <AlertTriangle className="h-4 w-4 text-rose-600" />}
              <span>
                Input: {inp.toFixed(2)} Qtl | Outputs: {outSum.toFixed(2)} Qtl + Loss: {loss.toFixed(2)} Qtl = {(outSum + loss).toFixed(2)} Qtl
              </span>
            </div>
            <span className="font-bold">
              {balanced
                ? `Reconciled! Rice ${((Number(form.rice_qty) / inp) * 100).toFixed(1)}%`
                : `Difference: ${diff.toFixed(2)} Qtl`}
            </span>
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>{t('cancel')}</Button>
            <Button type="submit" disabled={!balanced}>Complete Milling Batch</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
