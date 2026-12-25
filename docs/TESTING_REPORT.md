# Testing & Verification Report

## Executed Verification Checks (Live Supabase PostgreSQL 17)
1. **Database Schema & Migrations**: All 6 migrations (`001_schema` through `006_presentation_demo_and_admin_rpcs`) applied cleanly across 36 normalized tables with RLS enabled on every table.
2. **Security Advisors (`get_advisors`)**: Zero `anon_security_definer_function_executable` warnings; `internal_post_journal` and `next_doc_no` revoked from `PUBLIC`, `anon`, and `authenticated`; operational RPCs restricted to `authenticated`.
3. **Unauthenticated Block Test**: Calling `rpc_get_farmers_list` without JWT returned HTTP `401` (`PASS_BLOCKED`).
4. **Role-Based Access Control (RBAC)**: Switched demo session to `sales_operator` (7 permissions granted) -> calling `rpc_get_farmers_list` returned HTTP `400` permission denied (`PASS_BLOCKED`).
5. **Presentation Demo Access Lifecycle**:
   - Created/enabled demo login -> `auth_active=True`, `role=super_admin`.
   - Called `rpc_presentation_demo('remove_demo')` -> `demo_enabled=False`, `auth_active=False`, immediately revoking active demo JWT access.
   - Re-enabled for presentation delivery -> `auth_active=True`.
6. **Atomic Procurement & Cancellation Reversal Test**:
   - Baseline raw paddy stock: `770 Qtl`.
   - Executed `rpc_create_paddy_purchase` (12,000 KG gross, 2,000 KG tare = 100 Qtl net) -> stock atomically increased to `870 Qtl`.
   - Executed `rpc_cancel_paddy_purchase` -> stock atomically reversed back to `770 Qtl` with balanced reversing journal entries and audit log.
7. **Frontend Production Build**: Verified with `tsc -b && vite build`.
