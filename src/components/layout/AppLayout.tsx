import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Users, ShoppingBasket, Scale, Warehouse, Factory,
  Package, ReceiptText, Recycle, Truck, Wallet, BookOpenCheck,
  UserCog, Wrench, BarChart3, Settings, Menu, LogOut, Globe,
  ShieldOff, Wheat, X,
} from 'lucide-react';
import { useAppStore } from '@/store/appStore';
import { useAuthStore } from '@/store/authStore';
import { LANGUAGE_LABELS, Language, TranslationKey } from '@/i18n/translations';
import { WeightUnit } from '@/lib/formatters';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

interface NavItem {
  to: string;
  labelKey: TranslationKey;
  icon: React.ComponentType<{ className?: string }>;
  module: string;
  group: string;
}

const navItems: NavItem[] = [
  { to: '/', labelKey: 'nav_dashboard', icon: LayoutDashboard, module: 'dashboard', group: 'Overview' },
  { to: '/farmers', labelKey: 'nav_farmers', icon: Users, module: 'farmers', group: 'Procurement' },
  { to: '/procurement', labelKey: 'nav_procurement', icon: ShoppingBasket, module: 'procurement', group: 'Procurement' },
  { to: '/weighbridge', labelKey: 'nav_weighbridge', icon: Scale, module: 'weighbridge', group: 'Procurement' },
  { to: '/paddy-stock', labelKey: 'nav_paddy_stock', icon: Warehouse, module: 'inventory', group: 'Production & Stock' },
  { to: '/production', labelKey: 'nav_production', icon: Factory, module: 'production', group: 'Production & Stock' },
  { to: '/finished-goods', labelKey: 'nav_finished_goods', icon: Package, module: 'inventory', group: 'Production & Stock' },
  { to: '/byproducts', labelKey: 'nav_byproducts', icon: Recycle, module: 'byproducts', group: 'Production & Stock' },
  { to: '/sales', labelKey: 'nav_sales', icon: ReceiptText, module: 'sales', group: 'Commercial' },
  { to: '/suppliers', labelKey: 'nav_suppliers', icon: Truck, module: 'suppliers', group: 'Commercial' },
  { to: '/expenses', labelKey: 'nav_expenses', icon: Wallet, module: 'expenses', group: 'Finance' },
  { to: '/accounting', labelKey: 'nav_accounting', icon: BookOpenCheck, module: 'accounting', group: 'Finance' },
  { to: '/employees', labelKey: 'nav_employees', icon: UserCog, module: 'employees', group: 'Operations' },
  { to: '/machinery', labelKey: 'nav_machinery', icon: Wrench, module: 'machinery', group: 'Operations' },
  { to: '/reports', labelKey: 'nav_reports', icon: BarChart3, module: 'reports', group: 'Analytics' },
  { to: '/admin', labelKey: 'nav_admin', icon: Settings, module: 'admin', group: 'System' },
];

