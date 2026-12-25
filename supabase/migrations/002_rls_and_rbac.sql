-- Migration 002: RBAC Seed, Security Helper Functions, RLS Policies, Storage Bucket

-- Helper: current authenticated user's organization_id
CREATE OR REPLACE FUNCTION public.current_org_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT organization_id
  FROM public.user_profiles
  WHERE id = (SELECT auth.uid())
    AND is_active = true
  LIMIT 1;
$$;

-- Helper: current authenticated user's role slug
CREATE OR REPLACE FUNCTION public.current_role_slug()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT r.slug
  FROM public.user_profiles up
  JOIN public.roles r ON r.id = up.role_id
  WHERE up.id = (SELECT auth.uid())
    AND up.is_active = true
  LIMIT 1;
$$;

-- Helper: check granular module + action permission
CREATE OR REPLACE FUNCTION public.has_permission(p_module text, p_action text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_profiles up
    JOIN public.roles r ON r.id = up.role_id
    WHERE up.id = (SELECT auth.uid())
      AND up.is_active = true
      AND (
        r.slug = 'super_admin'
        OR EXISTS (
          SELECT 1
          FROM public.role_permissions rp
          JOIN public.permissions p ON p.id = rp.permission_id
          WHERE rp.role_id = r.id
            AND p.module = p_module
            AND p.action = p_action
        )
      )
  );
$$;

-- Enable RLS on ALL public tables
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.application_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.warehouses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.farmers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_payroll ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.weighbridge_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.paddy_purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.machinery ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.maintenance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.production_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.production_inputs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.production_outputs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_returns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supplier_purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.journal_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.journal_entry_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Organizations policies
CREATE POLICY "org_select" ON public.organizations FOR SELECT TO authenticated
  USING (id = (SELECT public.current_org_id()));
CREATE POLICY "org_update_admin" ON public.organizations FOR UPDATE TO authenticated
  USING (id = (SELECT public.current_org_id()) AND public.has_permission('admin', 'edit'))
  WITH CHECK (id = (SELECT public.current_org_id()));

-- Roles & Permissions read policies
CREATE POLICY "roles_select" ON public.roles FOR SELECT TO authenticated
  USING (organization_id IS NULL OR organization_id = (SELECT public.current_org_id()));
CREATE POLICY "permissions_select" ON public.permissions FOR SELECT TO authenticated
  USING (true);
CREATE POLICY "role_permissions_select" ON public.role_permissions FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.roles r
      WHERE r.id = role_id
        AND (r.organization_id IS NULL OR r.organization_id = (SELECT public.current_org_id()))
    )
  );
CREATE POLICY "role_permissions_manage" ON public.role_permissions FOR ALL TO authenticated
  USING (public.current_role_slug() = 'super_admin')
  WITH CHECK (public.current_role_slug() = 'super_admin');

-- User Profiles policies
CREATE POLICY "profiles_select_org" ON public.user_profiles FOR SELECT TO authenticated
  USING (organization_id = (SELECT public.current_org_id()));
CREATE POLICY "profiles_update_self_or_admin" ON public.user_profiles FOR UPDATE TO authenticated
  USING (
    organization_id = (SELECT public.current_org_id())
    AND (id = (SELECT auth.uid()) OR public.has_permission('admin', 'edit'))
  )
  WITH CHECK (organization_id = (SELECT public.current_org_id()));

-- Application Settings policies
CREATE POLICY "settings_select" ON public.application_settings FOR SELECT TO authenticated
  USING (organization_id = (SELECT public.current_org_id()));
CREATE POLICY "settings_update" ON public.application_settings FOR UPDATE TO authenticated
  USING (organization_id = (SELECT public.current_org_id()) AND public.has_permission('admin', 'edit'))
  WITH CHECK (organization_id = (SELECT public.current_org_id()));

-- Macro generator for standard org + module RBAC policies
DO $$
DECLARE
  rec record;
