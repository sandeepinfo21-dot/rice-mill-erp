-- Migration 001: Normalized Rice Mill ERP Schema
-- PostgreSQL 17 / Supabase

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Trigger helper for updated_at
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- 1. Organizations
CREATE TABLE public.organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  legal_name text,
  gstin text,
  pan text,
  address text,
  city text,
  state text DEFAULT 'Telangana',
  state_code text DEFAULT '36',
  phone text,
  email text,
  financial_year_start_month int NOT NULL DEFAULT 4 CHECK (financial_year_start_month BETWEEN 1 AND 12),
  demo_access_enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Roles
CREATE TABLE public.roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid REFERENCES public.organizations(id) ON DELETE CASCADE,
  slug text NOT NULL,
  name text NOT NULL,
  description text,
  is_system boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, slug)
);

-- 3. Permissions
CREATE TABLE public.permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  module text NOT NULL,
  action text NOT NULL CHECK (action IN ('view', 'create', 'edit', 'delete', 'approve', 'export')),
  description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (module, action)
);

-- 4. Role Permissions
CREATE TABLE public.role_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  role_id uuid NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  permission_id uuid NOT NULL REFERENCES public.permissions(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (role_id, permission_id)
);

-- 5. User Profiles
CREATE TABLE public.user_profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  role_id uuid NOT NULL REFERENCES public.roles(id),
  full_name text NOT NULL,
  email text NOT NULL,
  phone text,
  preferred_language text NOT NULL DEFAULT 'en' CHECK (preferred_language IN ('en', 'te', 'hi')),
  is_active boolean NOT NULL DEFAULT true,
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 6. Application Settings
CREATE TABLE public.application_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL UNIQUE REFERENCES public.organizations(id) ON DELETE CASCADE,
  default_weight_unit text NOT NULL DEFAULT 'quintal' CHECK (default_weight_unit IN ('kg', 'quintal', 'ton')),
  allow_negative_stock boolean NOT NULL DEFAULT false,
  default_cgst_rate numeric(5,2) NOT NULL DEFAULT 2.50,
  default_sgst_rate numeric(5,2) NOT NULL DEFAULT 2.50,
  default_igst_rate numeric(5,2) NOT NULL DEFAULT 5.00,
  expected_rice_pct numeric(5,2) NOT NULL DEFAULT 65.00,
  expected_broken_pct numeric(5,2) NOT NULL DEFAULT 8.00,
  expected_bran_pct numeric(5,2) NOT NULL DEFAULT 5.00,
  expected_husk_pct numeric(5,2) NOT NULL DEFAULT 20.00,
  expected_loss_pct numeric(5,2) NOT NULL DEFAULT 2.00,
  weighbridge_port_config jsonb NOT NULL DEFAULT '{"mode":"manual","baudRate":9600,"port":"COM3"}'::jsonb,
  demo_login_allowed boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id)
);

-- 7. Warehouses / Godowns
CREATE TABLE public.warehouses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  code text NOT NULL,
  name text NOT NULL,
  warehouse_type text NOT NULL DEFAULT 'both' CHECK (warehouse_type IN ('paddy', 'finished_goods', 'byproduct', 'both')),
  location text,
  capacity_qtl numeric(14,3) NOT NULL DEFAULT 10000,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id),
  UNIQUE (organization_id, code)
);

-- 8. Product Categories
CREATE TABLE public.product_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  code text NOT NULL,
  name text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('paddy', 'finished_rice', 'byproduct', 'consumable')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id),
  UNIQUE (organization_id, code)
);

-- 9. Products
CREATE TABLE public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES public.product_categories(id),
  sku text NOT NULL,
  name text NOT NULL,
  variety text,
  grade text DEFAULT 'A',
  packaging_type text DEFAULT 'PP Bag',
  bag_size_kg numeric(10,2) NOT NULL DEFAULT 25.00,
  base_unit text NOT NULL DEFAULT 'quintal' CHECK (base_unit IN ('kg', 'quintal', 'ton', 'bag')),
  hsn_code text DEFAULT '1006',
  gst_rate numeric(5,2) NOT NULL DEFAULT 5.00,
  default_rate numeric(14,2) NOT NULL DEFAULT 0.00,
  expected_recovery_pct numeric(5,2) DEFAULT 65.00,
  low_stock_threshold_qtl numeric(12,3) NOT NULL DEFAULT 50.000,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id),
  UNIQUE (organization_id, sku)
);

