import React, { useEffect, useState } from 'react';
import { Plus, Printer, Scale, Edit2, CheckCircle2, Cpu } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/authStore';
import { useAppStore } from '@/store/appStore';
import { printElementById } from '@/lib/exportUtils';
import { DataTable, ColumnDef } from '@/components/common/DataTable';
import { StatCard } from '@/components/common/StatCard';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { Input, Label, Select } from '@/components/ui/input';
import { Badge, StatusBadge } from '@/components/ui/badge';

export function WeighbridgePage() {
  const { organization, hasPermission } = useAuthStore();
  const { t, toast } = useAppStore();
  const [entries, setEntries] = useState<any[]>([]);
  const [farmers, setFarmers] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [slipModal, setSlipModal] = useState<any>(null);
  const [secondModal, setSecondModal] = useState<any>(null);
  const [secondWeight, setSecondWeight] = useState('');
  const [correctModal, setCorrectModal] = useState<any>(null);
  const [corrForm, setCorrForm] = useState({ first_weight_kg: '', second_weight_kg: '', reason: '' });

  const [form, setForm] = useState({
    vehicle_no: '',
    party_type: 'farmer',
    farmer_id: '',
    supplier_id: '',
    driver_name: '',
    material_desc: 'Sona Masoori Paddy',
    first_weight_kg: '',
  });

  const load = async () => {
    setLoading(true);
    const [wbRes, frmRes, supRes] = await Promise.all([
      supabase.from('weighbridge_entries').select('*, farmers(name), suppliers(name)').order('first_weight_at', { ascending: false }),
      supabase.rpc('rpc_get_farmers_list'),
      supabase.from('suppliers').select('id, name'),
    ]);
    setEntries(wbRes.data || []);
    setFarmers(frmRes.data || []);
    setSuppliers(supRes.data || []);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const handleFirstWeight = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!organization) return;
    const slipNo = `WB-${new Date().getFullYear()}-${String(entries.length + 1).padStart(3, '0')}`;
    const { error } = await supabase.from('weighbridge_entries').insert({
      organization_id: organization.id,
      slip_no: slipNo,
      vehicle_no: form.vehicle_no.toUpperCase(),
      party_type: form.party_type,
      farmer_id: form.party_type === 'farmer' ? form.farmer_id || null : null,
      supplier_id: form.party_type === 'supplier' ? form.supplier_id || null : null,
      driver_name: form.driver_name,
      material_desc: form.material_desc,
      first_weight_kg: Number(form.first_weight_kg),
      status: 'first_weight',
    });
    if (error) return toast(error.message, 'error');
    toast(`Weighment slip ${slipNo} created (1st weight recorded).`);
    setModalOpen(false);
    load();
  };

  const handleSecondWeight = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!secondModal) return;
    const { error } = await supabase
      .from('weighbridge_entries')
      .update({
        second_weight_kg: Number(secondWeight),
        second_weight_at: new Date().toISOString(),
        status: 'completed',
      })
      .eq('id', secondModal.id);
    if (error) return toast(error.message, 'error');
    toast('Second weight recorded & net weight calculated automatically.');
    setSecondModal(null);
    setSecondWeight('');
    load();
  };

  const handleCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!correctModal || !organization) return;
    const { error } = await supabase
      .from('weighbridge_entries')
      .update({
        first_weight_kg: Number(corrForm.first_weight_kg),
        second_weight_kg: corrForm.second_weight_kg ? Number(corrForm.second_weight_kg) : null,
        is_manual_corrected: true,
        correction_reason: corrForm.reason,
      })
      .eq('id', correctModal.id);
    if (error) return toast(error.message, 'error');
    await supabase.from('audit_logs').insert({
      organization_id: organization.id,
      action: 'manual_weight_correction',
      module: 'weighbridge',
      record_id: correctModal.id,
      reason: corrForm.reason,
      old_values: { first: correctModal.first_weight_kg, second: correctModal.second_weight_kg },
      new_values: { first: Number(corrForm.first_weight_kg), second: Number(corrForm.second_weight_kg || 0) },
    });
    toast('Weight corrected with full audit trail.');
    setCorrectModal(null);
    load();
  };

  const columns: ColumnDef<any>[] = [
    { key: 'slip_no', header: 'Slip No', render: (r) => <span className="font-semibold text-emerald-800">{r.slip_no}</span> },
    { key: 'vehicle_no', header: 'Vehicle No', render: (r) => <span className="font-mono font-semibold">{r.vehicle_no}</span> },
    { key: 'party', header: 'Party', render: (r) => r.farmers?.name || r.suppliers?.name || '-', exportValue: (r) => r.farmers?.name || r.suppliers?.name || '' },
    { key: 'material_desc', header: 'Material' },
    { key: 'first_weight_kg', header: '1st Weight (KG)', align: 'right', render: (r) => Number(r.first_weight_kg).toLocaleString('en-IN') },
    { key: 'second_weight_kg', header: '2nd Weight (KG)', align: 'right', render: (r) => (r.second_weight_kg != null ? Number(r.second_weight_kg).toLocaleString('en-IN') : '-') },
    {
      key: 'net_weight_kg',
      header: 'Net Weight',
      align: 'right',
      render: (r) => (r.net_weight_kg != null ? <strong className="text-emerald-800">{Number(r.net_weight_kg).toLocaleString('en-IN')} KG ({(r.net_weight_kg / 100).toFixed(2)} Qtl)</strong> : '-'),
    },
    {
      key: 'status',
      header: t('status'),
      align: 'center',
      render: (r) => (
        <div className="flex items-center justify-center gap-1">
          <StatusBadge status={r.status} />
          {r.is_manual_corrected && <Badge variant="purple">Edited</Badge>}
        </div>
      ),
    },
    {
      key: 'actions',
      header: t('actions'),
      align: 'center',
      render: (r) => (
        <div className="flex items-center justify-center gap-1">
          {r.status === 'first_weight' && hasPermission('weighbridge', 'edit') && (
            <Button variant="outline" size="sm" onClick={() => { setSecondModal(r); setSecondWeight(''); }}>2nd Wt</Button>
          )}
          <Button variant="ghost" size="icon" onClick={() => setSlipModal(r)} title="Print Slip"><Printer className="h-4 w-4" /></Button>
          {hasPermission('weighbridge', 'edit') && (
            <Button variant="ghost" size="icon" onClick={() => {
              setCorrectModal(r);
              setCorrForm({ first_weight_kg: String(r.first_weight_kg), second_weight_kg: r.second_weight_kg != null ? String(r.second_weight_kg) : '', reason: '' });
            }} title="Manual Correction"><Edit2 className="h-4 w-4 text-amber-600" /></Button>
          )}
        </div>
      ),
    },
  ];

  const awaiting = entries.filter((e) => e.status === 'first_weight').length;
  const completedCount = entries.filter((e) => e.status === 'completed' || e.status === 'linked').length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{t('nav_weighbridge')}</h1>
          <p className="text-sm text-muted-foreground">Gross/Tare weighing, auto net weight, audit-trailed corrections & slip printing</p>
        </div>
        {hasPermission('weighbridge', 'create') && (
          <Button onClick={() => { setForm((f) => ({ ...f, farmer_id: farmers[0]?.id || '' })); setModalOpen(true); }}>
            <Plus className="h-4 w-4" /> First Weight Entry
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard title="Awaiting 2nd Weight" value={String(awaiting)} icon={Scale} tone="amber" />
        <StatCard title="Completed Weighments" value={String(completedCount)} icon={CheckCircle2} tone="emerald" />
        <StatCard title="Electronic Bridge Interface" value="RS-232 Ready" subtitle="COM3 • 9600 Baud (Future Adapter)" icon={Cpu} tone="sky" />
      </div>

      <DataTable data={entries} columns={columns} loading={loading} title="Weighbridge Register" exportFilename="weighbridge-slips" />

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="First Weight Entry (Gross / Tare)">
        <form onSubmit={handleFirstWeight} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1"><Label>Vehicle Number *</Label><Input required value={form.vehicle_no} onChange={(e) => setForm({ ...form, vehicle_no: e.target.value })} placeholder="TS05UC4821" /></div>
          <div className="space-y-1"><Label>Driver Name</Label><Input value={form.driver_name} onChange={(e) => setForm({ ...form, driver_name: e.target.value })} /></div>
          <div className="space-y-1">
            <Label>Party Type</Label>
            <Select value={form.party_type} onChange={(e) => setForm({ ...form, party_type: e.target.value })}>
              <option value="farmer">Farmer</option>
              <option value="supplier">Supplier</option>
            </Select>
          </div>
          {form.party_type === 'farmer' ? (
            <div className="space-y-1"><Label>Farmer</Label><Select value={form.farmer_id} onChange={(e) => setForm({ ...form, farmer_id: e.target.value })}><option value="">Select Farmer</option>{farmers.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</Select></div>
          ) : (
            <div className="space-y-1"><Label>Supplier</Label><Select value={form.supplier_id} onChange={(e) => setForm({ ...form, supplier_id: e.target.value })}><option value="">Select Supplier</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></div>
          )}
          <div className="space-y-1"><Label>Material Description</Label><Input value={form.material_desc} onChange={(e) => setForm({ ...form, material_desc: e.target.value })} /></div>
          <div className="space-y-1"><Label>First Weight (KG) *</Label><Input type="number" step="0.01" required value={form.first_weight_kg} onChange={(e) => setForm({ ...form, first_weight_kg: e.target.value })} /></div>
          <div className="sm:col-span-2 flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setModalOpen(false)}>{t('cancel')}</Button><Button type="submit">Record 1st Weight</Button></div>
        </form>
      </Modal>

      <Modal open={Boolean(secondModal)} onClose={() => setSecondModal(null)} title={`Second Weight — ${secondModal?.slip_no}`} size="sm">
        {secondModal && (
          <form onSubmit={handleSecondWeight} className="space-y-4">
            <p className="text-xs text-muted-foreground">Vehicle: <strong>{secondModal.vehicle_no}</strong> • 1st Weight: <strong>{secondModal.first_weight_kg} KG</strong></p>
            <div className="space-y-1"><Label>Second Weight (KG) *</Label><Input type="number" step="0.01" required value={secondWeight} onChange={(e) => setSecondWeight(e.target.value)} /></div>
            {secondWeight && <div className="rounded-lg bg-emerald-50 p-3 text-sm font-bold text-emerald-900">Net Weight: {Math.abs(Number(secondModal.first_weight_kg) - Number(secondWeight)).toLocaleString('en-IN')} KG</div>}
            <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setSecondModal(null)}>{t('cancel')}</Button><Button type="submit">Save 2nd Weight</Button></div>
          </form>
        )}
      </Modal>

      <Modal open={Boolean(correctModal)} onClose={() => setCorrectModal(null)} title={`Manual Weight Correction — ${correctModal?.slip_no}`} subtitle="Logged permanently to audit trail" size="sm">
        <form onSubmit={handleCorrection} className="space-y-3">
          <div className="space-y-1"><Label>1st Weight (KG)</Label><Input type="number" required value={corrForm.first_weight_kg} onChange={(e) => setCorrForm({ ...corrForm, first_weight_kg: e.target.value })} /></div>
          <div className="space-y-1"><Label>2nd Weight (KG)</Label><Input type="number" value={corrForm.second_weight_kg} onChange={(e) => setCorrForm({ ...corrForm, second_weight_kg: e.target.value })} /></div>
          <div className="space-y-1"><Label>Mandatory Correction Reason *</Label><Input required value={corrForm.reason} onChange={(e) => setCorrForm({ ...corrForm, reason: e.target.value })} placeholder="Scale calibration drift..." /></div>
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setCorrectModal(null)}>{t('cancel')}</Button><Button type="submit">Apply Correction</Button></div>
        </form>
      </Modal>

      <Modal open={Boolean(slipModal)} onClose={() => setSlipModal(null)} title="Weighment Slip" size="sm">
        {slipModal && (
          <div>
            <div id="printable-area" className="text-xs space-y-2.5 p-2 border rounded-lg">
              <div className="text-center border-b pb-2"><h3 className="font-bold text-base text-emerald-900">{organization?.name}</h3><p>ELECTRONIC WEIGHMENT SLIP</p></div>
              <div className="grid grid-cols-2 gap-1.5">
                <p><strong>Slip No:</strong> {slipModal.slip_no}</p><p className="text-right"><strong>Vehicle:</strong> {slipModal.vehicle_no}</p>
                <p><strong>Party:</strong> {slipModal.farmers?.name || slipModal.suppliers?.name || '-'}</p><p className="text-right"><strong>Material:</strong> {slipModal.material_desc}</p>
                <p><strong>1st Weight:</strong> {slipModal.first_weight_kg} KG</p><p className="text-right"><strong>2nd Weight:</strong> {slipModal.second_weight_kg ?? '-'} KG</p>
              </div>
              <div className="border-t pt-2 text-center text-sm font-bold text-emerald-900">
                NET WEIGHT: {slipModal.net_weight_kg ?? '-'} KG ({slipModal.net_weight_kg ? (slipModal.net_weight_kg / 100).toFixed(2) : '-'} Qtl)
              </div>
            </div>
            <div className="flex justify-end gap-2 mt-4 no-print">
              <Button variant="outline" onClick={() => setSlipModal(null)}>{t('close')}</Button>
              <Button onClick={() => printElementById(slipModal.slip_no)}><Printer className="h-4 w-4" /> {t('print')}</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
