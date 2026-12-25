import React, { useEffect, useState } from 'react';
import { Plus, Wrench, AlertTriangle, Clock } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/authStore';
import { useAppStore } from '@/store/appStore';
import { formatDate, formatINR, todayISO } from '@/lib/formatters';
import { DataTable } from '@/components/common/DataTable';
import { StatCard } from '@/components/common/StatCard';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { Input, Label, Select } from '@/components/ui/input';
import { Badge, StatusBadge } from '@/components/ui/badge';

export function MachineryPage() {
  const { organization, hasPermission } = useAuthStore();
  const { t, toast } = useAppStore();
  const [machines, setMachines] = useState<any[]>([]);
  const [records, setRecords] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ machinery_id: '', maintenance_date: todayISO(), maintenance_type: 'preventive', description: '', spare_parts_used: '', repair_cost: '0', downtime_hours: '0', technician: '', next_due_date: '' });

  const load = async () => {
    setLoading(true);
    const [mRes, rRes] = await Promise.all([
      supabase.from('machinery').select('*').order('machine_code'),
      supabase.from('maintenance_records').select('*, machinery(name, machine_code)').order('maintenance_date', { ascending: false }),
    ]);
    setMachines(mRes.data || []);
    setRecords(rRes.data || []);
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const saveRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!organization) return;
    const { error } = await supabase.from('maintenance_records').insert({
      organization_id: organization.id,
      machinery_id: form.machinery_id,
      maintenance_date: form.maintenance_date,
      maintenance_type: form.maintenance_type,
      description: form.description,
      spare_parts_used: form.spare_parts_used,
      repair_cost: Number(form.repair_cost || 0),
      downtime_hours: Number(form.downtime_hours || 0),
      technician: form.technician,
      next_due_date: form.next_due_date || null,
    });
    if (error) return toast(error.message, 'error');
    if (form.next_due_date) {
      await supabase.from('machinery').update({ last_service_date: form.maintenance_date, next_service_date: form.next_due_date }).eq('id', form.machinery_id);
    }
    toast('Maintenance record logged & service schedule updated.');
    setOpen(false);
    load();
  };

  const overdueCount = machines.filter((m) => m.next_service_date && new Date(m.next_service_date) < new Date()).length;
  const totalCost = records.reduce((s, r) => s + Number(r.repair_cost || 0), 0);
  const totalDowntime = records.reduce((s, r) => s + Number(r.downtime_hours || 0), 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-bold text-slate-900">{t('nav_machinery')}</h1><p className="text-sm text-muted-foreground">Plant assets, preventive schedules, repair costs, downtime & service reminders</p></div>
        {hasPermission('machinery', 'create') && (
          <Button onClick={() => { setForm((f) => ({ ...f, machinery_id: machines[0]?.id || '' })); setOpen(true); }}><Plus className="h-4 w-4" /> Log Maintenance</Button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard title="Plant Machines" value={String(machines.length)} subtitle={`${overdueCount} Service Overdue`} icon={Wrench} tone="emerald" />
        <StatCard title="Total Repair Spend" value={formatINR(totalCost)} icon={AlertTriangle} tone="amber" />
        <StatCard title="Recorded Downtime" value={`${totalDowntime} hrs`} icon={Clock} tone="rose" />
      </div>

      <DataTable
        data={machines}
        loading={loading}
        title="Mill Machinery Assets"
        exportFilename="machinery-assets"
        columns={[
          { key: 'machine_code', header: 'Code', render: (r) => <span className="font-semibold text-emerald-800">{r.machine_code}</span> },
          { key: 'name', header: 'Machine', render: (r) => <div><p className="font-semibold">{r.name}</p><p className="text-[11px] text-muted-foreground">{r.manufacturer} • {r.capacity_tph} TPH</p></div> },
          { key: 'machine_type', header: 'Type' },
          { key: 'purchase_cost', header: 'Cost', align: 'right', render: (r) => formatINR(r.purchase_cost) },
          { key: 'last_service_date', header: 'Last Service', render: (r) => formatDate(r.last_service_date) },
          {
            key: 'next_service_date',
            header: 'Next Due',
            render: (r) => {
              const overdue = r.next_service_date && new Date(r.next_service_date) < new Date();
              return <Badge variant={overdue ? 'red' : 'default'}>{formatDate(r.next_service_date)} {overdue ? '(Overdue)' : ''}</Badge>;
            },
          },
          { key: 'status', header: 'Status', align: 'center', render: (r) => <StatusBadge status={r.status} /> },
        ]}
      />

      <DataTable
        data={records}
        loading={loading}
        title="Maintenance & Repair History"
        exportFilename="maintenance-history"
        columns={[
          { key: 'maintenance_date', header: 'Date', render: (r) => formatDate(r.maintenance_date) },
          { key: 'machine', header: 'Machine', render: (r) => r.machinery?.name || '-' },
          { key: 'maintenance_type', header: 'Type', render: (r) => <Badge variant="blue">{r.maintenance_type}</Badge> },
          { key: 'description', header: 'Work Done' },
          { key: 'spare_parts_used', header: 'Spares' },
          { key: 'repair_cost', header: 'Cost', align: 'right', render: (r) => formatINR(r.repair_cost) },
          { key: 'downtime_hours', header: 'Downtime', align: 'right', render: (r) => `${r.downtime_hours}h` },
        ]}
      />

      <Modal open={open} onClose={() => setOpen(false)} title="Log Maintenance / Service Record">
        <form onSubmit={saveRecord} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="space-y-1 sm:col-span-2"><Label>Machine *</Label><Select required value={form.machinery_id} onChange={(e) => setForm({ ...form, machinery_id: e.target.value })}>{machines.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.machine_code})</option>)}</Select></div>
          <div className="space-y-1"><Label>Date *</Label><Input type="date" required value={form.maintenance_date} onChange={(e) => setForm({ ...form, maintenance_date: e.target.value })} /></div>
          <div className="space-y-1"><Label>Type</Label><Select value={form.maintenance_type} onChange={(e) => setForm({ ...form, maintenance_type: e.target.value })}><option value="preventive">Preventive</option><option value="breakdown">Breakdown</option><option value="inspection">Inspection</option><option value="overhaul">Overhaul</option></Select></div>
          <div className="space-y-1 sm:col-span-2"><Label>Description *</Label><Input required value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
          <div className="space-y-1"><Label>Spare Parts Used</Label><Input value={form.spare_parts_used} onChange={(e) => setForm({ ...form, spare_parts_used: e.target.value })} /></div>
          <div className="space-y-1"><Label>Technician</Label><Input value={form.technician} onChange={(e) => setForm({ ...form, technician: e.target.value })} /></div>
          <div className="space-y-1"><Label>Repair Cost (₹)</Label><Input type="number" value={form.repair_cost} onChange={(e) => setForm({ ...form, repair_cost: e.target.value })} /></div>
          <div className="space-y-1"><Label>Downtime (hrs)</Label><Input type="number" step="0.5" value={form.downtime_hours} onChange={(e) => setForm({ ...form, downtime_hours: e.target.value })} /></div>
          <div className="space-y-1 sm:col-span-2"><Label>Next Service Due Date</Label><Input type="date" value={form.next_due_date} onChange={(e) => setForm({ ...form, next_due_date: e.target.value })} /></div>
          <div className="sm:col-span-2 flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setOpen(false)}>{t('cancel')}</Button><Button type="submit">Save Record</Button></div>
        </form>
      </Modal>
    </div>
  );
}