-- 10. Farmers
CREATE TABLE public.farmers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  farmer_code text NOT NULL,
  name text NOT NULL,
  mobile text NOT NULL,
  address text,
  village text,
  mandal text,
  district text,
  bank_name text,
  bank_account_no text,
  ifsc_code text,
  aadhaar_ref text,
  farmer_type text NOT NULL DEFAULT 'medium' CHECK (farmer_type IN ('small', 'marginal', 'medium', 'large', 'fpo')),
  registration_date date NOT NULL DEFAULT CURRENT_DATE,
  total_purchased_qtl numeric(14,3) NOT NULL DEFAULT 0,
  total_payable numeric(14,2) NOT NULL DEFAULT 0,
  total_paid numeric(14,2) NOT NULL DEFAULT 0,
  outstanding_balance numeric(14,2) NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id),
  UNIQUE (organization_id, farmer_code)
);

-- 11. Customers
CREATE TABLE public.customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  customer_code text NOT NULL,
  name text NOT NULL,
  mobile text NOT NULL,
  address text,
  city text,
  state text DEFAULT 'Telangana',
  gstin text,
  customer_type text NOT NULL DEFAULT 'wholesaler' CHECK (customer_type IN ('wholesaler', 'distributor', 'retailer', 'exporter', 'other')),
  credit_limit numeric(14,2) NOT NULL DEFAULT 500000.00,
  payment_terms_days int NOT NULL DEFAULT 15,
  total_sales numeric(14,2) NOT NULL DEFAULT 0,
  total_received numeric(14,2) NOT NULL DEFAULT 0,
  outstanding_balance numeric(14,2) NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id),
  UNIQUE (organization_id, customer_code)
);

-- 12. Suppliers (Non-Paddy)
CREATE TABLE public.suppliers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  supplier_code text NOT NULL,
  name text NOT NULL,
  mobile text NOT NULL,
  address text,
  gstin text,
  category text NOT NULL DEFAULT 'general',
  total_purchased numeric(14,2) NOT NULL DEFAULT 0,
  total_paid numeric(14,2) NOT NULL DEFAULT 0,
  outstanding_balance numeric(14,2) NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id),
  UNIQUE (organization_id, supplier_code)
);

-- 13. Employees & Labour
CREATE TABLE public.employees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  employee_code text NOT NULL,
  name text NOT NULL,
  mobile text NOT NULL,
  role_title text NOT NULL,
  department text NOT NULL DEFAULT 'milling',
  salary_type text NOT NULL DEFAULT 'monthly' CHECK (salary_type IN ('monthly', 'daily_wage', 'per_bag')),
  base_rate numeric(12,2) NOT NULL DEFAULT 0,
  joining_date date NOT NULL DEFAULT CURRENT_DATE,
  advance_balance numeric(12,2) NOT NULL DEFAULT 0,
  total_paid numeric(14,2) NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id),
  UNIQUE (organization_id, employee_code)
);

-- 14. Employee Attendance
CREATE TABLE public.employee_attendance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  attendance_date date NOT NULL,
  status text NOT NULL CHECK (status IN ('present', 'absent', 'half_day', 'leave')),
  hours_worked numeric(5,2) NOT NULL DEFAULT 8.00,
  overtime_hours numeric(5,2) NOT NULL DEFAULT 0.00,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id),
  UNIQUE (organization_id, employee_id, attendance_date)
);

-- 15. Employee Payroll
CREATE TABLE public.employee_payroll (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  period_month text NOT NULL, -- YYYY-MM
  days_worked numeric(5,2) NOT NULL DEFAULT 0,
  base_pay numeric(12,2) NOT NULL DEFAULT 0,
  overtime_pay numeric(12,2) NOT NULL DEFAULT 0,
  advance_deducted numeric(12,2) NOT NULL DEFAULT 0,
  other_deductions numeric(12,2) NOT NULL DEFAULT 0,
  net_paid numeric(12,2) NOT NULL DEFAULT 0,
  payment_date date,
  status text NOT NULL DEFAULT 'processed' CHECK (status IN ('draft', 'processed', 'paid')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id),
  UNIQUE (organization_id, employee_id, period_month)
);