BEGIN
  FOR rec IN
    SELECT * FROM (VALUES
      ('warehouses', 'inventory'),
      ('product_categories', 'inventory'),
      ('products', 'inventory'),
      ('farmers', 'farmers'),
      ('customers', 'sales'),
      ('suppliers', 'suppliers'),
      ('employees', 'employees'),
      ('employee_attendance', 'employees'),
      ('employee_payroll', 'employees'),
      ('inventory_batches', 'inventory'),
      ('inventory_transactions', 'inventory'),
      ('weighbridge_entries', 'weighbridge'),
      ('paddy_purchases', 'procurement'),
      ('purchase_items', 'procurement'),
      ('machinery', 'machinery'),
      ('maintenance_records', 'machinery'),
      ('production_batches', 'production'),
      ('production_inputs', 'production'),
      ('production_outputs', 'production'),
      ('sales', 'sales'),
      ('sales_items', 'sales'),
      ('sales_returns', 'sales'),
      ('supplier_purchases', 'suppliers'),
      ('accounts', 'accounting'),
      ('expenses', 'expenses'),
      ('journal_entries', 'accounting'),
      ('journal_entry_lines', 'accounting'),
      ('payments', 'accounting'),
      ('receipts', 'accounting')
    ) AS t(tbl, mod_name)
  LOOP
    -- Strict module-scoped SELECT with explicit read access for reporting/admin roles where appropriate
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (
        organization_id = (SELECT public.current_org_id())
        AND (
          public.has_permission(%L, ''view'')
          OR (%L IN (''warehouses'',''product_categories'',''products'',''inventory_batches'',''inventory_transactions'') AND (public.has_permission(''procurement'', ''view'') OR public.has_permission(''production'', ''view'') OR public.has_permission(''sales'', ''view'')))
          OR (%L = ''accounts'' AND (public.has_permission(''expenses'', ''view'') OR public.has_permission(''procurement'', ''view'') OR public.has_permission(''sales'', ''view'')))
          OR (%L = ''machinery'' AND public.has_permission(''production'', ''view''))
        )
      )',
      rec.tbl || '_select', rec.tbl, rec.mod_name, rec.tbl, rec.tbl, rec.tbl
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (
        organization_id = (SELECT public.current_org_id())
        AND public.has_permission(%L, ''create'')
      )',
      rec.tbl || '_insert', rec.tbl, rec.mod_name
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (
        organization_id = (SELECT public.current_org_id())
        AND public.has_permission(%L, ''edit'')
      ) WITH CHECK (
        organization_id = (SELECT public.current_org_id())
      )',
      rec.tbl || '_update', rec.tbl, rec.mod_name
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (
        organization_id = (SELECT public.current_org_id())
        AND public.has_permission(%L, ''delete'')
      )',
      rec.tbl || '_delete', rec.tbl, rec.mod_name
    );
  END LOOP;
END;
$$;

-- Audit Logs: view by admin/accountant/mill_manager, insert by authenticated org users
CREATE POLICY "audit_select" ON public.audit_logs FOR SELECT TO authenticated
  USING (
    organization_id = (SELECT public.current_org_id())
    AND (public.has_permission('admin', 'view') OR public.has_permission('accounting', 'view'))
  );
CREATE POLICY "audit_insert" ON public.audit_logs FOR INSERT TO authenticated
  WITH CHECK (organization_id = (SELECT public.current_org_id()));

-- Storage Bucket for Expense Bills & Documents
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'erp-attachments',
  'erp-attachments',
  false,
  10485760,
  ARRAY['image/jpeg','image/png','image/webp','application/pdf']
)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "erp_attachments_select" ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'erp-attachments'
    AND split_part(name, '/', 1) = (SELECT public.current_org_id()::text)
  );

CREATE POLICY "erp_attachments_insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'erp-attachments'
    AND split_part(name, '/', 1) = (SELECT public.current_org_id()::text)
  );

CREATE POLICY "erp_attachments_update" ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'erp-attachments'
    AND split_part(name, '/', 1) = (SELECT public.current_org_id()::text)
  );

CREATE POLICY "erp_attachments_delete" ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'erp-attachments'
    AND split_part(name, '/', 1) = (SELECT public.current_org_id()::text)
  );
