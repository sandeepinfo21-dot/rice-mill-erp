import React, { useEffect, useState } from 'react';
import { Plus, Check, X, Upload, Wallet, Clock, CheckCircle2 } from 'lucide-react';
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

const CATEGORIES = [
  'Employee salaries', 'Electricity bills', 'Diesel', 'Transportation',
  'Machinery maintenance', 'Labour charges', 'Packing expenses', 'Rent',
  'Administrative expenses', 'Other expenses',
];

export function ExpensesPage() {
  const { organization, hasPermission } = useAuthStore();
  const { t, toast } = useAppStore();
  const [expenses, setExpenses] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [form, setForm] = useState({
    expense_date: todayISO(),
    category: 'Electricity bills',
    vendor_name: '',
    description: '',
    amount: '',
    payment_mode: 'bank',
    account_id: '',
  });

  const load = async () => {
    setLoading(true);
    const [eRes, aRes] = await Promise.all([
      supabase.from('expenses').select('*').order('expense_date', { ascending: false }),
      supabase.from('accounts').select('*').in('sub_type', ['cash', 'bank']),
    ]);
    setExpenses(eRes.data || []);
    setAccounts(aRes.data || []);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!organization) return;
    let attachmentPath: string | null = null;
    if (file) {
      const path = `${organization.id}/expenses/${Date.now()}_${file.name.replace(/\s+/g, '_')}`;
      const { error: upErr } = await supabase.storage.from('erp-attachments').upload(path, file);
      if (upErr) toast(`Bill upload warning: ${upErr.message}`, 'info');
      else attachmentPath = path;
    }

    const expNo = `EXP-${new Date().getFullYear()}-${String(expenses.length + 1).padStart(4, '0')}`;
    const { error } = await supabase.from('expenses').insert({
      organization_id: organization.id,
      expense_no: expNo,
      expense_date: form.expense_date,
      category: form.category,
      vendor_name: form.vendor_name,
      description: form.description,
      amount: Number(form.amount),
      payment_mode: form.payment_mode,
      account_id: form.account_id || accounts[0]?.id || null,
      attachment_path: attachmentPath,
      approval_status: 'pending',
    });
    if (error) return toast(error.message, 'error');
    toast(`Expense ${expNo} submitted for approval.`);
    setModalOpen(false);
    setFile(null);
    load();
  };

  const handleApprove = async (id: string, status: 'approved' | 'paid' | 'rejected') => {
    const { error } = await supabase.rpc('rpc_approve_expense', { p_expense_id: id, p_status: status });
    if (error) return toast(error.message, 'error');
    toast(`Expense marked ${status}.`);
    load();
  };

  const totalApproved = expenses.filter((e) => ['approved', 'paid'].includes(e.approval_status)).reduce((s, e) => s + Number(e.amount || 0), 0);
  const totalPending = expenses.filter((e) => e.approval_status === 'pending').reduce((s, e) => s + Number(e.amount || 0), 0);

  const cols: ColumnDef<any>[] = [
    { key: 'expense_no', header: 'ID', render: (r) => <span className="font-semibold text-emerald-800">{r.expense_no}</span> },
    { key: 'expense_date', header: t('date'), render: (r) => formatDate(r.expense_date) },
    { key: 'category', header: 'Category', render: (r) => <Badge variant="slate">{r.category}</Badge> },
    { key: 'vendor_name', header: 'Vendor' },
    { key: 'description', header: 'Description' },
    { key: 'payment_mode', header: 'Mode', render: (r) => <span className="uppercase text-xs font-semibold">{r.payment_mode}</span> },
    { key: 'amount', header: t('amount'), align: 'right', render: (r) => <strong>{formatINR(r.amount)}</strong> },
    { key: 'approval_status', header: t('status'), align: 'center', render: (r) => <StatusBadge status={r.approval_status} /> },
    {
      key: 'actions',
      header: t('actions'),
      align: 'center',
      render: (r) =>
        r.approval_status === 'pending' && hasPermission('expenses', 'approve') ? (
          <div className="flex items-center justify-center gap-1">
            <Button variant="ghost" size="icon" onClick={() => handleApprove(r.id, 'paid')} title="Approve & Post"><Check className="h-4 w-4 text-emerald-600" /></Button>
            <Button variant="ghost" size="icon" onClick={() => handleApprove(r.id, 'rejected')} title="Reject"><X className="h-4 w-4 text-rose-600" /></Button>
          </div>
        ) : null,
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{t('nav_expenses')}</h1>
          <p className="text-sm text-muted-foreground">Operating expense vouchers, Supabase bill attachments & approval workflow</p>
        </div>
        {hasPermission('expenses', 'create') && (
          <Button onClick={() => { setForm((f) => ({ ...f, account_id: accounts[0]?.id || '' })); setModalOpen(true); }}><Plus className="h-4 w-4" /> Record Expense</Button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard title="Approved / Paid Expenses" value={formatINR(totalApproved)} icon={CheckCircle2} tone="emerald" />
        <StatCard title="Pending Approvals" value={formatINR(totalPending)} icon={Clock} tone="amber" />
        <StatCard title="Total Vouchers" value={String(expenses.length)} icon={Wallet} tone="sky" />
      </div>

      <DataTable data={expenses} columns={cols} loading={loading} title="Operating Expenses" exportFilename="expenses" />

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Record Operating Expense">
        <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="space-y-1"><Label>Date *</Label><Input type="date" required value={form.expense_date} onChange={(e) => setForm({ ...form, expense_date: e.target.value })} /></div>
          <div className="space-y-1"><Label>Category *</Label><Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</Select></div>
          <div className="space-y-1"><Label>Vendor</Label><Input value={form.vendor_name} onChange={(e) => setForm({ ...form, vendor_name: e.target.value })} /></div>
          <div className="space-y-1"><Label>Amount (₹) *</Label><Input type="number" step="0.01" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></div>
          <div className="space-y-1"><Label>Payment Mode</Label><Select value={form.payment_mode} onChange={(e) => setForm({ ...form, payment_mode: e.target.value })}><option value="cash">Cash</option><option value="bank">Bank / NEFT</option><option value="upi">UPI</option><option value="cheque">Cheque</option></Select></div>
          <div className="space-y-1"><Label>Paid From Account</Label><Select value={form.account_id} onChange={(e) => setForm({ ...form, account_id: e.target.value })}>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({formatINR(a.current_balance)})</option>)}</Select></div>
          <div className="sm:col-span-2 space-y-1"><Label>Description *</Label><Input required value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
          <div className="sm:col-span-2 space-y-1">
            <Label className="flex items-center gap-1.5"><Upload className="h-3.5 w-3.5" /> Attach Bill / Receipt (Supabase Storage)</Label>
            <Input type="file" accept="image/*,.pdf" onChange={(e) => setFile(e.target.files?.[0] || null)} />
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setModalOpen(false)}>{t('cancel')}</Button><Button type="submit">Submit for Approval</Button></div>
        </form>
      </Modal>
    </div>
  );
}
