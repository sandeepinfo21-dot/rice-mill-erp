-- Migration 004: Permissions, Roles & Comprehensive Commercial Rice Mill Seed Data

-- 1. Seed Master Permissions (all modules x actions)
INSERT INTO public.permissions (module, action, description)
SELECT m.mod_name, a.act_name, m.mod_name || ':' || a.act_name
FROM (VALUES
  ('dashboard'), ('farmers'), ('procurement'), ('weighbridge'),
  ('inventory'), ('production'), ('sales'), ('byproducts'),
  ('suppliers'), ('expenses'), ('accounting'), ('employees'),
  ('machinery'), ('reports'), ('admin')
) AS m(mod_name)
CROSS JOIN (VALUES ('view'), ('create'), ('edit'), ('delete'), ('approve'), ('export')) AS a(act_name)
ON CONFLICT (module, action) DO NOTHING;

-- 2. Seed Default Organization, Roles, Role Permissions, and Sample Commercial Data
DO $$
DECLARE
  v_org_id uuid;
  r_super uuid; r_mgr uuid; r_pur uuid; r_prod uuid; r_acc uuid; r_sales uuid; r_store uuid;
  w_pad_a uuid; w_pad_b uuid; w_fg uuid; w_byp uuid;
  c_paddy uuid; c_rice uuid; c_byp uuid; c_cons uuid;
  p_pad_sona uuid; p_pad_rnr uuid; p_pad_ir64 uuid;
  p_raw_sona uuid; p_boil_rnr uuid; p_raw_ir64 uuid;
  p_broken uuid; p_bran uuid; p_husk uuid;
  f1 uuid; f2 uuid; f3 uuid; f4 uuid; f5 uuid; f6 uuid;
  cu1 uuid; cu2 uuid; cu3 uuid; cu4 uuid; cu5 uuid;
  s1 uuid; s2 uuid; s3 uuid; s4 uuid;
  e1 uuid; e2 uuid; e3 uuid; e4 uuid; e5 uuid;
  m1 uuid; m2 uuid; m3 uuid; m4 uuid;
  acc_cash uuid; acc_bank uuid; acc_ar uuid; acc_inv_pad uuid; acc_inv_fg uuid;
  acc_mach uuid; acc_fp uuid; acc_sp uuid; acc_gst uuid; acc_cap uuid;
  acc_sales uuid; acc_byp_sales uuid; acc_pad_pur uuid; acc_con_pur uuid;
  acc_sal uuid; acc_elec uuid; acc_exp uuid;
  ib_pad1 uuid; ib_pad2 uuid; ib_pad3 uuid; ib_fg1 uuid; ib_fg2 uuid; ib_brk uuid; ib_brn uuid; ib_hsk uuid;
  wb1 uuid; wb2 uuid; wb3 uuid;
  pur1 uuid; pur2 uuid; pur3 uuid; pur4 uuid;
  pb1 uuid; pb2 uuid; pb3 uuid;
  sal1 uuid; sal2 uuid; sal3 uuid; sal4 uuid;
  je_id uuid;
