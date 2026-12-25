import React, { useEffect, useState } from 'react';
import { Plus, Eye, Trash2, Edit2, Users, IndianRupee, ShoppingBasket } from 'lucide-react';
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

export function FarmersPage() {
  const { organization, hasPermission } = useAuthStore();
  const { weightUnit, t, toast } = useAppStore();
  const [farmers, setFarmers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [ledgerFarmer, setLedgerFarmer] = useState<any>(null);
  const [ledgerPurchases, setLedgerPurchases] = useState<any[]>([]);
  const [ledgerPayments, setLedgerPayments] = useState<any[]>([]);

  const emptyForm = {
    farmer_code: '',
    name: '',
    mobile: '',
    address: '',
    village: '',
    mandal: '',
    district: 'Nalgonda',
    bank_name: '',
    bank_account_no: '',
    ifsc_code: '',
    aadhaar_ref: '',
    farmer_type: 'medium',
  };
  const [form, setForm] = useState(emptyForm);

  const load = async () => {
    setLoading(true);
    const { data, error } = await supabase.rpc('rpc_get_farmers_list');
    if (error) toast(error.message, 'error');
    else setFarmers(data || []);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const openCreate = () => {
    setEditing(null);
    setForm({ ...emptyForm, farmer_code: `FRM-${String(farmers.length + 1).padStart(3, '0')}` });
    setModalOpen(true);
  };

  const openEdit = (f: any) => {
    setEditing(f);
    setForm({
      farmer_code: f.farmer_code || '',
      name: f.name || '',
      mobile: f.mobile || '',
      address: f.address || '',
      village: f.village || '',
      mandal: f.mandal || '',
      district: f.district || '',
      bank_name: f.bank_name === 'Restricted' ? '' : f.bank_name || '',
      bank_account_no: String(f.bank_account_no || '').startsWith('XXXX') ? '' : f.bank_account_no || '',
      ifsc_code: String(f.ifsc_code || '').startsWith('XXXX') ? '' : f.ifsc_code || '',
      aadhaar_ref: String(f.aadhaar_ref || '').startsWith('XXXX') ? '' : f.aadhaar_ref || '',
      farmer_type: f.farmer_type || 'medium',
    });
    setModalOpen(true);
  };

  const saveFarmer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!organization) return;
    if (editing) {
      const payload: any = { ...form };
      if (!payload.bank_account_no) delete payload.bank_account_no;
      if (!payload.ifsc_code) delete payload.ifsc_code;
      if (!payload.aadhaar_ref) delete payload.aadhaar_ref;
      if (!payload.bank_name) delete payload.bank_name;
      const { error } = await supabase.from('farmers').update(payload).eq('id', editing.id);
      if (error) return toast(error.message, 'error');
      toast('Farmer updated successfully');
    } else {
      const { error } = await supabase.from('farmers').insert({ ...form, organization_id: organization.id });
      if (error) return toast(error.message, 'error');
      toast('Farmer registered successfully');
    }
    setModalOpen(false);
    load();
  };

  const deleteFarmer = async (id: string) => {
    if (!window.confirm('Delete this farmer record?')) return;
    const { error } = await supabase.from('farmers').delete().eq('id', id);
    if (error) toast(error.message, 'error');
    else {
      toast('Farmer deleted');
      load();
    }
  };

  const openLedger = async (f: any) => {
    setLedgerFarmer(f);
    const [purRes, payRes] = await Promise.all([
      supabase.from('paddy_purchases').select('*').eq('farmer_id', f.id).order('purchase_date', { ascending: false }),
      supabase.from('payments').select('*').eq('party_type', 'farmer').eq('party_id', f.id).order('payment_date', { ascending: false }),
    ]);
    setLedgerPurchases(purRes.data || []);
    setLedgerPayments(payRes.data || []);
  };

  const totalPurchased = farmers.reduce((s, f) => s + Number(f.total_purchased_qtl || 0), 0);
  const totalOutstanding = farmers.reduce((s, f) => s + Number(f.outstanding_balance || 0), 0);

  const columns: ColumnDef<any>[] = [
    { key: 'farmer_code', header: 'ID', render: (r) => <span className="font-semibold text-emerald-800">{r.farmer_code}</span> },
    { key: 'name', header: 'Farmer Name', render: (r) => <div><p className="font-semibold text-slate-900">{r.name}</p><p className="text-[11px] text-muted-foreground">{r.village}, {r.mandal}</p></div> },
    { key: 'mobile', header: 'Mobile' },
    { key: 'farmer_type', header: 'Type', render: (r) => <Badge variant="blue">{r.farmer_type}</Badge> },
    { key: 'bank_account_no', header: 'Bank A/C (Protected)', render: (r) => <span className="font-mono text-xs">{r.bank_account_no || '-'}</span> },
    { key: 'total_purchased_qtl', header: 'Paddy Purchased', align: 'right', render: (r) => formatWeight(r.total_purchased_qtl, weightUnit), exportValue: (r) => r.total_purchased_qtl },
    { key: 'total_paid', header: 'Total Paid', align: 'right', render: (r) => formatINR(r.total_paid), exportValue: (r) => r.total_paid },
    {
      key: 'outstanding_balance',
      header: 'Pending Due',
      align: 'right',
      render: (r) => (
        <span className={Number(r.outstanding_balance) > 0 ? 'font-bold text-rose-600' : 'text-emerald-700 font-medium'}>
          {formatINR(r.outstanding_balance)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: t('actions'),
      align: 'center',
      render: (r) => (
        <div className="flex items-center justify-center gap-1">
          <Button variant="ghost" size="icon" onClick={() => openLedger(r)} title="Ledger"><Eye className="h-4 w-4 text-sky-600" /></Button>
          {hasPermission('farmers', 'edit') && (
            <Button variant="ghost" size="icon" onClick={() => openEdit(r)} title="Edit"><Edit2 className="h-4 w-4 text-slate-600" /></Button>
          )}
          {hasPermission('farmers', 'delete') && (
            <Button variant="ghost" size="icon" onClick={() => deleteFarmer(r.id)} title="Delete"><Trash2 className="h-4 w-4 text-rose-600" /></Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{t('nav_farmers')}</h1>
          <p className="text-sm text-muted-foreground">Farmer profiles, role-protected bank/Aadhaar details & purchase ledgers</p>
        </div>
        {hasPermission('farmers', 'create') && (
          <Button onClick={openCreate}><Plus className="h-4 w-4" /> Register Farmer</Button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard title="Registered Farmers" value={String(farmers.length)} icon={Users} tone="emerald" />
        <StatCard title="Total Paddy Procured" value={formatWeight(totalPurchased, weightUnit)} icon={ShoppingBasket} tone="amber" />
        <StatCard title="Pending Farmer Payments" value={formatINR(totalOutstanding)} icon={IndianRupee} tone="rose" />
      </div>

      <DataTable data={farmers} columns={columns} loading={loading} title="Farmers Directory" exportFilename="farmers-report" />

      {/* Add/Edit Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Farmer' : 'Register New Farmer'}>
        <form onSubmit={saveFarmer} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1"><Label>Farmer Code *</Label><Input required value={form.farmer_code} onChange={(e) => setForm({ ...form, farmer_code: e.target.value })} /></div>
          <div className="space-y-1"><Label>Farmer Name *</Label><Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div className="space-y-1"><Label>Mobile Number *</Label><Input required value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} /></div>
          <div className="space-y-1">
            <Label>Farmer Type</Label>
            <Select value={form.farmer_type} onChange={(e) => setForm({ ...form, farmer_type: e.target.value })}>
              <option value="marginal">Marginal</option>
              <option value="small">Small</option>
              <option value="medium">Medium</option>
              <option value="large">Large</option>
              <option value="fpo">FPO / Cooperative</option>
            </Select>
          </div>
          <div className="space-y-1"><Label>Village</Label><Input value={form.village} onChange={(e) => setForm({ ...form, village: e.target.value })} /></div>
          <div className="space-y-1"><Label>Mandal</Label><Input value={form.mandal} onChange={(e) => setForm({ ...form, mandal: e.target.value })} /></div>
          <div className="space-y-1"><Label>District</Label><Input value={form.district} onChange={(e) => setForm({ ...form, district: e.target.value })} /></div>
          <div className="space-y-1"><Label>Address</Label><Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></div>
          <div className="space-y-1"><Label>Bank Name (Restricted)</Label><Input value={form.bank_name} onChange={(e) => setForm({ ...form, bank_name: e.target.value })} /></div>
          <div className="space-y-1"><Label>Bank Account No (Restricted)</Label><Input value={form.bank_account_no} onChange={(e) => setForm({ ...form, bank_account_no: e.target.value })} /></div>
          <div className="space-y-1"><Label>IFSC Code</Label><Input value={form.ifsc_code} onChange={(e) => setForm({ ...form, ifsc_code: e.target.value })} /></div>
          <div className="space-y-1"><Label>Aadhaar Ref (Optional)</Label><Input value={form.aadhaar_ref} onChange={(e) => setForm({ ...form, aadhaar_ref: e.target.value })} /></div>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>{t('cancel')}</Button>
            <Button type="submit">{t('save')}</Button>
          </div>
        </form>
      </Modal>

      {/* Farmer Ledger Modal */}
      <Modal
        open={Boolean(ledgerFarmer)}
        onClose={() => setLedgerFarmer(null)}
        title={`Farmer Ledger — ${ledgerFarmer?.name || ''}`}
        subtitle={`${ledgerFarmer?.farmer_code} • ${ledgerFarmer?.village}, ${ledgerFarmer?.district}`}
        size="xl"
      >
        {ledgerFarmer && (
          <div className="space-y-5">
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-lg bg-emerald-50 p-3"><p className="text-xs text-emerald-700">Total Payable</p><p className="text-lg font-bold text-emerald-950">{formatINR(ledgerFarmer.total_payable)}</p></div>
              <div className="rounded-lg bg-sky-50 p-3"><p className="text-xs text-sky-700">Total Paid</p><p className="text-lg font-bold text-sky-950">{formatINR(ledgerFarmer.total_paid)}</p></div>
              <div className="rounded-lg bg-rose-50 p-3"><p className="text-xs text-rose-700">Outstanding</p><p className="text-lg font-bold text-rose-900">{formatINR(ledgerFarmer.outstanding_balance)}</p></div>
            </div>

            <div>
              <h4 className="font-semibold text-sm mb-2">Purchase History</h4>
              <div className="border rounded-lg overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b"><tr><th className="p-2.5 text-left">Purchase ID</th><th className="p-2.5 text-left">Date</th><th className="p-2.5 text-right">Net Qty</th><th className="p-2.5 text-right">Final Amount</th><th className="p-2.5 text-right">Balance</th><th className="p-2.5 text-center">Status</th></tr></thead>
                  <tbody className="divide-y">
                    {ledgerPurchases.map((p) => (
                      <tr key={p.id}>
                        <td className="p-2.5 font-semibold">{p.purchase_no}</td>
                        <td className="p-2.5">{formatDate(p.purchase_date)}</td>
                        <td className="p-2.5 text-right">{formatWeight(p.total_net_qtl, weightUnit)}</td>
                        <td className="p-2.5 text-right">{formatINR(p.final_payable)}</td>
                        <td className="p-2.5 text-right font-semibold">{formatINR(p.balance_amount)}</td>
                        <td className="p-2.5 text-center"><StatusBadge status={p.status} /></td>
                      </tr>
                    ))}
                    {ledgerPurchases.length === 0 && <tr><td colSpan={6} className="p-4 text-center text-muted-foreground">No purchases yet</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <h4 className="font-semibold text-sm mb-2">Payment History</h4>
              <div className="border rounded-lg overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b"><tr><th className="p-2.5 text-left">Voucher</th><th className="p-2.5 text-left">Date</th><th className="p-2.5 text-left">Mode</th><th className="p-2.5 text-left">Reference</th><th className="p-2.5 text-right">Amount</th></tr></thead>
                  <tbody className="divide-y">
                    {ledgerPayments.map((pay) => (
                      <tr key={pay.id}>
                        <td className="p-2.5 font-semibold">{pay.voucher_no}</td>
                        <td className="p-2.5">{formatDate(pay.payment_date)}</td>
                        <td className="p-2.5 uppercase">{pay.payment_mode}</td>
                        <td className="p-2.5">{pay.reference_no || '-'}</td>
                        <td className="p-2.5 text-right font-semibold text-emerald-700">{formatINR(pay.amount)}</td>
                      </tr>
                    ))}
                    {ledgerPayments.length === 0 && <tr><td colSpan={5} className="p-4 text-center text-muted-foreground">No payments recorded</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
