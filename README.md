# Sri Lakshmi Agro Rice Mill Management ERP

A production-ready, multilingual (**English**, **Telugu / తెలుగు**, **Hindi / हिन्दी**) Rice Mill Management ERP built with **React 18 + TypeScript + Tailwind CSS + shadcn/ui + Supabase PostgreSQL (RLS + Atomic RPCs) + Recharts + Vercel**.

## Key Features
- **16 Complete ERP Modules**: Executive Dashboard, Farmer Management, Paddy Procurement, Weighbridge, Paddy Stock, Milling & Production, Finished Goods Inventory, Sales & GST Billing, Byproducts, Suppliers & Stores, Expenses (with Storage attachments), Double-Entry Finance & Accounting, Employees & Labour, Machinery & Maintenance, 16 Exportable Reports (Excel & PDF), and Admin/RBAC Settings.
- **Multilingual UI**: Instant switching between **English**, **తెలుగు (Telugu)**, and **हिन्दी (Hindi)** across the login screen, navigation, dashboard KPIs, charts, and controls.
- **Presentation & Demo Login Lifecycle**: Create a role-based presentation demo login straight from the Login screen (all 7 RBAC roles supported) and revoke/remove all demo access with one click after the presentation.
- **Atomic PostgreSQL Transactions**: All critical stock & accounting operations run via `SECURITY DEFINER` PL/pgSQL RPCs with `FOR UPDATE` row locking and balanced double-entry journal posting.
- **Strict Security**: Row Level Security (RLS) enabled on all 36 tables; `anon` revoked from all internal and operational RPCs; farmer bank/Aadhaar fields masked for unauthorized roles; zero `service_role` keys in frontend code.

## Project Structure
- `docs/`: System architecture, Mermaid ER diagram, critical business workflows, and roadmap.
- `supabase/migrations/`: `001_schema.sql` through `006_presentation_demo_and_admin_rpcs.sql`.
- `supabase/functions/demo-access/`: Edge Function source for admin/demo lifecycle.
- `src/`: Modular React + TypeScript application (`components/`, `pages/`, `store/`, `lib/`, `i18n/`).

## Local Development
```bash
cp .env.example .env
npm install
npm run dev
```
