import React, { useEffect, useState } from 'react';
import { Plus, UserCog, CalendarCheck, IndianRupee } from 'lucide-react';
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

export function EmployeesPage() {
  const { organization, hasPermission } = useAuthStore();
  const { t, toast } = useAppStore();
  const [tab, setTab] = useState<'directory' | 'attendance' | 'payroll'>('directory');
  const [employees, setEmployees] = useState<any[]>([]);
  const [attendance, setAttendance] = useState<any[]>([]);
  const [payroll, setPayroll] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [empOpen, setEmpOpen] = useState(false);
  const [attOpen, setAttOpen] = useState(false);

  const [empForm, setEmpForm] = useState({ employee_code: '', name: '', mobile: '', role_title: 'Mill Operator', department: 'milling', salary_type: 'monthly', base_rate: '20000' });
  const [attForm, setAttForm] = useState({ employee_id: '', attendance_date: todayISO(), status: 'present', hours_worked: '8', overtime_hours: '0' });

  const load = async () => {
    setLoading(true);
    const [eRes, aRes, pRes] = await Promise.all([
      supabase.from('employees').select('*').order('created_at', { ascending: false }),
      supabase.from('employee_attendance').select('*, employees(name, employee_code)').order('attendance_date', { ascending: false }),
      supabase.from('employee_payroll').select('*, employees(name, employee_code)').order('period_month', { ascending: false }),
    ]);
    setEmployees(eRes.data || []);
    setAttendance(aRes.data || []);
    setPayroll(pRes.data || []);
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const saveEmp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!organization) return;
    const { error } = await supabase.from('employees').insert({ ...empForm, organization_id: organization.id, base_rate: Number(empForm.base_rate) });
    if (error) return toast(error.message, 'error');
    toast('Employee added.');
    setEmpOpen(false);
    load();
  };

  const saveAtt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!organization) return;
    const { error } = await supabase.from('employee_attendance').upsert({
      organization_id: organization.id,
      employee_id: attForm.employee_id,
      attendance_date: attForm.attendance_date,
      status: attForm.status,
      hours_worked: Number(attForm.hours_worked),
      overtime_hours: Number(attForm.overtime_hours || 0),
    }, { onConflict: 'organization_id,employee_id,attendance_date' });
    if (error) return toast(error.message, 'error');
    toast('Attendance recorded.');
    setAttOpen(false);
    load();
  };

  const empCols: ColumnDef<any>[] = [
    { key: 'employee_code', header: 'ID', render: (r) => <span className="font-semibold text-emerald-800">{r.employee_code}</span> },
    { key: 'name', header: 'Name', render: (r) => <div><p className="font-semibold">{r.name}</p><p className="text-[11px] text-muted-foreground">{r.role_title}</p></div> },
    { key: 'department', header: 'Department', render: (r) => <Badge variant="blue">{r.department}</Badge> },
    { key: 'salary_type', header: 'Pay Type', render: (r) => r.salary_type.replace('_', ' ') },
    { key: 'base_rate', header: 'Base Rate', align: 'right', render: (r) => formatINR(r.base_rate) },
    { key: 'advance_balance', header: 'Advance', align: 'right', render: (r) => formatINR(r.advance_balance) },
    { key: 'total_paid', header: 'Total Paid', align: 'right', render: (r) => <strong>{formatINR(r.total_paid)}</strong> },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-bold text-slate-900">{t('nav_employees')}</h1><p className="text-sm text-muted-foreground">Staff directory, daily attendance, overtime, advances & hamali labour payroll</p></div>
        {hasPermission('employees', 'create') && (
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => { setAttForm((f) => ({ ...f, employee_id: employees[0]?.id || '' })); setAttOpen(true); }}><CalendarCheck className="h-4 w-4" /> Mark Attendance</Button>
            <Button onClick={() => { setEmpForm((f) => ({ ...f, employee_code: `EMP-${String(employees.length + 1).padStart(3, '0')}` })); setEmpOpen(true); }}><Plus className="h-4 w-4" /> Add Employee</Button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard title="Active Staff & Labour" value={String(employees.length)} icon={UserCog} tone="emerald" />
        <StatCard title="Attendance Logs Today" value={String(attendance.filter((a) => a.attendance_date === todayISO()).length)} icon={CalendarCheck} tone="sky" />
        <StatCard title="Advances Outstanding" value={formatINR(employees.reduce((s, e) => s + Number(e.advance_balance || 0), 0))} icon={IndianRupee} tone="amber" />
      </div>

      <div className="flex bg-white border rounded-lg p-1 w-fit">
        {(['directory', 'attendance', 'payroll'] as const).map((tb) => (
          <button key={tb} onClick={() => setTab(tb)} className={`px-3.5 py-1.5 text-xs font-semibold rounded-md capitalize ${tab === tb ? 'bg-emerald-700 text-white' : 'text-slate-600'}`}>{tb}</button>
        ))}
      </div>

      {tab === 'directory' && <DataTable data={employees} columns={empCols} loading={loading} title="Employees Directory" exportFilename="employees" />}
      {tab === 'attendance' && (
        <DataTable
          data={attendance}
          loading={loading}
          title="Attendance Register"
          exportFilename="attendance"
          columns={[
            { key: 'attendance_date', header: 'Date', render: (r) => formatDate(r.attendance_date) },
            { key: 'emp', header: 'Employee', render: (r) => r.employees?.name || '-' },
            { key: 'hours_worked', header: 'Hours', align: 'right' },
            { key: 'overtime_hours', header: 'OT Hours', align: 'right' },
            { key: 'status', header: 'Status', align: 'center', render: (r) => <StatusBadge status={r.status} /> },
          ]}
        />
      )}
      {tab === 'payroll' && (
        <DataTable
          data={payroll}
          loading={loading}
          title="Payroll Register"
          exportFilename="payroll"
          columns={[
            { key: 'period_month', header: 'Month' },
            { key: 'emp', header: 'Employee', render: (r) => r.employees?.name || '-' },
            { key: 'days_worked', header: 'Days', align: 'right' },
            { key: 'base_pay', header: 'Base Pay', align: 'right', render: (r) => formatINR(r.base_pay) },
            { key: 'overtime_pay', header: 'Overtime', align: 'right', render: (r) => formatINR(r.overtime_pay) },
            { key: 'advance_deducted', header: 'Advance Ded.', align: 'right', render: (r) => formatINR(r.advance_deducted) },
            { key: 'net_paid', header: 'Net Paid', align: 'right', render: (r) => <strong>{formatINR(r.net_paid)}</strong> },
            { key: 'status', header: 'Status', align: 'center', render: (r) => <StatusBadge status={r.status} /> },
          ]}
        />
      )}

      <Modal open={empOpen} onClose={() => setEmpOpen(false)} title="Add Employee / Labour">
        <form onSubmit={saveEmp} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="space-y-1"><Label>Code *</Label><Input required value={empForm.employee_code} onChange={(e) => setEmpForm({ ...empForm, employee_code: e.target.value })} /></div>
          <div className="space-y-1"><Label>Name *</Label><Input required value={empForm.name} onChange={(e) => setEmpForm({ ...empForm, name: e.target.value })} /></div>
          <div className="space-y-1"><Label>Mobile *</Label><Input required value={empForm.mobile} onChange={(e) => setEmpForm({ ...empForm, mobile: e.target.value })} /></div>
          <div className="space-y-1"><Label>Role Title</Label><Input value={empForm.role_title} onChange={(e) => setEmpForm({ ...empForm, role_title: e.target.value })} /></div>
          <div className="space-y-1"><Label>Department</Label><Select value={empForm.department} onChange={(e) => setEmpForm({ ...empForm, department: e.target.value })}><option>milling</option><option>store</option><option>labour</option><option>accounts</option><option>sales</option></Select></div>
          <div className="space-y-1"><Label>Salary Type</Label><Select value={empForm.salary_type} onChange={(e) => setEmpForm({ ...empForm, salary_type: e.target.value })}><option value="monthly">Monthly</option><option value="daily_wage">Daily Wage</option><option value="per_bag">Per Bag (Hamali)</option></Select></div>
          <div className="space-y-1 sm:col-span-2"><Label>Base Rate (₹) *</Label><Input type="number" required value={empForm.base_rate} onChange={(e) => setEmpForm({ ...empForm, base_rate: e.target.value })} /></div>
          <div className="sm:col-span-2 flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setEmpOpen(false)}>{t('cancel')}</Button><Button type="submit">{t('save')}</Button></div>
        </form>
      </Modal>

      <Modal open={attOpen} onClose={() => setAttOpen(false)} title="Mark Attendance" size="sm">
        <form onSubmit={saveAtt} className="space-y-3">
          <div className="space-y-1"><Label>Employee *</Label><Select required value={attForm.employee_id} onChange={(e) => setAttForm({ ...attForm, employee_id: e.target.value })}>{employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</Select></div>
          <div className="space-y-1"><Label>Date</Label><Input type="date" required value={attForm.attendance_date} onChange={(e) => setAttForm({ ...attForm, attendance_date: e.target.value })} /></div>
          <div className="space-y-1"><Label>Status</Label><Select value={attForm.status} onChange={(e) => setAttForm({ ...attForm, status: e.target.value })}><option value="present">Present</option><option value="absent">Absent</option><option value="half_day">Half Day</option><option value="leave">Leave</option></Select></div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1"><Label>Hours</Label><Input type="number" step="0.5" value={attForm.hours_worked} onChange={(e) => setAttForm({ ...attForm, hours_worked: e.target.value })} /></div>
            <div className="space-y-1"><Label>Overtime Hrs</Label><Input type="number" step="0.5" value={attForm.overtime_hours} onChange={(e) => setAttForm({ ...attForm, overtime_hours: e.target.value })} /></div>
          </div>
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setAttOpen(false)}>{t('cancel')}</Button><Button type="submit">Save Attendance</Button></div>
        </form>
      </Modal>
    </div>
  );
}
