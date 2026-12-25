import React, { useEffect, useState } from 'react';
import { ShieldCheck, ShieldOff, Save, KeyRound, History, Users } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/authStore';
import { useAppStore } from '@/store/appStore';
import { formatDate } from '@/lib/formatters';
import { DataTable } from '@/components/common/DataTable';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Label, Select } from '@/components/ui/input';
import { Badge, StatusBadge } from '@/components/ui/badge';

export function AdminPage() {
  const { organization, removeDemoAccess, refreshContext } = useAuthStore();
  const { t, toast } = useAppStore();
  const [tab, setTab] = useState<'settings' | 'users' | 'audit'>('settings');
  const [settings, setSettings] = useState<any>(null);
  const [users, setUsers] = useState<any[]>([]);
  const [roles, setRoles] = useState<any[]>([]);
  const [audits, setAudits] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    const [sRes, uRes, rRes, aRes] = await Promise.all([
      supabase.from('application_settings').select('*').limit(1).maybeSingle(),
      supabase.from('user_profiles').select('*, roles(name, slug)').order('created_at', { ascending: false }),
      supabase.from('roles').select('*').order('name'),
      supabase.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(80),
    ]);
    setSettings(sRes.data);
    setUsers(uRes.data || []);
    setRoles(rRes.data || []);
    setAudits(aRes.data || []);
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    const { error } = await supabase.from('application_settings').update({
      default_weight_unit: settings.default_weight_unit,
      allow_negative_stock: settings.allow_negative_stock,
      expected_rice_pct: Number(settings.expected_rice_pct),
      expected_broken_pct: Number(settings.expected_broken_pct),
      expected_bran_pct: Number(settings.expected_bran_pct),
      expected_husk_pct: Number(settings.expected_husk_pct),
      expected_loss_pct: Number(settings.expected_loss_pct),
      default_cgst_rate: Number(settings.default_cgst_rate),
      default_sgst_rate: Number(settings.default_sgst_rate),
      demo_login_allowed: Boolean(settings.demo_login_allowed),
    }).eq('id', settings.id);
    if (error) return toast(error.message, 'error');
    toast('Application & recovery settings saved!');
    load();
  };

  const toggleDemoMode = async (enable: boolean) => {
    if (enable) {
      await supabase.rpc('rpc_presentation_demo', { p_action: 'enable_demo_mode' });
      toast('Demo presentation access ENABLED.');
    } else {
      await removeDemoAccess();
      toast('Demo presentation access REMOVED.');
    }
    await refreshContext();
    load();
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{t('nav_admin')}</h1>
        <p className="text-sm text-muted-foreground">Mill configuration, recovery benchmarks, GST, demo presentation control, users & audit logs</p>
      </div>

      {/* Presentation Demo Access Card */}
      <Card className="border-amber-300 bg-gradient-to-r from-amber-50 to-emerald-50/40">
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2"><KeyRound className="h-5 w-5 text-amber-600" /> Presentation Demo Access Control</CardTitle>
            <CardDescription>Allow or immediately revoke temporary presentation demo logins on the login screen</CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant={settings?.demo_login_allowed ? 'default' : 'red'}>
              {settings?.demo_login_allowed ? 'Demo Active' : 'Demo Revoked'}
            </Badge>
            <Button variant="outline" size="sm" onClick={() => toggleDemoMode(true)}>
              <ShieldCheck className="h-4 w-4 text-emerald-700" /> Enable Demo
            </Button>
            <Button variant="destructive" size="sm" onClick={() => toggleDemoMode(false)}>
              <ShieldOff className="h-4 w-4" /> Remove Demo Access
            </Button>
          </div>
        </CardHeader>
      </Card>

      <div className="flex bg-white border rounded-lg p-1 w-fit gap-1">
        <button onClick={() => setTab('settings')} className={`px-3.5 py-1.5 text-xs font-semibold rounded-md ${tab === 'settings' ? 'bg-emerald-700 text-white' : 'text-slate-600'}`}>Mill Settings</button>
        <button onClick={() => setTab('users')} className={`px-3.5 py-1.5 text-xs font-semibold rounded-md flex items-center gap-1.5 ${tab === 'users' ? 'bg-emerald-700 text-white' : 'text-slate-600'}`}><Users className="h-3.5 w-3.5" /> Users & Roles</button>
        <button onClick={() => setTab('audit')} className={`px-3.5 py-1.5 text-xs font-semibold rounded-md flex items-center gap-1.5 ${tab === 'audit' ? 'bg-emerald-700 text-white' : 'text-slate-600'}`}><History className="h-3.5 w-3.5" /> Audit Logs</button>
      </div>

      {tab === 'settings' && settings && (
        <Card>
          <CardHeader><CardTitle>Mill Configuration — {organization?.name}</CardTitle><CardDescription>Recovery percentages are used dynamically in Milling & Production (never hardcoded)</CardDescription></CardHeader>
          <CardContent>
            <form onSubmit={saveSettings} className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1"><Label>Default Weight Unit</Label><Select value={settings.default_weight_unit} onChange={(e) => setSettings({ ...settings, default_weight_unit: e.target.value })}><option value="quintal">Quintal</option><option value="kg">KG</option><option value="ton">Ton</option></Select></div>
              <div className="space-y-1"><Label>Allow Negative Stock</Label><Select value={String(settings.allow_negative_stock)} onChange={(e) => setSettings({ ...settings, allow_negative_stock: e.target.value === 'true' })}><option value="false">No (Strict Prevention)</option><option value="true">Yes (Authorized Only)</option></Select></div>
              <div className="space-y-1"><Label>Default CGST / SGST (%)</Label><div className="flex gap-2"><Input type="number" step="0.1" value={settings.default_cgst_rate} onChange={(e) => setSettings({ ...settings, default_cgst_rate: e.target.value })} /><Input type="number" step="0.1" value={settings.default_sgst_rate} onChange={(e) => setSettings({ ...settings, default_sgst_rate: e.target.value })} /></div></div>
              <div className="space-y-1"><Label>Expected Head Rice (%)</Label><Input type="number" step="0.1" value={settings.expected_rice_pct} onChange={(e) => setSettings({ ...settings, expected_rice_pct: e.target.value })} /></div>
              <div className="space-y-1"><Label>Expected Broken Rice (%)</Label><Input type="number" step="0.1" value={settings.expected_broken_pct} onChange={(e) => setSettings({ ...settings, expected_broken_pct: e.target.value })} /></div>
              <div className="space-y-1"><Label>Expected Bran (%)</Label><Input type="number" step="0.1" value={settings.expected_bran_pct} onChange={(e) => setSettings({ ...settings, expected_bran_pct: e.target.value })} /></div>
              <div className="space-y-1"><Label>Expected Husk (%)</Label><Input type="number" step="0.1" value={settings.expected_husk_pct} onChange={(e) => setSettings({ ...settings, expected_husk_pct: e.target.value })} /></div>
              <div className="space-y-1"><Label>Expected Loss (%)</Label><Input type="number" step="0.1" value={settings.expected_loss_pct} onChange={(e) => setSettings({ ...settings, expected_loss_pct: e.target.value })} /></div>
              <div className="sm:col-span-3 flex justify-end pt-2"><Button type="submit"><Save className="h-4 w-4" /> Save Configuration</Button></div>
            </form>
          </CardContent>
        </Card>
      )}

      {tab === 'users' && (
        <div className="space-y-5">
          <DataTable
            data={users}
            loading={loading}
            title="ERP User Accounts"
            exportFilename="erp-users"
            columns={[
              { key: 'full_name', header: 'Name' },
              { key: 'email', header: 'Email' },
              { key: 'role', header: 'Role', render: (r) => <Badge variant="blue">{r.roles?.name || '-'}</Badge> },
              { key: 'is_demo', header: 'Type', render: (r) => <Badge variant={r.is_demo ? 'amber' : 'default'}>{r.is_demo ? 'Demo' : 'Staff'}</Badge> },
              { key: 'is_active', header: 'Status', render: (r) => <StatusBadge status={r.is_active ? 'active' : 'cancelled'} /> },
            ]}
          />
          <DataTable
            data={roles}
            loading={loading}
            title="7 RBAC System Roles"
            exportFilename="rbac-roles"
            columns={[
              { key: 'name', header: 'Role Name' },
              { key: 'slug', header: 'Slug', render: (r) => <span className="font-mono text-xs">{r.slug}</span> },
              { key: 'description', header: 'Responsibilities' },
            ]}
          />
        </div>
      )}

      {tab === 'audit' && (
        <DataTable
          data={audits}
          loading={loading}
          title="System Audit Trail"
          exportFilename="audit-logs"
          columns={[
            { key: 'created_at', header: 'Timestamp', render: (r) => formatDate(r.created_at) },
            { key: 'module', header: 'Module', render: (r) => <Badge variant="slate">{r.module}</Badge> },
            { key: 'action', header: 'Action', render: (r) => <Badge variant="amber">{r.action}</Badge> },
            { key: 'user_email', header: 'User' },
            { key: 'reason', header: 'Reason / Details' },
          ]}
        />
      )}
    </div>
  );
}