-- 16. Inventory Batches
CREATE TABLE public.inventory_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  batch_no text NOT NULL,
  product_id uuid NOT NULL REFERENCES public.products(id),
  warehouse_id uuid NOT NULL REFERENCES public.warehouses(id),
  variety text,
  season text CHECK (season IN ('Kharif', 'Rabi', 'General')),
  purchase_date date NOT NULL DEFAULT CURRENT_DATE,
  moisture_pct numeric(5,2),
  opening_qty_qtl numeric(14,3) NOT NULL DEFAULT 0,
  quantity_qtl numeric(14,3) NOT NULL DEFAULT 0 CHECK (quantity_qtl >= 0),
  bag_count int NOT NULL DEFAULT 0 CHECK (bag_count >= 0),
  avg_cost_per_qtl numeric(14,2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'depleted', 'hold')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id),
  UNIQUE (organization_id, batch_no)
);

-- 17. Inventory Transactions
CREATE TABLE public.inventory_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  batch_id uuid REFERENCES public.inventory_batches(id) ON DELETE SET NULL,
  product_id uuid NOT NULL REFERENCES public.products(id),
  warehouse_id uuid NOT NULL REFERENCES public.warehouses(id),
  txn_type text NOT NULL CHECK (txn_type IN (
    'opening', 'purchase', 'purchase_reversal', 'production_in', 'production_out',
    'sale', 'sale_return', 'sale_reversal', 'transfer_in', 'transfer_out', 'adjustment', 'physical_audit'
  )),
  direction text NOT NULL CHECK (direction IN ('IN', 'OUT')),
  quantity_qtl numeric(14,3) NOT NULL CHECK (quantity_qtl >= 0),
  bag_count int NOT NULL DEFAULT 0,
  unit_cost numeric(14,2) NOT NULL DEFAULT 0,
  reference_type text,
  reference_id uuid,
  notes text,
  txn_date date NOT NULL DEFAULT CURRENT_DATE,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id)
);

-- 18. Weighbridge Entries
CREATE TABLE public.weighbridge_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  slip_no text NOT NULL,
  vehicle_no text NOT NULL,
  party_type text NOT NULL DEFAULT 'farmer' CHECK (party_type IN ('farmer', 'supplier', 'customer')),
  farmer_id uuid REFERENCES public.farmers(id),
  supplier_id uuid REFERENCES public.suppliers(id),
  customer_id uuid REFERENCES public.customers(id),
  driver_name text,
  material_desc text,
  first_weight_kg numeric(14,2) NOT NULL CHECK (first_weight_kg >= 0),
  first_weight_at timestamptz NOT NULL DEFAULT now(),
  second_weight_kg numeric(14,2) CHECK (second_weight_kg >= 0),
  second_weight_at timestamptz,
  net_weight_kg numeric(14,2) GENERATED ALWAYS AS (
    CASE WHEN second_weight_kg IS NOT NULL THEN ABS(first_weight_kg - second_weight_kg) ELSE NULL END
  ) STORED,
  is_manual_corrected boolean NOT NULL DEFAULT false,
  correction_reason text,
  status text NOT NULL DEFAULT 'first_weight' CHECK (status IN ('first_weight', 'completed', 'linked', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id),
  UNIQUE (organization_id, slip_no)
);

