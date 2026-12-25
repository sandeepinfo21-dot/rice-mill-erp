import React, { useEffect, useState } from 'react';
import { Plus, BookOpenCheck, ArrowDownLeft, ArrowUpRight, Scale } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/authStore';
import { useAppStore } from '@/store/appStore';
import { formatDate, formatINR, todayISO } from '@/lib/formatters';
import { DataTable, ColumnDef } from '@/components/common/DataTable';
import { StatCard } from '@/components/common/StatCard';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label, Select } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

export function AccountingPage() {
  const { hasPermission } = useAuthStore();
  const { t, toast } = useAppStore();
  const [tab, setTab] = useState<'ledger' | 'trial' | 'pnl' | 'balance' | 'vouchers' | 'accounts'>('trial');
  const [accounts, setAccounts] = useState<any[]>([]);
  const [journals, setJournals] = useState<any[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [receipts, setReceipts] = useState<any[]>([]);
  const [farmers, setFarmers] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [payOpen, setPayOpen] = useState(false);
  const [rctOpen, setRctOpen] = useState(false);
  const [jvOpen, setJvOpen] = useState(false);

  const [payForm, setPayForm] = useState({ payment_date: todayISO(), party_type: 'farmer', party_id: '', payment_mode: 'bank', account_id: '', amount: '', reference_no: '', notes: '' });
  const [rctForm, setRctForm] = useState({ receipt_date: todayISO(), customer_id: '', payment_mode: 'bank', account_id: '', amount: '', reference_no: '', notes: '' });
  const [jvForm, setJvForm] = useState({ entry_date: todayISO(), voucher_type: 'contra', description: 'Cash deposit to SBI Bank', debit_account_id: '', credit_account_id: '', amount: '' });

  const load = async () => {
    setLoading(true);
    const [aRes, jRes, pRes, rRes, fRes, cRes, sRes] = await Promise.all([
      supabase.from('accounts').select('*').order('code'),
      supabase.from('journal_entries').select('*, journal_entry_lines(*, accounts(code, name))').order('entry_date', { ascending: false }).limit(80),
      supabase.from('payments').select('*').order('payment_date', { ascending: false }),
      supabase.from('receipts').select('*').order('receipt_date', { ascending: false }),
      supabase.rpc('rpc_get_farmers_list'),
      supabase.from('customers').select('id, name, outstanding_balance'),
      supabase.from('suppliers').select('id, name, outstanding_balance'),
    ]);
    setAccounts(aRes.data || []);
    setJournals(jRes.data || []);
    setPayments(pRes.data || []);
    setReceipts(rRes.data || []);
    setFarmers(fRes.data || []);
    setCustomers(cRes.data || []);
    setSuppliers(sRes.data || []);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const cashBankAccounts = accounts.filter((a) => ['cash', 'bank'].includes(a.sub_type));

  const submitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const { error } = await supabase.rpc('rpc_record_payment', {
      p_payment_date: payForm.payment_date,
      p_party_type: payForm.party_type,
      p_party_id: payForm.party_id || null,
      p_payment_mode: payForm.payment_mode,
      p_account_id: payForm.account_id,
      p_amount: Number(payForm.amount),
      p_reference_no: payForm.reference_no,
      p_notes: payForm.notes,
    });
    if (error) return toast(error.message, 'error');
    toast('Payment voucher posted & party balance updated.');
    setPayOpen(false);
    load();
  };

  const submitReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    const { error } = await supabase.rpc('rpc_record_receipt', {
      p_receipt_date: rctForm.receipt_date,
      p_customer_id: rctForm.customer_id,
      p_payment_mode: rctForm.payment_mode,
      p_account_id: rctForm.account_id,
      p_amount: Number(rctForm.amount),
      p_reference_no: rctForm.reference_no,
      p_notes: rctForm.notes,
    });
    if (error) return toast(error.message, 'error');
    toast('Receipt voucher posted & customer balance updated.');
    setRctOpen(false);
    load();
  };

  const submitJournal = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(jvForm.amount);
    const { error } = await supabase.rpc('rpc_create_manual_journal', {
      p_entry_date: jvForm.entry_date,
      p_voucher_type: jvForm.voucher_type,
      p_description: jvForm.description,
      p_lines: [
        { account_id: jvForm.debit_account_id, debit: amt, credit: 0, narration: jvForm.description },
        { account_id: jvForm.credit_account_id, debit: 0, credit: amt, narration: jvForm.description },
      ],
    });
    if (error) return toast(error.message, 'error');
    toast('Journal / Contra voucher posted cleanly.');
    setJvOpen(false);
    load();
  };

  const assets = accounts.filter((a) => a.account_type === 'asset');
  const liabilities = accounts.filter((a) => a.account_type === 'liability');
  const equity = accounts.filter((a) => a.account_type === 'equity');
  const income = accounts.filter((a) => a.account_type === 'income');
  const expenses = accounts.filter((a) => a.account_type === 'expense');

  const totalAssets = assets.reduce((s, a) => s + Number(a.current_balance || 0), 0);
  const totalLiab = liabilities.reduce((s, a) => s + Number(a.current_balance || 0), 0);
  const totalEquity = equity.reduce((s, a) => s + Number(a.current_balance || 0), 0);
  const totalIncome = income.reduce((s, a) => s + Number(a.current_balance || 0), 0);
  const totalExpense = expenses.reduce((s, a) => s + Number(a.current_balance || 0), 0);
  const netProfit = totalIncome - totalExpense;
  const cashTotal = cashBankAccounts.reduce((s, a) => s + Number(a.current_balance || 0), 0);

  const accCols: ColumnDef<any>[] = [
    { key: 'code', header: 'Code', render: (r) => <span className="font-mono font-semibold text-emerald-800">{r.code}</span> },
    { key: 'name', header: 'Account Name', render: (r) => <span className="font-medium">{r.name}</span> },
    { key: 'account_type', header: 'Group', render: (r) => <Badge variant="blue">{r.account_type}</Badge> },
    { key: 'opening_balance', header: 'Opening', align: 'right', render: (r) => formatINR(r.opening_balance) },
    { key: 'current_balance', header: 'Current Balance', align: 'right', render: (r) => <strong>{formatINR(r.current_balance)}</strong> },
  ];

  const jvCols: ColumnDef<any>[] = [
    { key: 'voucher_no', header: 'Voucher', render: (r) => <span className="font-semibold text-emerald-800">{r.voucher_no}</span> },
    { key: 'entry_date', header: t('date'), render: (r) => formatDate(r.entry_date) },
    { key: 'voucher_type', header: 'Type', render: (r) => <Badge variant="amber">{r.voucher_type}</Badge> },
    { key: 'description', header: 'Particulars' },
    { key: 'total_debit', header: 'Debit', align: 'right', render: (r) => formatINR(r.total_debit) },
    { key: 'total_credit', header: 'Credit', align: 'right', render: (r) => formatINR(r.total_credit) },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{t('nav_accounting')}</h1>
          <p className="text-sm text-muted-foreground">Double-entry general ledger, vouchers, trial balance, P&L, balance sheet & cash flow</p>
        </div>
        {hasPermission('accounting', 'create') && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => { setRctForm((f) => ({ ...f, customer_id: customers[0]?.id || '', account_id: cashBankAccounts[0]?.id || '' })); setRctOpen(true); }}><ArrowDownLeft className="h-4 w-4 text-emerald-600" /> Receipt</Button>
            <Button variant="outline" onClick={() => { setPayForm((f) => ({ ...f, party_id: farmers[0]?.id || '', account_id: cashBankAccounts[0]?.id || '' })); setPayOpen(true); }}><ArrowUpRight className="h-4 w-4 text-rose-600" /> Payment</Button>
            <Button onClick={() => { setJvForm((f) => ({ ...f, debit_account_id: cashBankAccounts[1]?.id || accounts[0]?.id || '', credit_account_id: cashBankAccounts[0]?.id || accounts[1]?.id || '' })); setJvOpen(true); }}><Plus className="h-4 w-4" /> Journal / Contra</Button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard title="Cash & Bank Liquidity" value={formatINR(cashTotal, true)} icon={BookOpenCheck} tone="emerald" />
        <StatCard title="Total Revenue" value={formatINR(totalIncome, true)} icon={ArrowDownLeft} tone="sky" />
        <StatCard title="Total Purchases & Exp" value={formatINR(totalExpense, true)} icon={ArrowUpRight} tone="amber" />
        <StatCard title="Net Accounting Profit" value={formatINR(netProfit, true)} icon={Scale} tone={netProfit >= 0 ? 'emerald' : 'rose'} />
      </div>

      <div className="flex flex-wrap bg-white border rounded-lg p-1 w-fit gap-1">
        {([
          ['trial', 'Trial Balance'],
          ['pnl', 'Profit & Loss'],
          ['balance', 'Balance Sheet'],
          ['ledger', 'General Ledger'],
          ['vouchers', 'Payments & Receipts'],
          ['accounts', 'Chart of Accounts'],
        ] as const).map(([id, label]) => (
          <button key={id} onClick={() => setTab(id)} className={`px-3 py-1.5 text-xs font-semibold rounded-md ${tab === id ? 'bg-emerald-700 text-white' : 'text-slate-600'}`}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'accounts' && <DataTable data={accounts} columns={accCols} loading={loading} title="Chart of Accounts" exportFilename="chart-of-accounts" />}
      {tab === 'ledger' && <DataTable data={journals} columns={jvCols} loading={loading} title="General Ledger Vouchers" exportFilename="general-ledger" />}

      {tab === 'trial' && (
        <Card>
          <CardHeader><CardTitle>Trial Balance</CardTitle></CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-100 text-xs uppercase border-y">
                <tr><th className="p-3 text-left">Code</th><th className="p-3 text-left">Account</th><th className="p-3 text-left">Type</th><th className="p-3 text-right">Debit Balance</th><th className="p-3 text-right">Credit Balance</th></tr>
              </thead>
              <tbody className="divide-y">
                {accounts.map((a) => {
                  const isDebitSide = ['asset', 'expense'].includes(a.account_type);
                  return (
                    <tr key={a.id} className="hover:bg-slate-50">
                      <td className="p-3 font-mono text-xs">{a.code}</td>
                      <td className="p-3 font-medium">{a.name}</td>
                      <td className="p-3"><Badge variant="slate">{a.account_type}</Badge></td>
                      <td className="p-3 text-right font-mono">{isDebitSide ? formatINR(a.current_balance) : '-'}</td>
                      <td className="p-3 text-right font-mono">{!isDebitSide ? formatINR(a.current_balance) : '-'}</td>
                    </tr>
                  );
                })}
                <tr className="bg-emerald-50 font-bold border-t-2">
                  <td colSpan={3} className="p-3">Total</td>
                  <td className="p-3 text-right">{formatINR(totalAssets + totalExpense)}</td>
                  <td className="p-3 text-right">{formatINR(totalLiab + totalEquity + totalIncome)}</td>
                </tr>
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {tab === 'pnl' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <Card>
            <CardHeader><CardTitle className="text-emerald-800">Income / Revenue</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm">
              {income.map((a) => <div key={a.id} className="flex justify-between border-b pb-2"><span>{a.name}</span><strong className="font-mono">{formatINR(a.current_balance)}</strong></div>)}
              <div className="flex justify-between pt-2 font-bold text-base text-emerald-900"><span>Total Revenue</span><span>{formatINR(totalIncome)}</span></div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-rose-700">Direct Costs & Operating Expenses</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm">
              {expenses.map((a) => <div key={a.id} className="flex justify-between border-b pb-2"><span>{a.name}</span><strong className="font-mono">{formatINR(a.current_balance)}</strong></div>)}
              <div className="flex justify-between pt-2 font-bold text-base text-rose-800"><span>Total Expenses</span><span>{formatINR(totalExpense)}</span></div>
              <div className="flex justify-between pt-3 border-t-2 font-bold text-lg text-emerald-900"><span>Net Profit</span><span>{formatINR(netProfit)}</span></div>
            </CardContent>
          </Card>
        </div>
      )}

      {tab === 'balance' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <Card>
            <CardHeader><CardTitle className="text-sky-800">Assets</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm">
              {assets.map((a) => <div key={a.id} className="flex justify-between border-b pb-2"><span>{a.name}</span><strong className="font-mono">{formatINR(a.current_balance)}</strong></div>)}
              <div className="flex justify-between pt-2 font-bold text-base"><span>Total Assets</span><span>{formatINR(totalAssets)}</span></div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-amber-800">Liabilities & Equity</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm">
              {liabilities.map((a) => <div key={a.id} className="flex justify-between border-b pb-2"><span>{a.name}</span><strong className="font-mono">{formatINR(a.current_balance)}</strong></div>)}
              {equity.map((a) => <div key={a.id} className="flex justify-between border-b pb-2"><span>{a.name}</span><strong className="font-mono">{formatINR(a.current_balance)}</strong></div>)}
              <div className="flex justify-between border-b pb-2 text-emerald-800"><span>Current Period Profit</span><strong className="font-mono">{formatINR(netProfit)}</strong></div>
              <div className="flex justify-between pt-2 font-bold text-base"><span>Total Liab + Equity</span><span>{formatINR(totalLiab + totalEquity + netProfit)}</span></div>
            </CardContent>
          </Card>
        </div>
      )}

      {tab === 'vouchers' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <DataTable data={payments} columns={[{ key: 'voucher_no', header: 'Payment Voucher' }, { key: 'payment_date', header: 'Date', render: (r) => formatDate(r.payment_date) }, { key: 'party_name', header: 'Paid To' }, { key: 'amount', header: 'Amount', align: 'right', render: (r) => formatINR(r.amount) }]} title="Payments Register" exportFilename="payments" pageSize={6} />
          <DataTable data={receipts} columns={[{ key: 'voucher_no', header: 'Receipt Voucher' }, { key: 'receipt_date', header: 'Date', render: (r) => formatDate(r.receipt_date) }, { key: 'party_name', header: 'Received From' }, { key: 'amount', header: 'Amount', align: 'right', render: (r) => formatINR(r.amount) }]} title="Receipts Register" exportFilename="receipts" pageSize={6} />
        </div>
      )}

      {/* Payment Modal */}
      <Modal open={payOpen} onClose={() => setPayOpen(false)} title="Record Payment Voucher">
        <form onSubmit={submitPayment} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="space-y-1"><Label>Date *</Label><Input type="date" required value={payForm.payment_date} onChange={(e) => setPayForm({ ...payForm, payment_date: e.target.value })} /></div>
          <div className="space-y-1"><Label>Party Type</Label><Select value={payForm.party_type} onChange={(e) => setPayForm({ ...payForm, party_type: e.target.value, party_id: '' })}><option value="farmer">Farmer</option><option value="supplier">Supplier</option></Select></div>
          <div className="space-y-1 sm:col-span-2">
            <Label>Select Party *</Label>
            <Select required value={payForm.party_id} onChange={(e) => setPayForm({ ...payForm, party_id: e.target.value })}>
              <option value="">Choose...</option>
              {(payForm.party_type === 'farmer' ? farmers : suppliers).map((p) => <option key={p.id} value={p.id}>{p.name} (Due: {formatINR(p.outstanding_balance)})</option>)}
            </Select>
          </div>
          <div className="space-y-1"><Label>Pay From Account *</Label><Select required value={payForm.account_id} onChange={(e) => setPayForm({ ...payForm, account_id: e.target.value })}>{cashBankAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select></div>
          <div className="space-y-1"><Label>Mode</Label><Select value={payForm.payment_mode} onChange={(e) => setPayForm({ ...payForm, payment_mode: e.target.value })}><option value="bank">Bank / NEFT</option><option value="cash">Cash</option><option value="upi">UPI</option><option value="cheque">Cheque</option></Select></div>
          <div className="space-y-1"><Label>Amount (₹) *</Label><Input type="number" step="0.01" required value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} /></div>
          <div className="space-y-1"><Label>UTR / Ref No</Label><Input value={payForm.reference_no} onChange={(e) => setPayForm({ ...payForm, reference_no: e.target.value })} /></div>
          <div className="sm:col-span-2 flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setPayOpen(false)}>{t('cancel')}</Button><Button type="submit">Post Payment</Button></div>
        </form>
      </Modal>

      {/* Receipt Modal */}
      <Modal open={rctOpen} onClose={() => setRctOpen(false)} title="Record Customer Receipt Voucher">
        <form onSubmit={submitReceipt} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="space-y-1"><Label>Date *</Label><Input type="date" required value={rctForm.receipt_date} onChange={(e) => setRctForm({ ...rctForm, receipt_date: e.target.value })} /></div>
          <div className="space-y-1"><Label>Customer *</Label><Select required value={rctForm.customer_id} onChange={(e) => setRctForm({ ...rctForm, customer_id: e.target.value })}>{customers.map((c) => <option key={c.id} value={c.id}>{c.name} (Due: {formatINR(c.outstanding_balance)})</option>)}</Select></div>
          <div className="space-y-1"><Label>Deposit To *</Label><Select required value={rctForm.account_id} onChange={(e) => setRctForm({ ...rctForm, account_id: e.target.value })}>{cashBankAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select></div>
          <div className="space-y-1"><Label>Mode</Label><Select value={rctForm.payment_mode} onChange={(e) => setRctForm({ ...rctForm, payment_mode: e.target.value })}><option value="bank">Bank / NEFT</option><option value="upi">UPI</option><option value="cash">Cash</option><option value="cheque">Cheque</option></Select></div>
          <div className="space-y-1"><Label>Amount (₹) *</Label><Input type="number" step="0.01" required value={rctForm.amount} onChange={(e) => setRctForm({ ...rctForm, amount: e.target.value })} /></div>
          <div className="space-y-1"><Label>UTR / Ref No</Label><Input value={rctForm.reference_no} onChange={(e) => setRctForm({ ...rctForm, reference_no: e.target.value })} /></div>
          <div className="sm:col-span-2 flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setRctOpen(false)}>{t('cancel')}</Button><Button type="submit">Post Receipt</Button></div>
        </form>
      </Modal>

      {/* Journal / Contra Modal */}
      <Modal open={jvOpen} onClose={() => setJvOpen(false)} title="Post Journal / Contra Entry">
        <form onSubmit={submitJournal} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="space-y-1"><Label>Date *</Label><Input type="date" required value={jvForm.entry_date} onChange={(e) => setJvForm({ ...jvForm, entry_date: e.target.value })} /></div>
          <div className="space-y-1"><Label>Voucher Type</Label><Select value={jvForm.voucher_type} onChange={(e) => setJvForm({ ...jvForm, voucher_type: e.target.value })}><option value="contra">Contra (Cash ↔ Bank)</option><option value="journal">Journal Voucher</option></Select></div>
          <div className="space-y-1"><Label>Debit Account (Dr) *</Label><Select required value={jvForm.debit_account_id} onChange={(e) => setJvForm({ ...jvForm, debit_account_id: e.target.value })}>{accounts.map((a) => <option key={a.id} value={a.id}>{a.code} — {a.name}</option>)}</Select></div>
          <div className="space-y-1"><Label>Credit Account (Cr) *</Label><Select required value={jvForm.credit_account_id} onChange={(e) => setJvForm({ ...jvForm, credit_account_id: e.target.value })}>{accounts.map((a) => <option key={a.id} value={a.id}>{a.code} — {a.name}</option>)}</Select></div>
          <div className="space-y-1"><Label>Amount (₹) *</Label><Input type="number" step="0.01" required value={jvForm.amount} onChange={(e) => setJvForm({ ...jvForm, amount: e.target.value })} /></div>
          <div className="space-y-1"><Label>Narration *</Label><Input required value={jvForm.description} onChange={(e) => setJvForm({ ...jvForm, description: e.target.value })} /></div>
          <div className="sm:col-span-2 flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setJvOpen(false)}>{t('cancel')}</Button><Button type="submit">Post Balanced Voucher</Button></div>
        </form>
      </Modal>
    </div>
  );
}
