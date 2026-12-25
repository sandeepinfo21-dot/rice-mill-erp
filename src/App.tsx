import React, { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useAuthStore } from '@/store/authStore';
import { AppLayout } from '@/components/layout/AppLayout';
import { ToastContainer } from '@/components/common/ToastContainer';
import { LoginPage } from '@/pages/LoginPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { FarmersPage } from '@/pages/FarmersPage';
import { ProcurementPage } from '@/pages/ProcurementPage';
import { WeighbridgePage } from '@/pages/WeighbridgePage';
import { PaddyStockPage } from '@/pages/PaddyStockPage';
import { ProductionPage } from '@/pages/ProductionPage';
import { SalesPage } from '@/pages/SalesPage';
import { SuppliersPage } from '@/pages/SuppliersPage';
import { ExpensesPage } from '@/pages/ExpensesPage';
import { AccountingPage } from '@/pages/AccountingPage';
import { EmployeesPage } from '@/pages/EmployeesPage';
import { MachineryPage } from '@/pages/MachineryPage';
import { ReportsPage } from '@/pages/ReportsPage';
import { AdminPage } from '@/pages/AdminPage';
import { ShieldAlert } from 'lucide-react';

function ProtectedRoute({ children, module }: { children: React.ReactNode; module?: string }) {
  const { profile, initialized, loading, hasPermission } = useAuthStore();

  if (!initialized || loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 gap-3">
        <div className="h-10 w-10 rounded-full border-4 border-emerald-700 border-t-transparent animate-spin" />
        <p className="text-sm font-medium text-slate-600">Loading Sri Lakshmi Rice Mill ERP...</p>
      </div>
    );
  }

  if (!profile) {
    return <Navigate to="/login" replace />;
  }

  if (module && module !== 'dashboard' && !hasPermission(module, 'view')) {
    return (
      <AppLayout>
        <div className="max-w-lg mx-auto my-20 bg-white border border-rose-200 rounded-2xl p-8 text-center space-y-3 shadow-sm">
          <ShieldAlert className="h-12 w-12 text-rose-500 mx-auto" />
          <h2 className="text-xl font-bold text-slate-900">Access Restricted</h2>
          <p className="text-sm text-muted-foreground">
            Your role (<strong>{profile.role_name}</strong>) does not have permission to view the <strong>{module}</strong> module.
            Both frontend routes and Supabase PostgreSQL RLS enforce this restriction.
          </p>
        </div>
      </AppLayout>
    );
  }

  return <AppLayout>{children}</AppLayout>;
}

export default function App() {
  const initialize = useAuthStore((s) => s.initialize);

  useEffect(() => {
    initialize();
  }, [initialize]);

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/" element={<ProtectedRoute module="dashboard"><DashboardPage /></ProtectedRoute>} />
        <Route path="/farmers" element={<ProtectedRoute module="farmers"><FarmersPage /></ProtectedRoute>} />
        <Route path="/procurement" element={<ProtectedRoute module="procurement"><ProcurementPage /></ProtectedRoute>} />
        <Route path="/weighbridge" element={<ProtectedRoute module="weighbridge"><WeighbridgePage /></ProtectedRoute>} />
        <Route path="/paddy-stock" element={<ProtectedRoute module="inventory"><PaddyStockPage mode="paddy" /></ProtectedRoute>} />
        <Route path="/production" element={<ProtectedRoute module="production"><ProductionPage /></ProtectedRoute>} />
        <Route path="/finished-goods" element={<ProtectedRoute module="inventory"><PaddyStockPage mode="finished_goods" /></ProtectedRoute>} />
        <Route path="/byproducts" element={<ProtectedRoute module="byproducts"><PaddyStockPage mode="byproducts" /></ProtectedRoute>} />
        <Route path="/sales" element={<ProtectedRoute module="sales"><SalesPage /></ProtectedRoute>} />
        <Route path="/suppliers" element={<ProtectedRoute module="suppliers"><SuppliersPage /></ProtectedRoute>} />
        <Route path="/expenses" element={<ProtectedRoute module="expenses"><ExpensesPage /></ProtectedRoute>} />
        <Route path="/accounting" element={<ProtectedRoute module="accounting"><AccountingPage /></ProtectedRoute>} />
        <Route path="/employees" element={<ProtectedRoute module="employees"><EmployeesPage /></ProtectedRoute>} />
        <Route path="/machinery" element={<ProtectedRoute module="machinery"><MachineryPage /></ProtectedRoute>} />
        <Route path="/reports" element={<ProtectedRoute module="reports"><ReportsPage /></ProtectedRoute>} />
        <Route path="/admin" element={<ProtectedRoute module="admin"><AdminPage /></ProtectedRoute>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <ToastContainer />
    </BrowserRouter>
  );
}