-- 19. Paddy Purchases
CREATE TABLE public.paddy_purchases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  purchase_no text NOT NULL,
  purchase_date date NOT NULL DEFAULT CURRENT_DATE,
  farmer_id uuid NOT NULL REFERENCES public.farmers(id),
  warehouse_id uuid NOT NULL REFERENCES public.warehouses(id),
  weighbridge_id uuid REFERENCES public.weighbridge_entries(id),
  vehicle_no text,
  season text NOT NULL DEFAULT 'Kharif' CHECK (season IN ('Kharif', 'Rabi')),
  status text NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'cancelled')),
  total_gross_kg numeric(14,2) NOT NULL DEFAULT 0,
  total_tare_kg numeric(14,2) NOT NULL DEFAULT 0,
  total_net_qtl numeric(14,3) NOT NULL DEFAULT 0,
  gross_amount numeric(14,2) NOT NULL DEFAULT 0,
  deductions_amount numeric(14,2) NOT NULL DEFAULT 0,
  final_payable numeric(14,2) NOT NULL DEFAULT 0,
  advance_paid numeric(14,2) NOT NULL DEFAULT 0,
  balance_amount numeric(14,2) NOT NULL DEFAULT 0,
  notes text,
  cancelled_reason text,
  cancelled_by uuid REFERENCES auth.users(id),
  cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id),
  UNIQUE (organization_id, purchase_no)
);

-- 20. Purchase Items
CREATE TABLE public.purchase_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  purchase_id uuid NOT NULL REFERENCES public.paddy_purchases(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id),
  batch_id uuid REFERENCES public.inventory_batches(id),
  variety text NOT NULL,
  input_unit text NOT NULL DEFAULT 'quintal' CHECK (input_unit IN ('kg', 'quintal', 'ton')),
  gross_weight_kg numeric(14,2) NOT NULL,
  tare_weight_kg numeric(14,2) NOT NULL DEFAULT 0,
  net_weight_qtl numeric(14,3) NOT NULL,
  moisture_pct numeric(5,2) NOT NULL DEFAULT 14.00,
  quality_grade text NOT NULL DEFAULT 'Grade-A',
  rate_per_qtl numeric(12,2) NOT NULL,
  deduction_amount numeric(12,2) NOT NULL DEFAULT 0,
  line_amount numeric(14,2) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 21. Machinery (needed before production_batches FK)
CREATE TABLE public.machinery (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  machine_code text NOT NULL,
  name text NOT NULL,
  machine_type text NOT NULL,
  manufacturer text,
  serial_no text,
  purchase_date date,
  purchase_cost numeric(14,2) NOT NULL DEFAULT 0,
  capacity_tph numeric(8,2) DEFAULT 4.00,
  service_interval_days int NOT NULL DEFAULT 90,
  last_service_date date,
  next_service_date date,
  status text NOT NULL DEFAULT 'operational' CHECK (status IN ('operational', 'maintenance', 'breakdown', 'retired')),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id),
  UNIQUE (organization_id, machine_code)
);

-- 22. Maintenance Records
CREATE TABLE public.maintenance_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  machinery_id uuid NOT NULL REFERENCES public.machinery(id) ON DELETE CASCADE,
  maintenance_date date NOT NULL DEFAULT CURRENT_DATE,
  maintenance_type text NOT NULL CHECK (maintenance_type IN ('preventive', 'breakdown', 'inspection', 'overhaul')),
  description text NOT NULL,
  spare_parts_used text,
  repair_cost numeric(12,2) NOT NULL DEFAULT 0,
  downtime_hours numeric(8,2) NOT NULL DEFAULT 0,
  technician text,
  next_due_date date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id)
);

-- 23. Production Batches
CREATE TABLE public.production_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  batch_no text NOT NULL,
  production_date date NOT NULL DEFAULT CURRENT_DATE,
  paddy_variety text NOT NULL,
  machine_id uuid REFERENCES public.machinery(id),
  machine_line text NOT NULL,
  operator_name text NOT NULL,
  start_time timestamptz,
  end_time timestamptz,
  total_input_qtl numeric(14,3) NOT NULL CHECK (total_input_qtl > 0),
  total_output_qtl numeric(14,3) NOT NULL DEFAULT 0,
  processing_loss_qtl numeric(14,3) NOT NULL DEFAULT 0,
  rice_recovery_pct numeric(5,2) NOT NULL DEFAULT 0,
  broken_pct numeric(5,2) NOT NULL DEFAULT 0,
  bran_pct numeric(5,2) NOT NULL DEFAULT 0,
  husk_pct numeric(5,2) NOT NULL DEFAULT 0,
  loss_pct numeric(5,2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'completed' CHECK (status IN ('in_progress', 'completed', 'cancelled')),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id),
  UNIQUE (organization_id, batch_no)
);

