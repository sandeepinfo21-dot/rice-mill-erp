import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Wheat, Globe, ShieldCheck, ShieldOff, Play, KeyRound, CheckCircle2,
  Lock, Sparkles, BarChart3, Factory, Scale, ReceiptText,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/authStore';
import { useAppStore } from '@/store/appStore';
import { LANGUAGE_LABELS, Language } from '@/i18n/translations';
import { Button } from '@/components/ui/button';
import { Input, Label, Select } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

interface RoleOption {
  id: string;
  slug: string;
  name: string;
  description?: string;
}

export function LoginPage() {
  const navigate = useNavigate();
  const { signIn, createAndEnterDemo, removeDemoAccess, loading } = useAuthStore();
  const { language, setLanguage, t, toast } = useAppStore();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [demoEnabled, setDemoEnabled] = useState(true);
  const [demoRoles, setDemoRoles] = useState<RoleOption[]>([]);
  const [selectedRole, setSelectedRole] = useState('super_admin');
  const [demoName, setDemoName] = useState('Presentation Guest');
  const [demoBusy, setDemoBusy] = useState(false);
  const [demoStatusLoaded, setDemoStatusLoaded] = useState(false);

  const loadDemoStatus = async () => {
    try {
      const { data } = await supabase.rpc('rpc_presentation_demo', { p_action: 'status' });
      if (data) {
        setDemoEnabled(Boolean(data.demo_enabled));
        setDemoRoles(data.roles || []);
      }
    } finally {
      setDemoStatusLoaded(true);
    }
  };

  useEffect(() => {
    loadDemoStatus();
  }, []);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSubmitting(true);
    const res = await signIn(email, password);
    setSubmitting(false);
    if (res.ok) {
      toast('Welcome to Sri Lakshmi Agro Rice Mill ERP', 'success');
      navigate('/');
    } else {
      setAuthError(res.error || 'Invalid login credentials');
    }
  };

  const handleCreateDemo = async () => {
    setAuthError(null);
    setDemoBusy(true);
    const res = await createAndEnterDemo(selectedRole, demoName);
    setDemoBusy(false);
    if (res.ok) {
      toast(t('demoCreatedMsg'), 'success');
      navigate('/');
    } else {
      setAuthError(res.error || 'Could not start demo login');
    }
  };

  const handleRemoveDemo = async () => {
    setAuthError(null);
    setDemoBusy(true);
    const res = await removeDemoAccess();
    setDemoBusy(false);
    if (res.ok) {
      setDemoEnabled(false);
      toast(t('demoRemovedMsg'), 'info');
      await loadDemoStatus();
    } else {
      toast(res.error || 'Failed to remove demo access', 'error');
    }
  };

  const defaultRoles: RoleOption[] = demoRoles.length > 0 ? demoRoles : [
    { id: '1', slug: 'super_admin', name: 'Super Admin' },
    { id: '2', slug: 'mill_manager', name: 'Mill Manager' },
    { id: '3', slug: 'purchase_operator', name: 'Purchase Operator' },
    { id: '4', slug: 'production_operator', name: 'Production Operator' },
    { id: '5', slug: 'accountant', name: 'Accountant' },
    { id: '6', slug: 'sales_operator', name: 'Sales Operator' },
    { id: '7', slug: 'store_manager', name: 'Store Manager' },
  ];

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-slate-50">
      {/* Left Hero Panel */}
      <div className="hidden lg:flex lg:col-span-6 xl:col-span-7 bg-gradient-to-br from-[#022c22] via-[#064e3b] to-[#065f46] text-white p-10 xl:p-14 flex-col justify-between relative overflow-hidden">
        <div className="absolute -top-24 -right-24 h-80 w-80 rounded-full bg-amber-400/10 blur-3xl" />
        <div className="absolute -bottom-24 -left-24 h-96 w-96 rounded-full bg-emerald-400/10 blur-3xl" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="h-12 w-12 rounded-2xl bg-amber-400 text-emerald-950 flex items-center justify-center shadow-lg">
            <Wheat className="h-7 w-7" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight">{t('appName')}</h1>
            <p className="text-xs text-emerald-200">{t('appTagline')}</p>
          </div>
        </div>

        <div className="relative z-10 max-w-xl my-auto py-8">
          <Badge variant="amber" className="mb-4 px-3 py-1">
            <Sparkles className="h-3.5 w-3.5 mr-1" /> Commercial Indian Rice Mill Suite
          </Badge>
          <h2 className="text-3xl xl:text-4xl font-bold leading-tight tracking-tight">
            Complete Grain-to-Cash Control for Modern Rice Mills
          </h2>
          <p className="text-emerald-100/85 mt-4 text-sm xl:text-base leading-relaxed">
            Manage paddy procurement, weighbridge slips, multi-godown stocks, milling recovery reconciliation,
            GST billing, byproducts, double-entry accounting, payroll, and machinery maintenance in English, తెలుగు, and हिन्दी.
          </p>

          <div className="grid grid-cols-2 gap-4 mt-8">
            {[
              { icon: Scale, label: 'Weighbridge & Procurement', desc: 'Auto net weight, moisture & receipt print' },
              { icon: Factory, label: 'Milling Reconciliation', desc: '65% rice, broken, bran, husk & loss %' },
              { icon: ReceiptText, label: 'GST Sales & Billing', desc: 'CGST/SGST/IGST, challans & credit notes' },
              { icon: BarChart3, label: '16 Live Reports', desc: 'Double-entry ledger, P&L, Excel & PDF' },
            ].map((item) => (
              <div key={item.label} className="rounded-xl bg-white/10 border border-white/15 backdrop-blur-sm p-4">
                <item.icon className="h-5 w-5 text-amber-300 mb-2" />
                <p className="text-sm font-semibold">{item.label}</p>
                <p className="text-xs text-emerald-100/75 mt-0.5">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between text-xs text-emerald-200/80 border-t border-white/10 pt-5">
          <span>Miryalaguda, Nalgonda, Telangana • GSTIN: 36AABCS8492K1Z5</span>
          <span>Secured by Supabase PostgreSQL RLS</span>
        </div>
      </div>

      {/* Right Login + Presentation Demo Panel */}
      <div className="lg:col-span-6 xl:col-span-5 flex flex-col justify-center p-5 sm:p-10 relative">
        {/* Top bar with Language selector */}
        <div className="absolute top-4 right-4 sm:top-6 sm:right-6 flex items-center gap-1.5 bg-white border border-emerald-200 rounded-lg px-2.5 py-1.5 shadow-sm">
          <Globe className="h-4 w-4 text-emerald-700" />
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value as Language)}
            className="text-xs font-semibold text-emerald-900 bg-transparent focus:outline-none cursor-pointer"
          >
            {(Object.keys(LANGUAGE_LABELS) as Language[]).map((lang) => (
              <option key={lang} value={lang}>
                {LANGUAGE_LABELS[lang]}
              </option>
            ))}
          </select>
        </div>

        <div className="w-full max-w-md mx-auto pt-10 lg:pt-0 space-y-5">
          {/* Mobile Brand Header */}
          <div className="flex lg:hidden items-center gap-3 mb-2">
            <div className="h-10 w-10 rounded-xl bg-emerald-800 text-amber-300 flex items-center justify-center">
              <Wheat className="h-5 w-5" />
            </div>
            <div>
              <p className="font-bold text-slate-900">{t('appName')}</p>
              <p className="text-[11px] text-muted-foreground">{t('appTagline')}</p>
            </div>
          </div>

          <div>
            <h2 className="text-2xl font-bold text-slate-900">{t('loginTitle')}</h2>
            <p className="text-sm text-muted-foreground mt-1">{t('loginSubtitle')}</p>
          </div>

          {authError && (
            <div className="rounded-lg bg-rose-50 border border-rose-200 text-rose-700 px-3.5 py-2.5 text-xs font-medium">
              {authError}
            </div>
          )}

          {/* Standard Login Form */}
          <form onSubmit={handleSignIn} className="bg-white rounded-2xl border border-border shadow-sm p-5 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="login-email">{t('email')}</Label>
              <Input
                id="login-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@ricemill.com"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="login-pass">{t('password')}</Label>
              <Input
                id="login-pass"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
              />
            </div>
            <Button type="submit" className="w-full h-11 text-sm font-semibold" disabled={submitting || loading}>
              <Lock className="h-4 w-4" />
              {submitting ? t('signingIn') : t('signIn')}
            </Button>
          </form>

          {/* Presentation & Demo Access Control Panel */}
          <div className="rounded-2xl border-2 border-amber-300/80 bg-gradient-to-br from-amber-50 to-emerald-50/40 p-5 shadow-sm space-y-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="h-8 w-8 rounded-lg bg-amber-400 text-emerald-950 flex items-center justify-center shrink-0">
                  <KeyRound className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">{t('demoPanelTitle')}</h3>
                  <p className="text-[11px] text-slate-600 leading-tight mt-0.5">{t('demoPanelSubtitle')}</p>
                </div>
              </div>
              {demoStatusLoaded && (
                <Badge variant={demoEnabled ? 'default' : 'red'} className="shrink-0">
                  {demoEnabled ? (
                    <span className="inline-flex items-center gap-1">
                      <CheckCircle2 className="h-3 w-3" /> Active
                    </span>
                  ) : (
                    'Revoked'
                  )}
                </Badge>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <Label>{t('selectRole')}</Label>
                <Select value={selectedRole} onChange={(e) => setSelectedRole(e.target.value)}>
                  {defaultRoles.map((r) => (
                    <option key={r.slug} value={r.slug}>
                      {r.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Presenter Name</Label>
                <Input
                  value={demoName}
                  onChange={(e) => setDemoName(e.target.value)}
                  placeholder="Guest Presenter"
                  className="bg-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <Button
                type="button"
                variant="amber"
                onClick={handleCreateDemo}
                disabled={demoBusy}
                className="w-full"
              >
                <Play className="h-4 w-4" />
                {demoBusy ? 'Preparing...' : t('createDemoBtn')}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={handleRemoveDemo}
                disabled={demoBusy || !demoEnabled}
                className="w-full border-rose-300 text-rose-700 hover:bg-rose-50 hover:text-rose-800"
              >
                <ShieldOff className="h-4 w-4" />
                {t('removeDemoBtn')}
              </Button>
            </div>

            <div className="flex items-center gap-1.5 text-[10px] text-slate-600 pt-1 border-t border-amber-200/70">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
              <span>
                Removing demo access immediately revokes all demo sessions & blocks RLS access without affecting permanent staff accounts.
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
