import React, { useEffect, useState } from 'react';
import { Plus, Printer, XCircle, ShoppingBasket, IndianRupee, Scale } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/authStore';
import { useAppStore } from '@/store/appStore';
import { convertToKg, formatDate, formatINR, formatWeight, todayISO, WeightUnit } from '@/lib/formatters';
import { printElementById } from '@/lib/exportUtils';
import { DataTable, ColumnDef } from '@/components/common/DataTable';
import { StatCard } from '@/components/common/StatCard';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { Input, Label, Select, Textarea } from '@/components/ui/input';
import { Badge, StatusBadge } from '@/components/ui/badge';

export function ProcurementPage() {
  const { organization, hasPermission } = useAuthStore();
  const { weightUnit, t, toast } = useAppStore();
  const [purchases, setPurchases] = useState<any[]>([]);
  const [farmers, setFarmers] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [paddyProducts, setPaddyProducts] = useState<any[]>([]);
  const [weighSlips, setWeighSlips] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [receipt, setReceipt] = useState<any>(null);

  const [form, setForm] = useState({
    purchase_date: todayISO(),
    farmer_id: '',
    warehouse_id: '',
    weighbridge_id: '',
    vehicle_no: '',
    season: 'Kharif',
    product_id: '',
    input_unit: 'kg' as WeightUnit,
    gross_weight: '',
    tare_weight: '0',
    moisture_pct: '14.0',
    quality_grade: 'Grade-A',
    rate_per_qtl: '2380',
    deductions_amount: '0',
    advance_paid: '0',
    payment_mode: 'bank',
    notes: '',
  });

  const load = async () => {
    setLoading(true);
    const [purRes, frmRes, whRes, prdRes, wbRes] = await Promise.all([
      supabase
        .from('paddy_purchases')
        .select('*, farmers(name, farmer_code, village, mobile), warehouses(name), purchase_items(*)')
        .order('purchase_date', { ascending: false }),
      supabase.rpc('rpc_get_farmers_list'),
      supabase.from('warehouses').select('*').in('warehouse_type', ['paddy', 'both']),
      supabase.from('products').select('*, product_categories!inner(kind)').eq('product_categories.kind', 'paddy'),
      supabase.from('weighbridge_entries').select('*').eq('status', 'completed'),
    ]);
    setPurchases(purRes.data || []);
    setFarmers(frmRes.data || []);
    setWarehouses(whRes.data || []);
    setPaddyProducts(prdRes.data || []);
    setWeighSlips(wbRes.data || []);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const grossKg = convertToKg(Number(form.gross_weight || 0), form.input_unit);
  const tareKg = convertToKg(Number(form.tare_weight || 0), form.input_unit);
  const netKg = Math.max(0, grossKg - tareKg);
  const netQtl = netKg / 100;
  const grossAmt = netQtl * Number(form.rate_per_qtl || 0);
  const finalPayable = Math.max(0, grossAmt - Number(form.deductions_amount || 0));
  const balanceAmt = Math.max(0, finalPayable - Number(form.advance_paid || 0));

  const onSelectWeighSlip = (wbId: string) => {
    const wb = weighSlips.find((w) => w.id === wbId);
    if (wb) {
      setForm((f) => ({
        ...f,
        weighbridge_id: wbId,
        farmer_id: wb.farmer_id || f.farmer_id,
        vehicle_no: wb.vehicle_no || f.vehicle_no,
        input_unit: 'kg',
        gross_weight: String(Math.max(wb.first_weight_kg || 0, wb.second_weight_kg || 0)),
        tare_weight: String(Math.min(wb.first_weight_kg || 0, wb.second_weight_kg || 0)),
      }));
    } else {
      setForm((f) => ({ ...f, weighbridge_id: '' }));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const prod = paddyProducts.find((p) => p.id === form.product_id);
    if (!prod) return toast('Select a paddy variety', 'error');

    const { error } = await supabase.rpc('rpc_create_paddy_purchase', {
      p_purchase_date: form.purchase_date,
      p_farmer_id: form.farmer_id,
      p_warehouse_id: form.warehouse_id,
      p_weighbridge_id: form.weighbridge_id || null,
      p_vehicle_no: form.vehicle_no,
      p_season: form.season,
      p_product_id: form.product_id,
      p_variety: prod.variety || prod.name,
      p_input_unit: form.input_unit,
      p_gross_weight_kg: grossKg,
      p_tare_weight_kg: tareKg,
      p_moisture_pct: Number(form.moisture_pct || 14),
      p_quality_grade: form.quality_grade,
      p_rate_per_qtl: Number(form.rate_per_qtl),
      p_deductions_amount: Number(form.deductions_amount || 0),
      p_advance_paid: Number(form.advance_paid || 0),
      p_payment_mode: form.payment_mode,
      p_notes: form.notes,
    });
    if (error) return toast(error.message, 'error');
    toast('Paddy purchase recorded! Stock & accounting updated atomically.');
    setModalOpen(false);
    load();
  };

  const handleCancelPurchase = async (p: any) => {
    const reason = window.prompt(`Reason for cancelling ${p.purchase_no}? (Will reverse paddy stock & ledger)`);
    if (!reason) return;
    const { error } = await supabase.rpc('rpc_cancel_paddy_purchase', { p_purchase_id: p.id, p_reason: reason });
    if (error) return toast(error.message, 'error');
    toast(`Purchase ${p.purchase_no} cancelled & stock reversed.`);
    load();
  };

  const completed = purchases.filter((p) => p.status === 'completed');
  const totalQtl = completed.reduce((s, p) => s + Number(p.total_net_qtl || 0), 0);
  const totalAmt = completed.reduce((s, p) => s + Number(p.final_payable || 0), 0);
  const totalDue = completed.reduce((s, p) => s + Number(p.balance_amount || 0), 0);

  const columns: ColumnDef<any>[] = [
    { key: 'purchase_no', header: 'Purchase ID', render: (r) => <span className="font-semibold text-emerald-800">{r.purchase_no}</span> },
    { key: 'purchase_date', header: t('date'), render: (r) => formatDate(r.purchase_date) },
    { key: 'farmer', header: 'Farmer', render: (r) => r.farmers?.name || '-', exportValue: (r) => r.farmers?.name || '' },
    { key: 'variety', header: 'Variety / Season', render: (r) => <div><p className="font-medium">{r.purchase_items?.[0]?.variety || '-'}</p><p className="text-[11px] text-muted-foreground">{r.season} • Moisture {r.purchase_items?.[0]?.moisture_pct ?? '-'}%</p></div> },
    { key: 'total_net_qtl', header: 'Net Weight', align: 'right', render: (r) => formatWeight(r.total_net_qtl, weightUnit), exportValue: (r) => r.total_net_qtl },
    { key: 'final_payable', header: 'Payable', align: 'right', render: (r) => <span className="font-semibold">{formatINR(r.final_payable)}</span> },
    { key: 'balance_amount', header: 'Balance', align: 'right', render: (r) => <span className={Number(r.balance_amount) > 0 ? 'text-rose-600 font-semibold' : 'text-emerald-700'}>{formatINR(r.balance_amount)}</span> },
    { key: 'status', header: t('status'), align: 'center', render: (r) => <StatusBadge status={r.status} /> },
    {
      key: 'actions',
      header: t('actions'),
      align: 'center',
      render: (r) => (
        <div className="flex items-center justify-center gap-1">
          <Button variant="ghost" size="icon" onClick={() => setReceipt(r)} title="Print Receipt"><Printer className="h-4 w-4 text-slate-600" /></Button>
          {r.status === 'completed' && (hasPermission('procurement', 'approve') || hasPermission('procurement', 'delete')) && (
            <Button variant="ghost" size="icon" onClick={() => handleCancelPurchase(r)} title="Cancel & Reverse"><XCircle className="h-4 w-4 text-rose-600" /></Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{t('nav_procurement')}</h1>
          <p className="text-sm text-muted-foreground">Atomic paddy buying with auto weight conversion, moisture deductions & stock updates</p>
        </div>
        {hasPermission('procurement', 'create') && (
          <Button onClick={() => {
            setForm((f) => ({ ...f, farmer_id: farmers[0]?.id || '', warehouse_id: warehouses[0]?.id || '', product_id: paddyProducts[0]?.id || '', rate_per_qtl: String(paddyProducts[0]?.default_rate || 2380) }));
            setModalOpen(true);
          }}>
            <Plus className="h-4 w-4" /> New Paddy Purchase
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard title="Total Net Paddy Purchased" value={formatWeight(totalQtl, weightUnit)} icon={Scale} tone="amber" />
        <StatCard title="Total Procurement Value" value={formatINR(totalAmt)} icon={ShoppingBasket} tone="emerald" />
        <StatCard title="Pending Farmer Balance" value={formatINR(totalDue)} icon={IndianRupee} tone="rose" />
      </div>

      <DataTable data={purchases} columns={columns} loading={loading} title="Paddy Procurement Register" exportFilename="paddy-procurement" />

      {/* Purchase Entry Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="New Paddy Purchase Entry" subtitle="Automatically increases raw paddy stock and posts double-entry accounting" size="xl">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="space-y-1"><Label>Purchase Date *</Label><Input type="date" required value={form.purchase_date} onChange={(e) => setForm({ ...form, purchase_date: e.target.value })} /></div>
            <div className="space-y-1">
              <Label>Farmer *</Label>
              <Select required value={form.farmer_id} onChange={(e) => setForm({ ...form, farmer_id: e.target.value })}>
                <option value="">Select Farmer</option>
                {farmers.map((f) => <option key={f.id} value={f.id}>{f.name} ({f.farmer_code})</option>)}
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Link Weighbridge Slip</Label>
              <Select value={form.weighbridge_id} onChange={(e) => onSelectWeighSlip(e.target.value)}>
                <option value="">Manual Entry</option>
                {weighSlips.map((w) => <option key={w.id} value={w.id}>{w.slip_no} • {w.vehicle_no} ({w.net_weight_kg} kg)</option>)}
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Paddy Variety *</Label>
              <Select required value={form.product_id} onChange={(e) => {
                const p = paddyProducts.find((x) => x.id === e.target.value);
                setForm({ ...form, product_id: e.target.value, rate_per_qtl: String(p?.default_rate || form.rate_per_qtl) });
              }}>
                <option value="">Select Variety</option>
                {paddyProducts.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Godown / Warehouse *</Label>
              <Select required value={form.warehouse_id} onChange={(e) => setForm({ ...form, warehouse_id: e.target.value })}>
                <option value="">Select Godown</option>
                {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Season</Label>
              <Select value={form.season} onChange={(e) => setForm({ ...form, season: e.target.value })}>
                <option value="Kharif">Kharif</option>
                <option value="Rabi">Rabi</option>
              </Select>
            </div>
            <div className="space-y-1"><Label>Vehicle Number</Label><Input value={form.vehicle_no} onChange={(e) => setForm({ ...form, vehicle_no: e.target.value })} placeholder="TS05UC4821" /></div>
            <div className="space-y-1">
              <Label>Entry Weight Unit</Label>
              <Select value={form.input_unit} onChange={(e) => setForm({ ...form, input_unit: e.target.value as WeightUnit })}>
                <option value="kg">KG</option>
                <option value="quintal">Quintal (100 KG)</option>
                <option value="ton">Metric Ton (1000 KG)</option>
              </Select>
            </div>
            <div className="space-y-1"><Label>Quality Grade</Label><Select value={form.quality_grade} onChange={(e) => setForm({ ...form, quality_grade: e.target.value })}><option value="Grade-A">Grade-A</option><option value="FAQ">FAQ</option><option value="Sortex Grade">Sortex Grade</option><option value="Moisture Cut">Moisture Cut</option></Select></div>
            <div className="space-y-1"><Label>Gross Weight ({form.input_unit.toUpperCase()}) *</Label><Input type="number" step="0.01" required value={form.gross_weight} onChange={(e) => setForm({ ...form, gross_weight: e.target.value })} /></div>
            <div className="space-y-1"><Label>Tare Weight ({form.input_unit.toUpperCase()})</Label><Input type="number" step="0.01" value={form.tare_weight} onChange={(e) => setForm({ ...form, tare_weight: e.target.value })} /></div>
            <div className="space-y-1"><Label>Moisture (%)</Label><Input type="number" step="0.1" value={form.moisture_pct} onChange={(e) => setForm({ ...form, moisture_pct: e.target.value })} /></div>
            <div className="space-y-1"><Label>Rate per Quintal (₹) *</Label><Input type="number" step="0.01" required value={form.rate_per_qtl} onChange={(e) => setForm({ ...form, rate_per_qtl: e.target.value })} /></div>
            <div className="space-y-1"><Label>Deductions (₹ Moisture/Quality)</Label><Input type="number" step="0.01" value={form.deductions_amount} onChange={(e) => setForm({ ...form, deductions_amount: e.target.value })} /></div>
            <div className="space-y-1"><Label>Advance Paid (₹)</Label><Input type="number" step="0.01" value={form.advance_paid} onChange={(e) => setForm({ ...form, advance_paid: e.target.value })} /></div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-xs">
            <div><p className="text-emerald-700">Net Weight</p><p className="text-base font-bold text-emerald-950">{netQtl.toFixed(2)} Qtl ({netKg.toFixed(0)} KG)</p></div>
            <div><p className="text-emerald-700">Gross Amount</p><p className="text-base font-bold text-emerald-950">{formatINR(grossAmt)}</p></div>
            <div><p className="text-emerald-700">Final Payable</p><p className="text-base font-bold text-emerald-900">{formatINR(finalPayable)}</p></div>
            <div><p className="text-rose-700">Balance Due</p><p className="text-base font-bold text-rose-700">{formatINR(balanceAmt)}</p></div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1"><Label>Advance Payment Mode</Label><Select value={form.payment_mode} onChange={(e) => setForm({ ...form, payment_mode: e.target.value })}><option value="cash">Cash</option><option value="bank">Bank / NEFT</option><option value="upi">UPI</option></Select></div>
            <div className="space-y-1"><Label>Notes</Label><Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="min-h-[40px]" /></div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>{t('cancel')}</Button>
            <Button type="submit">Save Purchase & Update Stock</Button>
          </div>
        </form>
      </Modal>

      {/* Printable Purchase Receipt Modal */}
      <Modal open={Boolean(receipt)} onClose={() => setReceipt(null)} title="Paddy Purchase Receipt" size="md">
        {receipt && (
          <div>
            <div id="printable-area" className="space-y-4 p-2 text-sm">
              <div className="text-center border-b pb-3">
                <h3 className="text-lg font-bold text-emerald-900">{organization?.name}</h3>
                <p className="text-xs text-slate-600">{organization?.address}, {organization?.city} • GSTIN: {organization?.gstin}</p>
                <Badge variant="default" className="mt-2">PADDY PROCUREMENT RECEIPT</Badge>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <p><strong>Receipt No:</strong> {receipt.purchase_no}</p>
                <p className="text-right"><strong>Date:</strong> {formatDate(receipt.purchase_date)}</p>
                <p><strong>Farmer:</strong> {receipt.farmers?.name}</p>
                <p className="text-right"><strong>Village:</strong> {receipt.farmers?.village}</p>
                <p><strong>Vehicle:</strong> {receipt.vehicle_no || '-'}</p>
                <p className="text-right"><strong>Godown:</strong> {receipt.warehouses?.name}</p>
              </div>
              <table className="w-full text-xs border">
                <thead className="bg-slate-100"><tr><th className="p-2 text-left">Variety</th><th className="p-2 text-right">Net Qtl</th><th className="p-2 text-right">Moisture</th><th className="p-2 text-right">Rate/Qtl</th><th className="p-2 text-right">Amount</th></tr></thead>
                <tbody>
                  {(receipt.purchase_items || []).map((it: any) => (
                    <tr key={it.id} className="border-t">
                      <td className="p-2">{it.variety}</td>
                      <td className="p-2 text-right">{it.net_weight_qtl}</td>
                      <td className="p-2 text-right">{it.moisture_pct}%</td>
                      <td className="p-2 text-right">{formatINR(it.rate_per_qtl)}</td>
                      <td className="p-2 text-right font-semibold">{formatINR(it.line_amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="text-xs space-y-1 text-right border-t pt-2">
                <p>Gross Amount: <strong>{formatINR(receipt.gross_amount)}</strong></p>
                <p>Deductions: <strong>-{formatINR(receipt.deductions_amount)}</strong></p>
                <p className="text-sm text-emerald-900">Final Payable: <strong>{formatINR(receipt.final_payable)}</strong></p>
                <p>Advance Paid: {formatINR(receipt.advance_paid)} • Balance Due: <strong>{formatINR(receipt.balance_amount)}</strong></p>
              </div>
            </div>
            <div className="flex justify-end gap-2 mt-4 no-print">
              <Button variant="outline" onClick={() => setReceipt(null)}>{t('close')}</Button>
              <Button onClick={() => printElementById(receipt.purchase_no)}><Printer className="h-4 w-4" /> {t('print')}</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