-- 24. Production Inputs
CREATE TABLE public.production_inputs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  production_batch_id uuid NOT NULL REFERENCES public.production_batches(id) ON DELETE CASCADE,
  inventory_batch_id uuid NOT NULL REFERENCES public.inventory_batches(id),
  product_id uuid NOT NULL REFERENCES public.products(id),
  quantity_qtl numeric(14,3) NOT NULL CHECK (quantity_qtl > 0),
  moisture_pct numeric(5,2),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 25. Production Outputs
CREATE TABLE public.production_outputs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  production_batch_id uuid NOT NULL REFERENCES public.production_batches(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id),
  warehouse_id uuid NOT NULL REFERENCES public.warehouses(id),
  inventory_batch_id uuid REFERENCES public.inventory_batches(id),
  output_type text NOT NULL CHECK (output_type IN ('raw_rice', 'boiled_rice', 'broken_rice', 'bran', 'husk', 'other')),
  quantity_qtl numeric(14,3) NOT NULL CHECK (quantity_qtl >= 0),
  bag_count int NOT NULL DEFAULT 0,
  recovery_pct numeric(5,2) NOT NULL DEFAULT 0,
  valuation_rate numeric(12,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 26. Sales & Billing
CREATE TABLE public.sales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  invoice_no text NOT NULL,
  doc_type text NOT NULL DEFAULT 'tax_invoice' CHECK (doc_type IN ('tax_invoice', 'sales_order', 'delivery_challan')),
  invoice_date date NOT NULL DEFAULT CURRENT_DATE,
  customer_id uuid NOT NULL REFERENCES public.customers(id),
  status text NOT NULL DEFAULT 'completed' CHECK (status IN ('draft', 'confirmed', 'completed', 'cancelled')),
  gst_mode text NOT NULL DEFAULT 'intra' CHECK (gst_mode IN ('intra', 'inter', 'exempt')),
  subtotal numeric(14,2) NOT NULL DEFAULT 0,
  discount_amount numeric(14,2) NOT NULL DEFAULT 0,
  cgst_amount numeric(14,2) NOT NULL DEFAULT 0,
  sgst_amount numeric(14,2) NOT NULL DEFAULT 0,
  igst_amount numeric(14,2) NOT NULL DEFAULT 0,
  transport_charges numeric(14,2) NOT NULL DEFAULT 0,
  total_amount numeric(14,2) NOT NULL DEFAULT 0,
  paid_amount numeric(14,2) NOT NULL DEFAULT 0,
  balance_amount numeric(14,2) NOT NULL DEFAULT 0,
  vehicle_no text,
  notes text,
  cancelled_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id),
  UNIQUE (organization_id, invoice_no)
);

-- 27. Sales Items
CREATE TABLE public.sales_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  sales_id uuid NOT NULL REFERENCES public.sales(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id),
  inventory_batch_id uuid REFERENCES public.inventory_batches(id),
  warehouse_id uuid REFERENCES public.warehouses(id),
  variety text,
  grade text,
  input_unit text NOT NULL DEFAULT 'quintal' CHECK (input_unit IN ('kg', 'quintal', 'ton', 'bag')),
  quantity_qtl numeric(14,3) NOT NULL CHECK (quantity_qtl > 0),
  bag_count int NOT NULL DEFAULT 0,
  rate_per_qtl numeric(12,2) NOT NULL,
  discount_amount numeric(12,2) NOT NULL DEFAULT 0,
  gst_rate numeric(5,2) NOT NULL DEFAULT 0,
  gst_amount numeric(12,2) NOT NULL DEFAULT 0,
  line_total numeric(14,2) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 28. Sales Returns & Credit Notes
