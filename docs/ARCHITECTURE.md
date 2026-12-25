# Rice Mill Management ERP — System Architecture

## 1. Executive Summary
A production-grade, multi-tenant, role-based Rice Mill Management ERP tailored for commercial Indian rice milling operations. It covers the full grain-to-cash lifecycle: farmer onboarding, weighbridge operations, paddy procurement, godown inventory, rice milling & recovery tracking, finished goods & byproduct management, GST billing & sales, non-paddy supplier procurement, operating expenses, double-entry accounting, HR/labour payroll, machinery maintenance, and 16 exportable analytical reports.

## 2. Technology Stack
- **Frontend**: React 19 + TypeScript + Vite
- **Styling & UI**: Tailwind CSS + shadcn/ui (Radix primitives) + Lucide React icons
- **State & Forms**: Zustand (app/auth/language state) + React Hook Form + Zod validation
- **Charts & Exports**: Recharts (analytics), SheetJS (`xlsx`) for Excel, `jspdf` + `jspdf-autotable` for PDFs & thermal/A4 printouts
- **Localization (i18n)**: Custom typed i18n engine supporting **English (`en`)**, **Telugu (`te`)**, and **Hindi (`hi`)** with instant switching across UI, dashboards, tables, and printable slips/invoices
- **Backend & Database**: Supabase (PostgreSQL 17, Row Level Security, PL/pgSQL atomic RPC functions, Supabase Auth, Supabase Storage, Supabase Edge Functions)
- **Version Control & Hosting**: GitHub (`main` and `development` branches) + Vercel production hosting

## 3. Multi-Layer Modular Architecture
```
src/
├── main.tsx                    # App bootstrap & ErrorBoundary
├── App.tsx                     # Router, AuthProvider, ProtectedRoute, Layout
├── i18n/                       # Typed dictionaries: en.ts, te.ts, hi.ts + translator hook
├── lib/
│   ├── supabase.ts             # Supabase client (publishable/anon key only; zero service_role)
│   ├── formatters.ts           # INR currency, Indian numbering, weight conversions (KG/QTL/TON/BAG)
│   └── exportUtils.ts          # PDF (jsPDF) & Excel (xlsx) generators + print helpers
├── store/
│   ├── authStore.ts            # Session, profile, role, permissions matrix
│   └── appStore.ts             # Language, weight unit preference, active filters, sidebar state
├── services/                   # Typed Supabase data access & RPC wrappers (no UI logic)
│   ├── dashboardService.ts
│   ├── farmerService.ts
│   ├── procurementService.ts
│   ├── weighbridgeService.ts
│   ├── inventoryService.ts
│   ├── productionService.ts
│   ├── salesService.ts
│   ├── supplierService.ts
│   ├── expenseService.ts
│   ├── accountingService.ts
│   ├── employeeService.ts
│   ├── machineryService.ts
│   ├── reportService.ts
│   └── adminService.ts
├── components/
│   ├── ui/                     # Reusable shadcn/ui primitives (Button, Card, Table, Dialog, Badge...)
│   ├── layout/                 # Sidebar, TopBar, LanguageSwitcher, UnitSelector, RoleGuard
│   ├── common/                 # DataTable, StatCard, PrintModal, ConfirmDialog, EmptyState
│   └── print/                  # Printable Purchase Receipt, Weighment Slip, Tax Invoice, Challan
└── pages/                      # 16 domain module pages + Login + Admin/Settings
```

## 4. Security & Authorization Architecture
1. **Authentication**: Supabase Auth (email/password) with session persistence.
2. **Presentation / Demo Access Control**:
   - A dedicated Supabase Edge Function (`demo-access`) manages demo/presentation users securely on the server using `SUPABASE_SERVICE_ROLE_KEY` (never exposed to browser).
   - Authorized presenters / Super Admins can **Create / Enable Demo Access** (provisioning role-based demo credentials or one-click presentation login) and **Remove / Revoke Demo Access** (disabling demo mode and revoking demo login access immediately after the presentation).
3. **Database-Level RBAC & Multi-Tenancy**:
   - Every tenant-scoped table carries `organization_id` with PostgreSQL RLS policies enforcing `organization_id = public.current_org_id()`.
   - Helper functions `public.has_permission(module_key, action_key)` inspect `user_profiles -> roles -> role_permissions -> permissions` using `SECURITY DEFINER` with locked `search_path` and `auth.uid()` checks.
   - Sensitive columns (Farmer bank account details, Aadhaar reference) are protected via a security-invoker / masked RPC or column-level access guard so only `super_admin`, `mill_manager`, `accountant`, and `purchase_operator` (masked for others) view sensitive financial/ID details.
4. **Storage Security**:
   - Private bucket `erp-attachments` for expense bills, machine documents, and weighment photos, scoped by `organization_id/` path prefix with RLS policies on `storage.objects`.

## 5. Atomic Business Transactions (PostgreSQL RPCs)
All critical stock and financial operations run inside single PostgreSQL transactions (`BEGIN ... COMMIT` via PL/pgSQL functions) with `SELECT ... FOR UPDATE` row locking to prevent race conditions and negative stock:
1. `rpc_create_paddy_purchase`: Validates inputs, generates unique `PUR-...` number, inserts `paddy_purchases` + `purchase_items`, upserts/creates raw paddy `inventory_batches`, writes `inventory_transactions`, updates farmer balance, posts double-entry `journal_entries` (Dr Paddy Purchase / Stock, Cr Farmer Payable; if advance paid: Dr Farmer Payable, Cr Cash/Bank), and writes `audit_logs`.
2. `rpc_cancel_paddy_purchase`: Checks authorization (`approve`/`delete` permission), locks batch, verifies sufficient stock for reversal (prevents negative stock), reverses `inventory_batches`, writes reversal `inventory_transactions`, posts reversing `journal_entries`, updates status to `cancelled`, and logs audit trail.
3. `rpc_create_production_batch`: Locks input paddy `inventory_batches` (`FOR UPDATE`), verifies sufficient raw paddy stock, reconciles `input_qty = total_output + processing_loss`, deducts raw paddy, creates/increments finished goods & byproduct `inventory_batches`, computes recovery %, posts production transfer journal entries, and logs audit trail.
4. `rpc_create_sales_invoice`: Locks finished goods `inventory_batches`, checks stock availability (unless `allow_negative_stock` setting is true), checks customer credit limit, creates `sales` + `sales_items` with unique invoice number per org, deducts stock, updates customer receivable, posts double-entry journal (Dr Customer Receivable, Cr Sales, Cr GST Output; plus receipt entry if paid > 0), and logs audit trail.
5. `rpc_cancel_sales_invoice` & `rpc_create_sales_return`: Restores finished goods stock, reverses customer outstanding, and posts reversing/credit-note journal entries.
6. `rpc_record_payment_or_receipt`: Atomically records `payments` or `receipts`, updates party outstanding balance (`farmers` / `suppliers` / `customers` / `employees`), and posts double-entry journal entries (Dr Payable / Cr Cash-Bank, or Dr Cash-Bank / Cr Receivable).
7. `rpc_approve_expense`: Moves expense from `pending` to `approved`/`paid`, posts expense + cash/bank/payable journal entries, and records audit log.
