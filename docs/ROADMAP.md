# Rice Mill Management ERP — Development Roadmap

- **Phase 1: Architecture & Workflows** — Completed (`docs/ARCHITECTURE.md`, `docs/ER_DIAGRAM.md`, `docs/WORKFLOWS.md`).
- **Phase 2: Database Infrastructure, RLS, RPCs & Edge Function**
  - Create normalized PostgreSQL migrations (`001_schema.sql`, `002_rls_and_rbac.sql`, `003_rpcs.sql`, `004_seed_data.sql`) in `supabase/migrations/`.
  - Create Storage bucket `erp-attachments` with RLS policies.
  - Deploy Supabase Edge Function `demo-access` for creating/removing presentation demo logins and user management.
  - Run `get_advisors` security & performance checks.
- **Phase 3: Frontend Foundation & Multilingual I18n**
  - Initialize Vite + React + TypeScript + Tailwind CSS + shadcn/ui components.
  - Implement English, Telugu (`తెలుగు`), and Hindi (`हिन्दी`) translations.
  - Implement Login page with Supabase Auth + Presentation Demo Login Creator/Remover.
- **Phase 4: Core Modules (Dashboard, Farmers, Procurement, Weighbridge, Paddy Stock)**
- **Phase 5: Milling & Inventory (Production Batches, Finished Goods, Byproducts)**
- **Phase 6: Commercial & HR/Maintenance (Sales/GST/Returns, Suppliers, Expenses, Employees, Machinery)**
- **Phase 7: Double-Entry Finance & 16 Exportable Reports (Excel + PDF)**
- **Phase 8: Automated Testing, GitHub Repo Push (`main` + `development`) & Vercel Production Deployment**