CREATE TABLE public.sales_returns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  credit_note_no text NOT NULL,
  sales_id uuid NOT NULL REFERENCES public.sales(id),
  customer_id uuid NOT NULL REFERENCES public.customers(id),
  product_id uuid NOT NULL REFERENCES public.products(id),
  warehouse_id uuid NOT NULL REFERENCES public.warehouses(id),
  return_date date NOT NULL DEFAULT CURRENT_DATE,
  quantity_qtl numeric(14,3) NOT NULL CHECK (quantity_qtl > 0),
  bag_count int NOT NULL DEFAULT 0,
  subtotal numeric(14,2) NOT NULL DEFAULT 0,
  gst_amount numeric(14,2) NOT NULL DEFAULT 0,
  total_credit numeric(14,2) NOT NULL DEFAULT 0,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'approved' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id),
  UNIQUE (organization_id, credit_note_no)
);

-- 29. Supplier Purchases (Non-Paddy)
CREATE TABLE public.supplier_purchases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  po_no text NOT NULL,
  grn_no text,
  invoice_no text,
  purchase_date date NOT NULL DEFAULT CURRENT_DATE,
  supplier_id uuid NOT NULL REFERENCES public.suppliers(id),
  warehouse_id uuid REFERENCES public.warehouses(id),
  product_id uuid REFERENCES public.products(id),
  item_category text NOT NULL,
  description text NOT NULL,
  quantity numeric(14,3) NOT NULL CHECK (quantity > 0),
  unit text NOT NULL DEFAULT 'nos',
  unit_rate numeric(12,2) NOT NULL,
  gst_amount numeric(12,2) NOT NULL DEFAULT 0,
  total_amount numeric(14,2) NOT NULL,
  paid_amount numeric(14,2) NOT NULL DEFAULT 0,
  balance_amount numeric(14,2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'received' CHECK (status IN ('ordered', 'received', 'returned', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id),
  UNIQUE (organization_id, po_no)
);

-- 30. Accounts (Chart of Accounts)
CREATE TABLE public.accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  code text NOT NULL,
  name text NOT NULL,
  account_type text NOT NULL CHECK (account_type IN ('asset', 'liability', 'equity', 'income', 'expense')),
  sub_type text NOT NULL DEFAULT 'general',
  opening_balance numeric(14,2) NOT NULL DEFAULT 0,
  current_balance numeric(14,2) NOT NULL DEFAULT 0,
  is_system boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id),
  UNIQUE (organization_id, code)
);

-- 31. Expenses
CREATE TABLE public.expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  expense_no text NOT NULL,
  expense_date date NOT NULL DEFAULT CURRENT_DATE,
  category text NOT NULL,
  vendor_name text,
  description text NOT NULL,
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  payment_mode text NOT NULL DEFAULT 'cash' CHECK (payment_mode IN ('cash', 'bank', 'upi', 'cheque', 'credit')),
  account_id uuid REFERENCES public.accounts(id),
  attachment_path text,
  approval_status text NOT NULL DEFAULT 'pending' CHECK (approval_status IN ('pending', 'approved', 'rejected', 'paid')),
  approved_by uuid REFERENCES auth.users(id),
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id),
  UNIQUE (organization_id, expense_no)
);