BEGIN
  IF EXISTS (SELECT 1 FROM public.organizations LIMIT 1) THEN
    RETURN;
  END IF;

  -- Organization
  INSERT INTO public.organizations (
    name, legal_name, gstin, pan, address, city, state, state_code, phone, email, demo_access_enabled
  ) VALUES (
    'Sri Lakshmi Agro Rice Mill',
    'Sri Lakshmi Agro Industries Pvt. Ltd.',
    '36AABCS8492K1Z5',
    'AABCS8492K',
    'Plot 42, Industrial Estate, Miryalaguda Road',
    'Miryalaguda, Nalgonda',
    'Telangana',
    '36',
    '+91 98480 55412',
    'ops@srilakshmiricemill.in',
    true
  ) RETURNING id INTO v_org_id;

  INSERT INTO public.application_settings (organization_id, demo_login_allowed)
  VALUES (v_org_id, true);

  -- 7 Standard Roles
  INSERT INTO public.roles (organization_id, slug, name, description, is_system) VALUES
    (v_org_id, 'super_admin', 'Super Admin', 'Full system access, user management, configuration, financial reports', true) RETURNING id INTO r_super;
  INSERT INTO public.roles (organization_id, slug, name, description, is_system) VALUES
    (v_org_id, 'mill_manager', 'Mill Manager', 'Procurement, production, inventory, sales, operational reports', true) RETURNING id INTO r_mgr;
  INSERT INTO public.roles (organization_id, slug, name, description, is_system) VALUES
    (v_org_id, 'purchase_operator', 'Purchase Operator', 'Farmer management, paddy purchases, weighbridge entries', true) RETURNING id INTO r_pur;
  INSERT INTO public.roles (organization_id, slug, name, description, is_system) VALUES
    (v_org_id, 'production_operator', 'Production Operator', 'Production entries, paddy consumption, production output', true) RETURNING id INTO r_prod;
  INSERT INTO public.roles (organization_id, slug, name, description, is_system) VALUES
    (v_org_id, 'accountant', 'Accountant', 'Payments, receipts, expenses, financial reports', true) RETURNING id INTO r_acc;
  INSERT INTO public.roles (organization_id, slug, name, description, is_system) VALUES
    (v_org_id, 'sales_operator', 'Sales Operator', 'Customer management, sales invoices, delivery challans', true) RETURNING id INTO r_sales;
  INSERT INTO public.roles (organization_id, slug, name, description, is_system) VALUES
    (v_org_id, 'store_manager', 'Store Manager', 'Inventory, stock movements, stock reports', true) RETURNING id INTO r_store;

  -- Assign Role Permissions
  -- Super Admin: all
  INSERT INTO public.role_permissions (role_id, permission_id)
  SELECT r_super, id FROM public.permissions;

  -- Mill Manager: all except admin delete
  INSERT INTO public.role_permissions (role_id, permission_id)
  SELECT r_mgr, id FROM public.permissions
  WHERE module IN ('dashboard','farmers','procurement','weighbridge','inventory','production','sales','byproducts','suppliers','expenses','employees','machinery','reports');

  -- Purchase Operator
  INSERT INTO public.role_permissions (role_id, permission_id)
  SELECT r_pur, id FROM public.permissions
  WHERE (module IN ('dashboard') AND action = 'view')
     OR (module IN ('farmers','procurement','weighbridge') AND action IN ('view','create','edit','export'));

  -- Production Operator
  INSERT INTO public.role_permissions (role_id, permission_id)
  SELECT r_prod, id FROM public.permissions
  WHERE (module IN ('dashboard','inventory','machinery') AND action = 'view')
     OR (module IN ('production','byproducts') AND action IN ('view','create','edit','export'));

  -- Accountant
  INSERT INTO public.role_permissions (role_id, permission_id)
  SELECT r_acc, id FROM public.permissions
  WHERE (module IN ('dashboard','farmers','sales','procurement','suppliers','employees') AND action IN ('view','export'))
     OR (module IN ('accounting','expenses','reports') AND action IN ('view','create','edit','approve','export'));

  -- Sales Operator
  INSERT INTO public.role_permissions (role_id, permission_id)
  SELECT r_sales, id FROM public.permissions
  WHERE (module IN ('dashboard','inventory','byproducts') AND action = 'view')
     OR (module IN ('sales') AND action IN ('view','create','edit','export'));

  -- Store Manager
  INSERT INTO public.role_permissions (role_id, permission_id)
  SELECT r_store, id FROM public.permissions
  WHERE (module IN ('dashboard') AND action = 'view')
     OR (module IN ('inventory','byproducts','reports') AND action IN ('view','create','edit','export'));

  -- Warehouses
  INSERT INTO public.warehouses (organization_id, code, name, warehouse_type, location, capacity_qtl) VALUES
    (v_org_id, 'GDN-A', 'Paddy Godown A (North)', 'paddy', 'North Yard', 15000) RETURNING id INTO w_pad_a;
  INSERT INTO public.warehouses (organization_id, code, name, warehouse_type, location, capacity_qtl) VALUES
    (v_org_id, 'GDN-B', 'Paddy Godown B (South)', 'paddy', 'South Yard', 12000) RETURNING id INTO w_pad_b;
  INSERT INTO public.warehouses (organization_id, code, name, warehouse_type, location, capacity_qtl) VALUES
    (v_org_id, 'FG-1', 'Finished Rice Warehouse', 'finished_goods', 'Main Mill Block', 10000) RETURNING id INTO w_fg;
  INSERT INTO public.warehouses (organization_id, code, name, warehouse_type, location, capacity_qtl) VALUES
    (v_org_id, 'BYP-1', 'Byproduct & Husk Shed', 'byproduct', 'East Yard', 8000) RETURNING id INTO w_byp;

  -- Product Categories
  INSERT INTO public.product_categories (organization_id, code, name, kind) VALUES
    (v_org_id, 'PADDY', 'Raw Paddy', 'paddy') RETURNING id INTO c_paddy;
  INSERT INTO public.product_categories (organization_id, code, name, kind) VALUES
    (v_org_id, 'RICE', 'Finished Rice', 'finished_rice') RETURNING id INTO c_rice;
  INSERT INTO public.product_categories (organization_id, code, name, kind) VALUES
    (v_org_id, 'BYPROD', 'Milling Byproducts', 'byproduct') RETURNING id INTO c_byp;
  INSERT INTO public.product_categories (organization_id, code, name, kind) VALUES
    (v_org_id, 'CONSUM', 'Mill Consumables', 'consumable') RETURNING id INTO c_cons;

  -- Products
  INSERT INTO public.products (organization_id, category_id, sku, name, variety, grade, packaging_type, bag_size_kg, base_unit, hsn_code, gst_rate, default_rate, expected_recovery_pct, low_stock_threshold_qtl) VALUES
    (v_org_id, c_paddy, 'PAD-SONA', 'Sona Masoori Paddy (BPT-5204)', 'Sona Masoori', 'FAQ', 'Loose', 75, 'quintal', '100610', 0, 2380, 65, 200) RETURNING id INTO p_pad_sona;
  INSERT INTO public.products (organization_id, category_id, sku, name, variety, grade, packaging_type, bag_size_kg, base_unit, hsn_code, gst_rate, default_rate, expected_recovery_pct, low_stock_threshold_qtl) VALUES
    (v_org_id, c_paddy, 'PAD-RNR', 'Telangana Sona Paddy (RNR-15048)', 'RNR-15048', 'Grade-A', 'Loose', 75, 'quintal', '100610', 0, 2450, 66, 200) RETURNING id INTO p_pad_rnr;
  INSERT INTO public.products (organization_id, category_id, sku, name, variety, grade, packaging_type, bag_size_kg, base_unit, hsn_code, gst_rate, default_rate, expected_recovery_pct, low_stock_threshold_qtl) VALUES
    (v_org_id, c_paddy, 'PAD-IR64', 'IR-64 Paddy', 'IR-64', 'Grade-A', 'Loose', 75, 'quintal', '100610', 0, 2220, 64, 150) RETURNING id INTO p_pad_ir64;

  INSERT INTO public.products (organization_id, category_id, sku, name, variety, grade, packaging_type, bag_size_kg, base_unit, hsn_code, gst_rate, default_rate, expected_recovery_pct, low_stock_threshold_qtl) VALUES
    (v_org_id, c_rice, 'RICE-SONA-25', 'Sona Masoori Raw Rice (25kg)', 'Sona Masoori', 'Sortex Premium', 'PP Bag', 25, 'quintal', '100630', 5, 5200, 65, 100) RETURNING id INTO p_raw_sona;
  INSERT INTO public.products (organization_id, category_id, sku, name, variety, grade, packaging_type, bag_size_kg, base_unit, hsn_code, gst_rate, default_rate, expected_recovery_pct, low_stock_threshold_qtl) VALUES
    (v_org_id, c_rice, 'RICE-RNR-25', 'RNR Steam Boiled Rice (25kg)', 'RNR-15048', 'Silky Sortex', 'BOPP Bag', 25, 'quintal', '100630', 5, 5450, 66, 80) RETURNING id INTO p_boil_rnr;
  INSERT INTO public.products (organization_id, category_id, sku, name, variety, grade, packaging_type, bag_size_kg, base_unit, hsn_code, gst_rate, default_rate, expected_recovery_pct, low_stock_threshold_qtl) VALUES
    (v_org_id, c_rice, 'RICE-IR64-50', 'IR-64 Parboiled Rice (50kg)', 'IR-64', 'Standard', 'Gunny Bag', 50, 'quintal', '100630', 0, 4100, 64, 100) RETURNING id INTO p_raw_ir64;

  INSERT INTO public.products (organization_id, category_id, sku, name, variety, grade, packaging_type, bag_size_kg, base_unit, hsn_code, gst_rate, default_rate, expected_recovery_pct, low_stock_threshold_qtl) VALUES
    (v_org_id, c_byp, 'BYP-BRK', 'Broken Rice (Nukku)', 'Mixed', 'Grade-1', 'PP Bag', 50, 'quintal', '100640', 0, 2650, 8, 40) RETURNING id INTO p_broken;
  INSERT INTO public.products (organization_id, category_id, sku, name, variety, grade, packaging_type, bag_size_kg, base_unit, hsn_code, gst_rate, default_rate, expected_recovery_pct, low_stock_threshold_qtl) VALUES
    (v_org_id, c_byp, 'BYP-BRN', 'Rice Bran (Thavudu)', 'Mixed', 'Oil Grade', 'Gunny Bag', 50, 'quintal', '230220', 0, 2400, 5, 30) RETURNING id INTO p_bran;
  INSERT INTO public.products (organization_id, category_id, sku, name, variety, grade, packaging_type, bag_size_kg, base_unit, hsn_code, gst_rate, default_rate, expected_recovery_pct, low_stock_threshold_qtl) VALUES
    (v_org_id, c_byp, 'BYP-HSK', 'Paddy Husk (Umuka)', 'Mixed', 'Boiler Fuel', 'Bulk', 100, 'quintal', '121300', 5, 580, 20, 50) RETURNING id INTO p_husk;

  INSERT INTO public.products (organization_id, category_id, sku, name, variety, grade, packaging_type, bag_size_kg, base_unit, hsn_code, gst_rate, default_rate, expected_recovery_pct, low_stock_threshold_qtl) VALUES
    (v_org_id, c_cons, 'CON-BAG25', '25kg Printed BOPP Rice Bag', 'Packing', 'Standard', 'Bundle', 25, 'bag', '392329', 18, 16, 0, 50);

  -- Chart of Accounts
  INSERT INTO public.accounts (organization_id, code, name, account_type, sub_type, opening_balance, current_balance, is_system) VALUES
    (v_org_id, '1010', 'Cash in Hand', 'asset', 'cash', 350000, 624500, true) RETURNING id INTO acc_cash;
  INSERT INTO public.accounts (organization_id, code, name, account_type, sub_type, opening_balance, current_balance, is_system) VALUES
    (v_org_id, '1020', 'SBI Current Account', 'asset', 'bank', 2850000, 3425000, true) RETURNING id INTO acc_bank;
  INSERT INTO public.accounts (organization_id, code, name, account_type, sub_type, opening_balance, current_balance, is_system) VALUES
    (v_org_id, '1100', 'Customer Receivable', 'asset', 'receivable', 0, 485000, true) RETURNING id INTO acc_ar;
  INSERT INTO public.accounts (organization_id, code, name, account_type, sub_type, opening_balance, current_balance, is_system) VALUES
    (v_org_id, '1200', 'Raw Paddy Inventory', 'asset', 'inventory', 1200000, 1840000, true) RETURNING id INTO acc_inv_pad;
  INSERT INTO public.accounts (organization_id, code, name, account_type, sub_type, opening_balance, current_balance, is_system) VALUES
    (v_org_id, '1210', 'Finished Rice & Byproducts', 'asset', 'inventory', 950000, 1685000, true) RETURNING id INTO acc_inv_fg;
  INSERT INTO public.accounts (organization_id, code, name, account_type, sub_type, opening_balance, current_balance, is_system) VALUES
    (v_org_id, '1500', 'Plant & Mill Machinery', 'asset', 'fixed_asset', 8500000, 8500000, true) RETURNING id INTO acc_mach;
  INSERT INTO public.accounts (organization_id, code, name, account_type, sub_type, opening_balance, current_balance, is_system) VALUES
    (v_org_id, '2010', 'Farmer Payable', 'liability', 'payable', 0, 392400, true) RETURNING id INTO acc_fp;
  INSERT INTO public.accounts (organization_id, code, name, account_type, sub_type, opening_balance, current_balance, is_system) VALUES
    (v_org_id, '2020', 'Supplier Payable', 'liability', 'payable', 0, 118500, true) RETURNING id INTO acc_sp;
  INSERT INTO public.accounts (organization_id, code, name, account_type, sub_type, opening_balance, current_balance, is_system) VALUES
    (v_org_id, '2050', 'GST Output Payable', 'liability', 'tax', 0, 112400, true) RETURNING id INTO acc_gst;
  INSERT INTO public.accounts (organization_id, code, name, account_type, sub_type, opening_balance, current_balance, is_system) VALUES
    (v_org_id, '3010', 'Promoter Capital & Reserves', 'equity', 'capital', 13850000, 13850000, true) RETURNING id INTO acc_cap;
  INSERT INTO public.accounts (organization_id, code, name, account_type, sub_type, opening_balance, current_balance, is_system) VALUES
    (v_org_id, '4010', 'Rice Sales Revenue', 'income', 'sales', 0, 4285000, true) RETURNING id INTO acc_sales;
  INSERT INTO public.accounts (organization_id, code, name, account_type, sub_type, opening_balance, current_balance, is_system) VALUES
    (v_org_id, '4020', 'Byproduct Sales Revenue', 'income', 'sales', 0, 485000, true) RETURNING id INTO acc_byp_sales;
  INSERT INTO public.accounts (organization_id, code, name, account_type, sub_type, opening_balance, current_balance, is_system) VALUES
    (v_org_id, '5010', 'Paddy Purchases', 'expense', 'cogs', 0, 2945000, true) RETURNING id INTO acc_pad_pur;
  INSERT INTO public.accounts (organization_id, code, name, account_type, sub_type, opening_balance, current_balance, is_system) VALUES
    (v_org_id, '5020', 'Packing & Consumables', 'expense', 'cogs', 0, 185000, true) RETURNING id INTO acc_con_pur;
  INSERT INTO public.accounts (organization_id, code, name, account_type, sub_type, opening_balance, current_balance, is_system) VALUES
    (v_org_id, '5210', 'Salaries & Hamali Wages', 'expense', 'operating', 0, 248000, true) RETURNING id INTO acc_sal;
  INSERT INTO public.accounts (organization_id, code, name, account_type, sub_type, opening_balance, current_balance, is_system) VALUES
    (v_org_id, '5220', 'Electricity & Power', 'expense', 'operating', 0, 165000, true) RETURNING id INTO acc_elec;
  INSERT INTO public.accounts (organization_id, code, name, account_type, sub_type, opening_balance, current_balance, is_system) VALUES
    (v_org_id, '5290', 'General Operating Expenses', 'expense', 'operating', 0, 142000, true) RETURNING id INTO acc_exp;

  -- Farmers
  INSERT INTO public.farmers (organization_id, farmer_code, name, mobile, address, village, mandal, district, bank_name, bank_account_no, ifsc_code, aadhaar_ref, farmer_type, registration_date, total_purchased_qtl, total_payable, total_paid, outstanding_balance) VALUES
    (v_org_id, 'FRM-001', 'Ramaiah Venkat Reddy', '9848123451', 'H.No 4-12, Main Road', 'Vemulapally', 'Vemulapally', 'Nalgonda', 'SBI', '30918472610', 'SBIN0004812', '4812-9023-4411', 'large', CURRENT_DATE - 180, 420.50, 1002790, 880000, 122790) RETURNING id INTO f1;
  INSERT INTO public.farmers (organization_id, farmer_code, name, mobile, address, village, mandal, district, bank_name, bank_account_no, ifsc_code, aadhaar_ref, farmer_type, registration_date, total_purchased_qtl, total_payable, total_paid, outstanding_balance) VALUES
    (v_org_id, 'FRM-002', 'Srinivas Rao Kothapalli', '9849223344', 'Near Rythu Vedika', 'Thripuraram', 'Thripuraram', 'Nalgonda', 'Andhra Bank', '11829304811', 'UBIN0811234', '7319-2201-8842', 'medium', CURRENT_DATE - 150, 310.00, 759500, 650000, 109500) RETURNING id INTO f2;
  INSERT INTO public.farmers (organization_id, farmer_code, name, mobile, address, village, mandal, district, bank_name, bank_account_no, ifsc_code, aadhaar_ref, farmer_type, registration_date, total_purchased_qtl, total_payable, total_paid, outstanding_balance) VALUES
    (v_org_id, 'FRM-003', 'Narasimha Chary M', '9989112233', 'Ward 6, Canal Colony', 'Huzurnagar', 'Huzurnagar', 'Suryapet', 'HDFC Bank', '50100293847', 'HDFC0001822', '5521-9810-3321', 'medium', CURRENT_DATE - 120, 265.00, 630700, 540000, 90700) RETURNING id INTO f3;
  INSERT INTO public.farmers (organization_id, farmer_code, name, mobile, address, village, mandal, district, bank_name, bank_account_no, ifsc_code, aadhaar_ref, farmer_type, registration_date, total_purchased_qtl, total_payable, total_paid, outstanding_balance) VALUES
    (v_org_id, 'FRM-004', 'Lakshmi Narayana P', '9701445566', 'Dameracherla Rd', 'Dameracherla', 'Dameracherla', 'Nalgonda', 'SBI', '31829401223', 'SBIN0007211', '6190-3312-9081', 'small', CURRENT_DATE - 95, 180.00, 399600, 330190, 69410) RETURNING id INTO f4;
  INSERT INTO public.farmers (organization_id, farmer_code, name, mobile, address, village, mandal, district, bank_name, bank_account_no, ifsc_code, aadhaar_ref, farmer_type, registration_date, total_purchased_qtl, total_payable, total_paid, outstanding_balance) VALUES
    (v_org_id, 'FRM-005', 'Miryalaguda Rythu FPO', '9440887766', 'Agri Market Yard', 'Miryalaguda', 'Miryalaguda', 'Nalgonda', 'ICICI Bank', '098105002311', 'ICIC0000981', '9912-4410-1120', 'fpo', CURRENT_DATE - 200, 540.00, 1285200, 1285200, 0) RETURNING id INTO f5;
  INSERT INTO public.farmers (organization_id, farmer_code, name, mobile, address, village, mandal, district, bank_name, bank_account_no, ifsc_code, aadhaar_ref, farmer_type, registration_date, total_purchased_qtl, total_payable, total_paid, outstanding_balance) VALUES
    (v_org_id, 'FRM-006', 'Venkateswara Rao G', '9866334455', 'Nidamanoor X Road', 'Nidamanoor', 'Nidamanoor', 'Nalgonda', 'Telangana Grameena', '72109384711', 'SBIN0RRBTGB', '3341-7789-2104', 'marginal', CURRENT_DATE - 60, 125.00, 297500, 297500, 0) RETURNING id INTO f6;

  -- Customers
  INSERT INTO public.customers (organization_id, customer_code, name, mobile, address, city, state, gstin, customer_type, credit_limit, payment_terms_days, total_sales, total_received, outstanding_balance) VALUES
    (v_org_id, 'CUS-001', 'Sri Sai Wholesale Grain Mart', '9848011223', 'Osmangunj Grain Market', 'Hyderabad', 'Telangana', '36AAHCS9123K1Z2', 'wholesaler', 1500000, 15, 1850000, 1620000, 230000) RETURNING id INTO cu1;
  INSERT INTO public.customers (organization_id, customer_code, name, mobile, address, city, state, gstin, customer_type, credit_limit, payment_terms_days, total_sales, total_received, outstanding_balance) VALUES
    (v_org_id, 'CUS-002', 'Deccan Super Foods Pvt Ltd', '9849044556', 'Balanagar Industrial Park', 'Hyderabad', 'Telangana', '36AABCD4410M1Z9', 'distributor', 2500000, 30, 1420000, 1265000, 155000) RETURNING id INTO cu2;
  INSERT INTO public.customers (organization_id, customer_code, name, mobile, address, city, state, gstin, customer_type, credit_limit, payment_terms_days, total_sales, total_received, outstanding_balance) VALUES
    (v_org_id, 'CUS-003', 'Vijayawada Agro Traders', '9885077889', 'Gollapudi Market Yard', 'Vijayawada', 'Andhra Pradesh', '37AAECV8821N1Z4', 'wholesaler', 1200000, 15, 680000, 580000, 100000) RETURNING id INTO cu3;
  INSERT INTO public.customers (organization_id, customer_code, name, mobile, address, city, state, gstin, customer_type, credit_limit, payment_terms_days, total_sales, total_received, outstanding_balance) VALUES
    (v_org_id, 'CUS-004', 'Guntur Solvent & Bran Oils', '9440122334', 'Autonagar Phase II', 'Guntur', 'Andhra Pradesh', '37AABCG7102P1Z1', 'distributor', 800000, 7, 485000, 485000, 0) RETURNING id INTO cu4;
  INSERT INTO public.customers (organization_id, customer_code, name, mobile, address, city, state, gstin, customer_type, credit_limit, payment_terms_days, total_sales, total_received, outstanding_balance) VALUES
    (v_org_id, 'CUS-005', 'Annapurna Retail Mart', '9912334455', 'KPHB Phase 3', 'Hyderabad', 'Telangana', NULL, 'retailer', 300000, 7, 335000, 335000, 0) RETURNING id INTO cu5;

  -- Suppliers (Non-paddy)
  INSERT INTO public.suppliers (organization_id, supplier_code, name, mobile, address, gstin, category, total_purchased, total_paid, outstanding_balance) VALUES
    (v_org_id, 'SUP-001', 'Telangana PolyPack Industries', '9848234567', 'Jeedimetla, Hyderabad', '36AAACT4123D1Z8', 'Packing Bags', 142000, 88000, 54000) RETURNING id INTO s1;
  INSERT INTO public.suppliers (organization_id, supplier_code, name, mobile, address, gstin, category, total_purchased, total_paid, outstanding_balance) VALUES
    (v_org_id, 'SUP-002', 'Nalgonda Fuels & Lubricants', '9849876543', 'NH-65 Bypass, Nalgonda', '36AAHFN2211C1Z3', 'Diesel & Fuel', 195000, 160000, 35000) RETURNING id INTO s2;
  INSERT INTO public.suppliers (organization_id, supplier_code, name, mobile, address, gstin, category, total_purchased, total_paid, outstanding_balance) VALUES
    (v_org_id, 'SUP-003', 'Buhler Mill Spares & Rolls', '9908112244', 'Nacharam Industrial Area', '36AABCB9081R1Z1', 'Machinery Spares', 124500, 95000, 29500) RETURNING id INTO s3;
  INSERT INTO public.suppliers (organization_id, supplier_code, name, mobile, address, gstin, category, total_purchased, total_paid, outstanding_balance) VALUES
    (v_org_id, 'SUP-004', 'Guntur Gunny & Jute Depot', '9441556677', 'Lalapet, Guntur', '37AAACG6677M1Z6', 'Gunny Bags', 78000, 78000, 0) RETURNING id INTO s4;

  -- Employees & Labour
  INSERT INTO public.employees (organization_id, employee_code, name, mobile, role_title, department, salary_type, base_rate, joining_date, advance_balance, total_paid) VALUES
    (v_org_id, 'EMP-001', 'Koteswara Rao V', '9848551100', 'Head Mill Operator', 'milling', 'monthly', 28000, CURRENT_DATE - 500, 5000, 280000) RETURNING id INTO e1;
  INSERT INTO public.employees (organization_id, employee_code, name, mobile, role_title, department, salary_type, base_rate, joining_date, advance_balance, total_paid) VALUES
    (v_org_id, 'EMP-002', 'Mallesh Yadav', '9949332211', 'Sortex & Boiler Tech', 'milling', 'monthly', 22000, CURRENT_DATE - 400, 2000, 210000) RETURNING id INTO e2;
  INSERT INTO public.employees (organization_id, employee_code, name, mobile, role_title, department, salary_type, base_rate, joining_date, advance_balance, total_paid) VALUES
    (v_org_id, 'EMP-003', 'Anjaneyulu G', '9704112299', 'Weighbridge & Store Clerk', 'store', 'monthly', 18000, CURRENT_DATE - 320, 0, 162000) RETURNING id INTO e3;
  INSERT INTO public.employees (organization_id, employee_code, name, mobile, role_title, department, salary_type, base_rate, joining_date, advance_balance, total_paid) VALUES
    (v_org_id, 'EMP-004', 'Satyam Hamali Gang (Lead)', '9666223344', 'Loading & Stacking Labour', 'labour', 'daily_wage', 750, CURRENT_DATE - 250, 3500, 145000) RETURNING id INTO e4;
  INSERT INTO public.employees (organization_id, employee_code, name, mobile, role_title, department, salary_type, base_rate, joining_date, advance_balance, total_paid) VALUES
    (v_org_id, 'EMP-005', 'Padma Priya R', '9848990011', 'Accounts Executive', 'accounts', 'monthly', 26000, CURRENT_DATE - 380, 0, 260000) RETURNING id INTO e5;

  INSERT INTO public.employee_attendance (organization_id, employee_id, attendance_date, status, hours_worked, overtime_hours) VALUES
    (v_org_id, e1, CURRENT_DATE, 'present', 8, 2),
    (v_org_id, e2, CURRENT_DATE, 'present', 8, 1.5),
    (v_org_id, e3, CURRENT_DATE, 'present', 8, 0),
    (v_org_id, e4, CURRENT_DATE, 'present', 9, 1),
    (v_org_id, e5, CURRENT_DATE, 'present', 8, 0);

  INSERT INTO public.employee_payroll (organization_id, employee_id, period_month, days_worked, base_pay, overtime_pay, advance_deducted, net_paid, payment_date, status) VALUES
    (v_org_id, e1, to_char(CURRENT_DATE - interval '1 month', 'YYYY-MM'), 26, 28000, 2400, 2000, 28400, CURRENT_DATE - 12, 'paid'),
    (v_org_id, e2, to_char(CURRENT_DATE - interval '1 month', 'YYYY-MM'), 26, 22000, 1500, 1000, 22500, CURRENT_DATE - 12, 'paid'),
    (v_org_id, e3, to_char(CURRENT_DATE - interval '1 month', 'YYYY-MM'), 25, 18000, 0, 0, 18000, CURRENT_DATE - 12, 'paid'),
    (v_org_id, e5, to_char(CURRENT_DATE - interval '1 month', 'YYYY-MM'), 26, 26000, 0, 0, 26000, CURRENT_DATE - 12, 'paid');

  -- Machinery & Maintenance
  INSERT INTO public.machinery (organization_id, machine_code, name, machine_type, manufacturer, serial_no, purchase_date, purchase_cost, capacity_tph, service_interval_days, last_service_date, next_service_date, status) VALUES
    (v_org_id, 'MCH-01', 'Buhler Paddy Cleaner & Destoner', 'Cleaning & Destoning', 'Buhler India', 'BH-CL-8821', '2023-03-15', 1450000, 6.0, 90, CURRENT_DATE - 75, CURRENT_DATE + 15, 'operational') RETURNING id INTO m1;
  INSERT INTO public.machinery (organization_id, machine_code, name, machine_type, manufacturer, serial_no, purchase_date, purchase_cost, capacity_tph, service_interval_days, last_service_date, next_service_date, status) VALUES
    (v_org_id, 'MCH-02', 'Satake Rubber Roll Sheller & Whitener Line A', 'Husking & Whitening', 'Satake Corp', 'ST-WH-4490', '2023-05-20', 3200000, 5.0, 60, CURRENT_DATE - 62, CURRENT_DATE - 2, 'operational') RETURNING id INTO m2;
  INSERT INTO public.machinery (organization_id, machine_code, name, machine_type, manufacturer, serial_no, purchase_date, purchase_cost, capacity_tph, service_interval_days, last_service_date, next_service_date, status) VALUES
    (v_org_id, 'MCH-03', 'Steam Parboiling & Dryer Unit', 'Parboiling & Drying', 'Thermax MillTech', 'TM-PB-1120', '2022-11-10', 2400000, 8.0, 90, CURRENT_DATE - 30, CURRENT_DATE + 60, 'operational') RETURNING id INTO m3;
  INSERT INTO public.machinery (organization_id, machine_code, name, machine_type, manufacturer, serial_no, purchase_date, purchase_cost, capacity_tph, service_interval_days, last_service_date, next_service_date, status) VALUES
    (v_org_id, 'MCH-04', 'Sortex 6-Chute Optical Color Sorter', 'Color Sorting', 'Buhler Sortex', 'SX-6C-9014', '2024-01-12', 1450000, 4.5, 45, CURRENT_DATE - 20, CURRENT_DATE + 25, 'operational') RETURNING id INTO m4;

  INSERT INTO public.maintenance_records (organization_id, machinery_id, maintenance_date, maintenance_type, description, spare_parts_used, repair_cost, downtime_hours, technician, next_due_date) VALUES
    (v_org_id, m2, CURRENT_DATE - 62, 'preventive', 'Replaced rubber husker rolls and checked V-belt tension', '2x Satake 10-inch Rubber Rolls', 18500, 3.5, 'Ramesh Engineer', CURRENT_DATE - 2),
    (v_org_id, m3, CURRENT_DATE - 30, 'inspection', 'Boiler pressure valve calibration & steam trap cleaning', 'Pressure Gasket Kit', 9200, 2.0, 'Thermax Service Team', CURRENT_DATE + 60);

  -- Weighbridge Entries
  INSERT INTO public.weighbridge_entries (organization_id, slip_no, vehicle_no, party_type, farmer_id, driver_name, material_desc, first_weight_kg, first_weight_at, second_weight_kg, second_weight_at, status) VALUES
    (v_org_id, 'WB-2026-001', 'TS05UC4821', 'farmer', f1, 'Raju', 'Sona Masoori Paddy', 22800, now() - interval '5 days', 6800, now() - interval '5 days' + interval '40 minutes', 'linked') RETURNING id INTO wb1;
  INSERT INTO public.weighbridge_entries (organization_id, slip_no, vehicle_no, party_type, farmer_id, driver_name, material_desc, first_weight_kg, first_weight_at, second_weight_kg, second_weight_at, status) VALUES
    (v_org_id, 'WB-2026-002', 'TS29T1904', 'farmer', f2, 'Srinu', 'RNR-15048 Paddy', 19400, now() - interval '2 days', 6400, now() - interval '2 days' + interval '35 minutes', 'linked') RETURNING id INTO wb2;
  INSERT INTO public.weighbridge_entries (organization_id, slip_no, vehicle_no, party_type, farmer_id, driver_name, material_desc, first_weight_kg, first_weight_at, second_weight_kg, second_weight_at, status) VALUES
    (v_org_id, 'WB-2026-003', 'AP16TW7712', 'farmer', f3, 'Kiran', 'IR-64 Paddy', 18200, now() - interval '3 hours', NULL, NULL, 'first_weight') RETURNING id INTO wb3;

  -- Inventory Batches (Raw Paddy + Finished Goods + Byproducts)
  INSERT INTO public.inventory_batches (organization_id, batch_no, product_id, warehouse_id, variety, season, purchase_date, moisture_pct, opening_qty_qtl, quantity_qtl, bag_count, avg_cost_per_qtl, status) VALUES
    (v_org_id, 'PAD-2026-001', p_pad_sona, w_pad_a, 'Sona Masoori', 'Kharif', CURRENT_DATE - 15, 14.2, 450, 290, 0, 2380, 'active') RETURNING id INTO ib_pad1;
  INSERT INTO public.inventory_batches (organization_id, batch_no, product_id, warehouse_id, variety, season, purchase_date, moisture_pct, opening_qty_qtl, quantity_qtl, bag_count, avg_cost_per_qtl, status) VALUES
    (v_org_id, 'PAD-2026-002', p_pad_rnr, w_pad_a, 'RNR-15048', 'Kharif', CURRENT_DATE - 5, 13.8, 320, 220, 0, 2450, 'active') RETURNING id INTO ib_pad2;
  INSERT INTO public.inventory_batches (organization_id, batch_no, product_id, warehouse_id, variety, season, purchase_date, moisture_pct, opening_qty_qtl, quantity_qtl, bag_count, avg_cost_per_qtl, status) VALUES
    (v_org_id, 'PAD-2026-003', p_pad_ir64, w_pad_b, 'IR-64', 'Rabi', CURRENT_DATE - 2, 14.8, 280, 260, 0, 2220, 'active') RETURNING id INTO ib_pad3;

  INSERT INTO public.inventory_batches (organization_id, batch_no, product_id, warehouse_id, variety, season, purchase_date, opening_qty_qtl, quantity_qtl, bag_count, avg_cost_per_qtl, status) VALUES
    (v_org_id, 'FG-2026-001', p_raw_sona, w_fg, 'Sona Masoori', 'General', CURRENT_DATE - 3, 210, 165, 660, 4400, 'active') RETURNING id INTO ib_fg1;
  INSERT INTO public.inventory_batches (organization_id, batch_no, product_id, warehouse_id, variety, season, purchase_date, opening_qty_qtl, quantity_qtl, bag_count, avg_cost_per_qtl, status) VALUES
    (v_org_id, 'FG-2026-002', p_boil_rnr, w_fg, 'RNR-15048', 'General', CURRENT_DATE, 132, 112, 448, 4600, 'active') RETURNING id INTO ib_fg2;
  INSERT INTO public.inventory_batches (organization_id, batch_no, product_id, warehouse_id, variety, season, purchase_date, opening_qty_qtl, quantity_qtl, bag_count, avg_cost_per_qtl, status) VALUES
    (v_org_id, 'FG-2026-003', p_broken, w_byp, 'Mixed', 'General', CURRENT_DATE, 68, 52, 104, 2400, 'active') RETURNING id INTO ib_brk;
  INSERT INTO public.inventory_batches (organization_id, batch_no, product_id, warehouse_id, variety, season, purchase_date, opening_qty_qtl, quantity_qtl, bag_count, avg_cost_per_qtl, status) VALUES
    (v_org_id, 'FG-2026-004', p_bran, w_byp, 'Mixed', 'General', CURRENT_DATE, 45, 38, 76, 2200, 'active') RETURNING id INTO ib_brn;
  INSERT INTO public.inventory_batches (organization_id, batch_no, product_id, warehouse_id, variety, season, purchase_date, opening_qty_qtl, quantity_qtl, bag_count, avg_cost_per_qtl, status) VALUES
    (v_org_id, 'FG-2026-005', p_husk, w_byp, 'Mixed', 'General', CURRENT_DATE, 180, 145, 0, 520, 'active') RETURNING id INTO ib_hsk;

  -- Paddy Purchases (spread across recent months & today for rich charts)
  INSERT INTO public.paddy_purchases (organization_id, purchase_no, purchase_date, farmer_id, warehouse_id, weighbridge_id, vehicle_no, season, status, total_gross_kg, total_tare_kg, total_net_qtl, gross_amount, deductions_amount, final_payable, advance_paid, balance_amount) VALUES
    (v_org_id, 'PUR-2026-0001', CURRENT_DATE - 45, f5, w_pad_a, NULL, 'TS05AB1122', 'Kharif', 'completed', 35000, 9000, 260, 618800, 4800, 614000, 614000, 0) RETURNING id INTO pur1;
  INSERT INTO public.paddy_purchases (organization_id, purchase_no, purchase_date, farmer_id, warehouse_id, weighbridge_id, vehicle_no, season, status, total_gross_kg, total_tare_kg, total_net_qtl, gross_amount, deductions_amount, final_payable, advance_paid, balance_amount) VALUES
    (v_org_id, 'PUR-2026-0002', CURRENT_DATE - 15, f1, w_pad_a, wb1, 'TS05UC4821', 'Kharif', 'completed', 22800, 6800, 160, 380800, 2800, 378000, 255210, 122790) RETURNING id INTO pur2;
  INSERT INTO public.paddy_purchases (organization_id, purchase_no, purchase_date, farmer_id, warehouse_id, weighbridge_id, vehicle_no, season, status, total_gross_kg, total_tare_kg, total_net_qtl, gross_amount, deductions_amount, final_payable, advance_paid, balance_amount) VALUES
    (v_org_id, 'PUR-2026-0003', CURRENT_DATE - 2, f2, w_pad_a, wb2, 'TS29T1904', 'Kharif', 'completed', 19400, 6400, 130, 318500, 1500, 317000, 207500, 109500) RETURNING id INTO pur3;
  INSERT INTO public.paddy_purchases (organization_id, purchase_no, purchase_date, farmer_id, warehouse_id, weighbridge_id, vehicle_no, season, status, total_gross_kg, total_tare_kg, total_net_qtl, gross_amount, deductions_amount, final_payable, advance_paid, balance_amount) VALUES
    (v_org_id, 'PUR-2026-0004', CURRENT_DATE, f3, w_pad_b, NULL, 'TS05KL9088', 'Rabi', 'completed', 18200, 6200, 120, 266400, 1200, 265200, 174500, 90700) RETURNING id INTO pur4;

  INSERT INTO public.purchase_items (organization_id, purchase_id, product_id, batch_id, variety, input_unit, gross_weight_kg, tare_weight_kg, net_weight_qtl, moisture_pct, quality_grade, rate_per_qtl, deduction_amount, line_amount) VALUES
    (v_org_id, pur1, p_pad_sona, ib_pad1, 'Sona Masoori', 'quintal', 35000, 9000, 260, 14.0, 'Grade-A', 2380, 4800, 614000),
    (v_org_id, pur2, p_pad_sona, ib_pad1, 'Sona Masoori', 'quintal', 22800, 6800, 160, 14.2, 'Grade-A', 2380, 2800, 378000),
    (v_org_id, pur3, p_pad_rnr, ib_pad2, 'RNR-15048', 'quintal', 19400, 6400, 130, 13.8, 'Sortex Grade', 2450, 1500, 317000),
    (v_org_id, pur4, p_pad_ir64, ib_pad3, 'IR-64', 'quintal', 18200, 6200, 120, 14.8, 'FAQ', 2220, 1200, 265200);

  -- Production Batches (including today's batch so Daily Production KPI is populated)
  INSERT INTO public.production_batches (organization_id, batch_no, production_date, paddy_variety, machine_id, machine_line, operator_name, start_time, end_time, total_input_qtl, total_output_qtl, processing_loss_qtl, rice_recovery_pct, broken_pct, bran_pct, husk_pct, loss_pct, status) VALUES
    (v_org_id, 'MIL-2026-0001', CURRENT_DATE - 35, 'Sona Masoori', m2, 'Line A - Raw Milling', 'Koteswara Rao V', now() - interval '35 days', now() - interval '35 days' + interval '7 hours', 160, 156.8, 3.2, 65.00, 8.00, 5.00, 20.00, 2.00, 'completed') RETURNING id INTO pb1;
  INSERT INTO public.production_batches (organization_id, batch_no, production_date, paddy_variety, machine_id, machine_line, operator_name, start_time, end_time, total_input_qtl, total_output_qtl, processing_loss_qtl, rice_recovery_pct, broken_pct, bran_pct, husk_pct, loss_pct, status) VALUES
    (v_org_id, 'MIL-2026-0002', CURRENT_DATE - 3, 'Sona Masoori', m4, 'Line A + Sortex', 'Koteswara Rao V', now() - interval '3 days', now() - interval '3 days' + interval '6 hours', 100, 98.0, 2.0, 65.50, 7.50, 5.00, 20.00, 2.00, 'completed') RETURNING id INTO pb2;
  INSERT INTO public.production_batches (organization_id, batch_no, production_date, paddy_variety, machine_id, machine_line, operator_name, start_time, end_time, total_input_qtl, total_output_qtl, processing_loss_qtl, rice_recovery_pct, broken_pct, bran_pct, husk_pct, loss_pct, status) VALUES
    (v_org_id, 'MIL-2026-0003', CURRENT_DATE, 'RNR-15048', m3, 'Line B - Steam Boiled', 'Mallesh Yadav', now() - interval '6 hours', now() - interval '1 hour', 100, 98.2, 1.8, 66.00, 7.20, 5.00, 20.00, 1.80, 'completed') RETURNING id INTO pb3;

  INSERT INTO public.production_inputs (organization_id, production_batch_id, inventory_batch_id, product_id, quantity_qtl, moisture_pct) VALUES
    (v_org_id, pb1, ib_pad1, p_pad_sona, 160, 14.2),
    (v_org_id, pb2, ib_pad1, p_pad_sona, 100, 14.0),
    (v_org_id, pb3, ib_pad2, p_pad_rnr, 100, 13.8);

  INSERT INTO public.production_outputs (organization_id, production_batch_id, product_id, warehouse_id, inventory_batch_id, output_type, quantity_qtl, bag_count, recovery_pct, valuation_rate) VALUES
    (v_org_id, pb2, p_raw_sona, w_fg, ib_fg1, 'raw_rice', 65.5, 262, 65.50, 4400),
    (v_org_id, pb2, p_broken, w_byp, ib_brk, 'broken_rice', 7.5, 15, 7.50, 2400),
    (v_org_id, pb2, p_bran, w_byp, ib_brn, 'bran', 5.0, 10, 5.00, 2200),
    (v_org_id, pb2, p_husk, w_byp, ib_hsk, 'husk', 20.0, 0, 20.00, 520),
    (v_org_id, pb3, p_boil_rnr, w_fg, ib_fg2, 'boiled_rice', 66.0, 264, 66.00, 4600),
    (v_org_id, pb3, p_broken, w_byp, ib_brk, 'broken_rice', 7.2, 14, 7.20, 2400),
    (v_org_id, pb3, p_bran, w_byp, ib_brn, 'bran', 5.0, 10, 5.00, 2200),
    (v_org_id, pb3, p_husk, w_byp, ib_hsk, 'husk', 20.0, 0, 20.00, 520);

  -- Sales Invoices (spanning recent months & today)
  INSERT INTO public.sales (organization_id, invoice_no, doc_type, invoice_date, customer_id, status, gst_mode, subtotal, discount_amount, cgst_amount, sgst_amount, igst_amount, transport_charges, total_amount, paid_amount, balance_amount, vehicle_no) VALUES
    (v_org_id, 'INV-2026-0001', 'tax_invoice', CURRENT_DATE - 38, cu1, 'completed', 'intra', 1040000, 0, 26000, 26000, 0, 8000, 1100000, 1100000, 0, 'TS09UA4410') RETURNING id INTO sal1;
  INSERT INTO public.sales (organization_id, invoice_no, doc_type, invoice_date, customer_id, status, gst_mode, subtotal, discount_amount, cgst_amount, sgst_amount, igst_amount, transport_charges, total_amount, paid_amount, balance_amount, vehicle_no) VALUES
    (v_org_id, 'INV-2026-0002', 'tax_invoice', CURRENT_DATE - 12, cu2, 'completed', 'intra', 817500, 5000, 20312.50, 20312.50, 0, 6875, 860000, 705000, 155000, 'TS07EG1922') RETURNING id INTO sal2;
  INSERT INTO public.sales (organization_id, invoice_no, doc_type, invoice_date, customer_id, status, gst_mode, subtotal, discount_amount, cgst_amount, sgst_amount, igst_amount, transport_charges, total_amount, paid_amount, balance_amount, vehicle_no) VALUES
    (v_org_id, 'INV-2026-0003', 'tax_invoice', CURRENT_DATE - 2, cu3, 'completed', 'inter', 416000, 0, 0, 0, 20800, 4200, 441000, 341000, 100000, 'AP16Z8841') RETURNING id INTO sal3;
  INSERT INTO public.sales (organization_id, invoice_no, doc_type, invoice_date, customer_id, status, gst_mode, subtotal, discount_amount, cgst_amount, sgst_amount, igst_amount, transport_charges, total_amount, paid_amount, balance_amount, vehicle_no) VALUES
    (v_org_id, 'INV-2026-0004', 'tax_invoice', CURRENT_DATE, cu1, 'completed', 'intra', 545000, 0, 13625, 13625, 0, 2750, 575000, 345000, 230000, 'TS05BB7721') RETURNING id INTO sal4;

  INSERT INTO public.sales_items (organization_id, sales_id, product_id, inventory_batch_id, warehouse_id, variety, grade, input_unit, quantity_qtl, bag_count, rate_per_qtl, discount_amount, gst_rate, gst_amount, line_total) VALUES
    (v_org_id, sal1, p_raw_sona, ib_fg1, w_fg, 'Sona Masoori', 'Sortex Premium', 'quintal', 200, 800, 5200, 0, 5, 52000, 1092000),
    (v_org_id, sal2, p_boil_rnr, ib_fg2, w_fg, 'RNR-15048', 'Silky Sortex', 'quintal', 150, 600, 5450, 5000, 5, 40625, 853125),
    (v_org_id, sal3, p_raw_sona, ib_fg1, w_fg, 'Sona Masoori', 'Sortex Premium', 'quintal', 80, 320, 5200, 0, 5, 20800, 436800),
    (v_org_id, sal4, p_boil_rnr, ib_fg2, w_fg, 'RNR-15048', 'Silky Sortex', 'quintal', 100, 400, 5450, 0, 5, 27250, 572250);

  -- Supplier Purchases
  INSERT INTO public.supplier_purchases (organization_id, po_no, grn_no, invoice_no, purchase_date, supplier_id, item_category, description, quantity, unit, unit_rate, gst_amount, total_amount, paid_amount, balance_amount, status) VALUES
    (v_org_id, 'PO-2026-0001', 'GRN-2026-0001', 'TP/442', CURRENT_DATE - 18, s1, 'Packing Bags', '25kg Printed BOPP Rice Bags', 5000, 'nos', 16, 14400, 94400, 40400, 54000, 'received'),
    (v_org_id, 'PO-2026-0002', 'GRN-2026-0002', 'NF/192', CURRENT_DATE - 7, s2, 'Diesel & Fuel', 'DG Set High Speed Diesel', 1000, 'litres', 95, 0, 95000, 60000, 35000, 'received'),
    (v_org_id, 'PO-2026-0003', 'GRN-2026-0003', 'BM/884', CURRENT_DATE - 4, s3, 'Machinery Spares', 'Satake Rubber Husker Rolls & Screens', 6, 'sets', 4500, 2500, 29500, 0, 29500, 'received');

  -- Operating Expenses
  INSERT INTO public.expenses (organization_id, expense_no, expense_date, category, vendor_name, description, amount, payment_mode, account_id, approval_status) VALUES
    (v_org_id, 'EXP-2026-0001', CURRENT_DATE - 25, 'Electricity bills', 'TSSPDCL HT Industrial', 'Monthly Mill HT Power Bill', 112000, 'bank', acc_bank, 'paid'),
    (v_org_id, 'EXP-2026-0002', CURRENT_DATE - 14, 'Labour charges', 'Satyam Hamali Gang', 'Paddy Unloading & Rice Bag Stacking', 38500, 'cash', acc_cash, 'paid'),
    (v_org_id, 'EXP-2026-0003', CURRENT_DATE - 8, 'Diesel', 'Nalgonda Fuels', 'Boiler & Generator Diesel', 42000, 'bank', acc_bank, 'approved'),
    (v_org_id, 'EXP-2026-0004', CURRENT_DATE - 3, 'Machinery maintenance', 'Buhler Spares', 'Sortex Sensor Cleaning & Belts', 18500, 'upi', acc_bank, 'paid'),
    (v_org_id, 'EXP-2026-0005', CURRENT_DATE, 'Transportation', 'Sri Balaji Logistics', 'Local Mandi Paddy Cartage', 14500, 'cash', acc_cash, 'pending');

  -- Sample Balanced Journal Entries for General Ledger & Financial Statements
  INSERT INTO public.journal_entries (organization_id, voucher_no, entry_date, voucher_type, description, reference_type, reference_id, total_debit, total_credit, status)
  VALUES (v_org_id, 'JV-2026-0001', CURRENT_DATE - 45, 'journal', 'Opening Balance & Capital Introduction', 'opening', NULL, 13850000, 13850000, 'posted')
  RETURNING id INTO je_id;
  INSERT INTO public.journal_entry_lines (organization_id, journal_entry_id, account_id, debit, credit, narration) VALUES
    (v_org_id, je_id, acc_cash, 350000, 0, 'Opening Cash'),
    (v_org_id, je_id, acc_bank, 2850000, 0, 'Opening Bank'),
    (v_org_id, je_id, acc_inv_pad, 1200000, 0, 'Opening Paddy Stock'),
    (v_org_id, je_id, acc_inv_fg, 950000, 0, 'Opening Rice Stock'),
    (v_org_id, je_id, acc_mach, 8500000, 0, 'Plant & Machinery'),
    (v_org_id, je_id, acc_cap, 0, 13850000, 'Promoter Capital');

  INSERT INTO public.journal_entries (organization_id, voucher_no, entry_date, voucher_type, description, reference_type, reference_id, total_debit, total_credit, status)
  VALUES (v_org_id, 'JV-2026-0002', CURRENT_DATE - 2, 'procurement', 'Paddy Procurement PUR-2026-0003 - Srinivas Rao', 'paddy_purchase', pur3, 317000, 317000, 'posted')
  RETURNING id INTO je_id;
  INSERT INTO public.journal_entry_lines (organization_id, journal_entry_id, account_id, party_type, party_id, debit, credit, narration) VALUES
    (v_org_id, je_id, acc_pad_pur, NULL, NULL, 317000, 0, 'RNR-15048 Paddy 130 Qtl'),
    (v_org_id, je_id, acc_fp, 'farmer', f2, 0, 317000, 'Farmer Payable');

  INSERT INTO public.journal_entries (organization_id, voucher_no, entry_date, voucher_type, description, reference_type, reference_id, total_debit, total_credit, status)
  VALUES (v_org_id, 'JV-2026-0003', CURRENT_DATE, 'sales', 'Sales Invoice INV-2026-0004 - Sri Sai Wholesale', 'sales', sal4, 575000, 575000, 'posted')
  RETURNING id INTO je_id;
  INSERT INTO public.journal_entry_lines (organization_id, journal_entry_id, account_id, party_type, party_id, debit, credit, narration) VALUES
    (v_org_id, je_id, acc_ar, 'customer', cu1, 575000, 0, 'Customer Receivable INV-2026-0004'),
    (v_org_id, je_id, acc_sales, NULL, NULL, 0, 547750, 'Rice Sales Revenue'),
    (v_org_id, je_id, acc_gst, NULL, NULL, 0, 27250, 'CGST + SGST Output');

  -- Payments & Receipts
  INSERT INTO public.payments (organization_id, voucher_no, payment_date, party_type, party_id, party_name, payment_mode, account_id, amount, reference_no, notes) VALUES
    (v_org_id, 'PAY-2026-0001', CURRENT_DATE - 10, 'farmer', f1, 'Ramaiah Venkat Reddy', 'bank', acc_bank, 255210, 'UTR99281741', 'Advance for Sona Masoori lot'),
    (v_org_id, 'PAY-2026-0002', CURRENT_DATE - 2, 'farmer', f2, 'Srinivas Rao Kothapalli', 'bank', acc_bank, 207500, 'UTR99281992', 'Partial settlement PUR-2026-0003');

  INSERT INTO public.receipts (organization_id, voucher_no, receipt_date, party_type, party_id, party_name, payment_mode, account_id, amount, reference_no, notes) VALUES
    (v_org_id, 'RCT-2026-0001', CURRENT_DATE - 11, 'customer', cu2, 'Deccan Super Foods Pvt Ltd', 'bank', acc_bank, 705000, 'NEFT4482190', 'Against INV-2026-0002'),
    (v_org_id, 'RCT-2026-0002', CURRENT_DATE, 'customer', cu1, 'Sri Sai Wholesale Grain Mart', 'upi', acc_bank, 345000, 'UPI6620194', 'Part payment INV-2026-0004');

  -- Inventory Transactions Log
  INSERT INTO public.inventory_transactions (organization_id, batch_id, product_id, warehouse_id, txn_type, direction, quantity_qtl, bag_count, unit_cost, reference_type, reference_id, notes, txn_date) VALUES
    (v_org_id, ib_pad1, p_pad_sona, w_pad_a, 'purchase', 'IN', 450, 0, 2380, 'paddy_purchase', pur2, 'Opening + PUR-0001/0002', CURRENT_DATE - 15),
    (v_org_id, ib_pad1, p_pad_sona, w_pad_a, 'production_out', 'OUT', 100, 0, 2380, 'production_batch', pb2, 'Consumed in MIL-2026-0002', CURRENT_DATE - 3),
    (v_org_id, ib_fg1, p_raw_sona, w_fg, 'production_in', 'IN', 65.5, 262, 4400, 'production_batch', pb2, 'Output from MIL-2026-0002', CURRENT_DATE - 3),
    (v_org_id, ib_fg2, p_boil_rnr, w_fg, 'production_in', 'IN', 66.0, 264, 4600, 'production_batch', pb3, 'Output from MIL-2026-0003', CURRENT_DATE),
    (v_org_id, ib_fg2, p_boil_rnr, w_fg, 'sale', 'OUT', 100, 400, 4600, 'sales', sal4, 'Sold via INV-2026-0004', CURRENT_DATE);

  -- Audit Log entry
  INSERT INTO public.audit_logs (organization_id, user_email, action, module, new_values, reason) VALUES
    (v_org_id, 'system@srilakshmiricemill.in', 'seed_init', 'admin', '{"status":"initialized"}'::jsonb, 'Initial commercial mill data seeded');
END;
$$;