export function AppLayout({ children }: { children: React.ReactNode }) {
  const { language, setLanguage, weightUnit, setWeightUnit, sidebarOpen, toggleSidebar, setSidebarOpen, t, toast } =
    useAppStore();
  const { profile, organization, signOut, removeDemoAccess, hasPermission } = useAuthStore();
  const navigate = useNavigate();

  const visibleItems = navItems.filter((item) => {
    if (item.module === 'dashboard') return true;
    return hasPermission(item.module, 'view');
  });

  const groups = Array.from(new Set(visibleItems.map((i) => i.group)));

  const handleLogout = async () => {
    await signOut();
    navigate('/login');
  };

  const handleRemoveDemo = async () => {
    const res = await removeDemoAccess();
    if (res.ok) {
      toast(t('demoRemovedMsg'), 'info');
      navigate('/login');
    } else {
      toast(res.error || 'Failed to remove demo access', 'error');
    }
  };

  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Mobile Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Left Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen bg-gradient-to-b from-[#042f2e] via-[#064e3b] to-[#022c22] text-emerald-50 flex flex-col transition-all duration-200 shrink-0 no-print ${
          sidebarOpen ? 'w-64 translate-x-0' : 'w-0 -translate-x-full lg:w-0 overflow-hidden'
        }`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-white/10 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-amber-400 text-emerald-950 flex items-center justify-center shadow-md shrink-0">
              <Wheat className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="font-bold text-sm text-white truncate">{t('appName')}</p>
              <p className="text-[10px] text-emerald-200/80 truncate">{organization?.city || 'Miryalaguda, TS'}</p>
            </div>
          </div>
          <button onClick={() => setSidebarOpen(false)} className="lg:hidden text-emerald-200 hover:text-white p-1">
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto erp-sidebar-scroll px-3 py-3 space-y-4">
          {groups.map((grp) => (
            <div key={grp}>
              <p className="px-3 mb-1.5 text-[10px] font-bold uppercase tracking-widest text-emerald-300/60">
                {grp}
              </p>
              <div className="space-y-0.5">
                {visibleItems
                  .filter((i) => i.group === grp)
                  .map((item) => {
                    const Icon = item.icon;
                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        end={item.to === '/'}
                        onClick={() => {
                          if (window.innerWidth < 1024) setSidebarOpen(false);
                        }}
                        className={({ isActive }) =>
                          `flex items-center gap-3 px-3 py-2.5 rounded-lg text-[13px] font-medium transition-all ${
                            isActive
                              ? 'bg-amber-400 text-emerald-950 shadow-sm font-semibold'
                              : 'text-emerald-100/85 hover:bg-white/10 hover:text-white'
                          }`
                        }
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="truncate">{t(item.labelKey)}</span>
                      </NavLink>
                    );
                  })}
              </div>
            </div>
          ))}
        </nav>

        <div className="p-3 border-t border-white/10 bg-black/15 shrink-0">
          <div className="flex items-center gap-2.5 px-2 py-1.5">
            <div className="h-8 w-8 rounded-full bg-emerald-500/30 border border-emerald-400/40 flex items-center justify-center text-xs font-bold text-amber-300 shrink-0">
              {(profile?.full_name || 'U').slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-white truncate">{profile?.full_name}</p>
              <p className="text-[10px] text-emerald-200/75 truncate">{profile?.role_name}</p>
            </div>
          </div>
          {profile?.is_demo && (
            <button
              onClick={handleRemoveDemo}
              className="mt-2 w-full flex items-center justify-center gap-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/30 text-rose-100 text-[11px] font-semibold py-1.5 transition"
            >
              <ShieldOff className="h-3.5 w-3.5" />
              {t('removeDemoBtn')}
            </button>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 h-16 bg-white/90 backdrop-blur-md border-b border-border/80 px-4 sm:px-6 flex items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={toggleSidebar}
              className="p-2 rounded-lg hover:bg-slate-100 text-slate-700 transition"
              aria-label="Toggle Menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden sm:block min-w-0">
              <p className="text-sm font-bold text-slate-900 truncate">{organization?.name || t('appName')}</p>
              <p className="text-[11px] text-muted-foreground truncate">
                GSTIN: {organization?.gstin || '36AABCS8492K1Z5'} • {profile?.role_name}
              </p>
            </div>
            {profile?.is_demo && (
              <Badge variant="amber" className="shrink-0">
                {t('demoBadge')}
              </Badge>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Weight Unit Selector */}
            <div className="hidden md:flex items-center bg-slate-100 rounded-lg p-0.5 border border-slate-200/80">
              {(['kg', 'quintal', 'ton'] as WeightUnit[]).map((u) => (
                <button
                  key={u}
                  onClick={() => setWeightUnit(u)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold uppercase transition ${
                    weightUnit === u ? 'bg-white text-emerald-800 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {u === 'quintal' ? 'QTL' : u === 'ton' ? 'MT' : 'KG'}
                </button>
              ))}
            </div>

            {/* Language Selector: English / Telugu / Hindi */}
            <div className="flex items-center gap-1 bg-emerald-50 border border-emerald-200/80 rounded-lg px-2 py-1">
              <Globe className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as Language)}
                className="bg-transparent text-xs font-semibold text-emerald-900 focus:outline-none cursor-pointer"
                aria-label={t('language')}
              >
                {(Object.keys(LANGUAGE_LABELS) as Language[]).map((lang) => (
                  <option key={lang} value={lang}>
                    {LANGUAGE_LABELS[lang]}
                  </option>
                ))}
              </select>
            </div>

            <Button variant="ghost" size="sm" onClick={handleLogout} className="text-slate-600 hover:text-rose-700">
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">{t('logout')}</span>
            </Button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1600px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