-- 32. Journal Entries
CREATE TABLE public.journal_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  voucher_no text NOT NULL,
  entry_date date NOT NULL DEFAULT CURRENT_DATE,
  voucher_type text NOT NULL CHECK (voucher_type IN ('journal', 'payment', 'receipt', 'contra', 'procurement', 'sales', 'production', 'expense', 'reversal')),
  description text NOT NULL,
  reference_type text,
  reference_id uuid,
  total_debit numeric(14,2) NOT NULL DEFAULT 0,
  total_credit numeric(14,2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'posted' CHECK (status IN ('draft', 'posted', 'reversed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id),
  UNIQUE (organization_id, voucher_no),
  CHECK (total_debit = total_credit)
);

-- 33. Journal Entry Lines
CREATE TABLE public.journal_entry_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  journal_entry_id uuid NOT NULL REFERENCES public.journal_entries(id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES public.accounts(id),
  party_type text CHECK (party_type IN ('farmer', 'customer', 'supplier', 'employee')),
  party_id uuid,
  debit numeric(14,2) NOT NULL DEFAULT 0 CHECK (debit >= 0),
  credit numeric(14,2) NOT NULL DEFAULT 0 CHECK (credit >= 0),
  narration text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 34. Payments
CREATE TABLE public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  voucher_no text NOT NULL,
  payment_date date NOT NULL DEFAULT CURRENT_DATE,
  party_type text NOT NULL CHECK (party_type IN ('farmer', 'supplier', 'employee', 'expense')),
  party_id uuid,
  party_name text NOT NULL,
  payment_mode text NOT NULL DEFAULT 'bank' CHECK (payment_mode IN ('cash', 'bank', 'upi', 'cheque')),
  account_id uuid NOT NULL REFERENCES public.accounts(id),
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  reference_no text,
  notes text,
  journal_entry_id uuid REFERENCES public.journal_entries(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id),
  UNIQUE (organization_id, voucher_no)
);

-- 35. Receipts
CREATE TABLE public.receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  voucher_no text NOT NULL,
  receipt_date date NOT NULL DEFAULT CURRENT_DATE,
  party_type text NOT NULL DEFAULT 'customer' CHECK (party_type IN ('customer', 'other')),
  party_id uuid,
  party_name text NOT NULL,
  payment_mode text NOT NULL DEFAULT 'bank' CHECK (payment_mode IN ('cash', 'bank', 'upi', 'cheque')),
  account_id uuid NOT NULL REFERENCES public.accounts(id),
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  reference_no text,
  notes text,
  journal_entry_id uuid REFERENCES public.journal_entries(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id),
  UNIQUE (organization_id, voucher_no)
);

-- 36. Audit Logs
CREATE TABLE public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid REFERENCES auth.users(id),
  user_email text,
  action text NOT NULL,
  module text NOT NULL,
  record_id uuid,
  old_values jsonb,
  new_values jsonb,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Performance Indexes
CREATE INDEX idx_user_profiles_org ON public.user_profiles(organization_id);
CREATE INDEX idx_farmers_org_name ON public.farmers(organization_id, name);
CREATE INDEX idx_customers_org_name ON public.customers(organization_id, name);
CREATE INDEX idx_suppliers_org ON public.suppliers(organization_id);
CREATE INDEX idx_inventory_batches_org_prod ON public.inventory_batches(organization_id, product_id, warehouse_id);
CREATE INDEX idx_inventory_txns_org_date ON public.inventory_transactions(organization_id, txn_date DESC);
CREATE INDEX idx_paddy_purchases_org_date ON public.paddy_purchases(organization_id, purchase_date DESC);
CREATE INDEX idx_paddy_purchases_farmer ON public.paddy_purchases(farmer_id);
CREATE INDEX idx_weighbridge_org_status ON public.weighbridge_entries(organization_id, status);
CREATE INDEX idx_production_batches_org_date ON public.production_batches(organization_id, production_date DESC);
CREATE INDEX idx_sales_org_date ON public.sales(organization_id, invoice_date DESC);
CREATE INDEX idx_sales_customer ON public.sales(customer_id);
CREATE INDEX idx_expenses_org_date ON public.expenses(organization_id, expense_date DESC);
CREATE INDEX idx_journal_entries_org_date ON public.journal_entries(organization_id, entry_date DESC);
CREATE INDEX idx_journal_lines_entry ON public.journal_entry_lines(journal_entry_id);
CREATE INDEX idx_journal_lines_account ON public.journal_entry_lines(account_id);
CREATE INDEX idx_payments_org_date ON public.payments(organization_id, payment_date DESC);
CREATE INDEX idx_receipts_org_date ON public.receipts(organization_id, receipt_date DESC);
CREATE INDEX idx_audit_logs_org_created ON public.audit_logs(organization_id, created_at DESC);

-- Attach updated_at triggers
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'organizations','roles','user_profiles','application_settings','warehouses',
    'product_categories','products','farmers','customers','suppliers','employees',
    'employee_attendance','employee_payroll','inventory_batches','weighbridge_entries',
    'paddy_purchases','machinery','maintenance_records','production_batches','sales',
    'sales_returns','supplier_purchases','accounts','expenses','journal_entries',
    'payments','receipts'
  ]
  LOOP
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at()',
      t, t
    );
  END LOOP;
END;
$$;
