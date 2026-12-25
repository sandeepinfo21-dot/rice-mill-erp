# Rice Mill Management ERP — Database ER Diagram & Schema Specification

## 1. Entity-Relationship Diagram (Mermaid)

```mermaid
erDiagram
    organizations ||--o{ user_profiles : has
    organizations ||--o{ roles : defines
    roles ||--o{ role_permissions : grants
    permissions ||--o{ role_permissions : mapped_to
    roles ||--o{ user_profiles : assigned_to

    organizations ||--o{ farmers : owns
    organizations ||--o{ customers : owns
    organizations ||--o{ suppliers : owns
    organizations ||--o{ employees : employs
    organizations ||--o{ warehouses : operates
    organizations ||--o{ product_categories : defines
    product_categories ||--o{ products : contains

    farmers ||--o{ paddy_purchases : sells_paddy
    paddy_purchases ||--o{ purchase_items : contains
    paddy_purchases ||--o| weighbridge_entries : weighed_by
    warehouses ||--o{ inventory_batches : stores
    products ||--o{ inventory_batches : stocked_as
    inventory_batches ||--o{ inventory_transactions : tracked_by

    inventory_batches ||--o{ production_inputs : consumed_in
    production_batches ||--o{ production_inputs : uses
    production_batches ||--o{ production_outputs : yields
    products ||--o{ production_outputs : produces

    customers ||--o{ sales : buys
    sales ||--o{ sales_items : line_items
    sales ||--o{ sales_returns : returned_in
    products ||--o{ sales_items : sold_as

    suppliers ||--o{ supplier_purchases : supplies
    employees ||--o{ employee_attendance : logs
    employees ||--o{ employee_payroll : paid_via
    machinery ||--o{ maintenance_records : serviced_in

    organizations ||--o{ expenses : incurs
    organizations ||--o{ payments : disburses
    organizations ||--o{ receipts : collects
    organizations ||--o{ accounts : chart_of
    journal_entries ||--o{ journal_entry_lines : balanced_by
    accounts ||--o{ journal_entry_lines : posted_to
    organizations ||--o{ audit_logs : audits
    organizations ||--o{ application_settings : configures
```

## 2. Core Normalized Tables (34 Tables)
All tenant tables include `id (uuid PK)`, `organization_id (uuid FK)`, `created_at`, `updated_at`, `created_by`.

1. **Identity & RBAC**:
   - `organizations` (mill name, GSTIN, address, phone, financial_year_start, demo_access_enabled)
   - `roles` (`super_admin`, `mill_manager`, `purchase_operator`, `production_operator`, `accountant`, `sales_operator`, `store_manager`)
   - `permissions` (`module`, `action`: view, create, edit, delete, approve, export)
   - `role_permissions` (`role_id`, `permission_id`)
   - `user_profiles` (`id -> auth.users`, `organization_id`, `role_id`, `full_name`, `phone`, `preferred_language`, `is_active`, `is_demo`)
2. **Parties & HR**:
   - `farmers` (code, name, mobile, address, village, mandal, district, bank_name, bank_account_no, ifsc_code, aadhaar_last4_or_ref, farmer_type, registration_date, total_purchased_qtl, total_payable, total_paid, outstanding_balance)
   - `customers` (code, name, mobile, address, gstin, customer_type, credit_limit, payment_terms_days, outstanding_balance)
   - `suppliers` (code, name, mobile, address, gstin, category, outstanding_balance)
   - `employees` (code, name, mobile, role_title, department, daily_wage_or_salary, salary_type, joining_date, advance_balance, is_active)
   - `employee_attendance` (employee_id, attendance_date, status, hours_worked, overtime_hours)
   - `employee_payroll` (employee_id, period_month, base_pay, overtime_pay, advance_deducted, other_deductions, net_paid, payment_date, status)
3. **Catalog, Warehouses & Stock**:
   - `warehouses` (code, name, location, capacity_qtl, is_active)
   - `product_categories` (code, name, kind: `paddy` | `finished_rice` | `byproduct` | `consumable`)
   - `products` (sku, name, category_id, variety, grade, packaging_type, bag_size_kg, base_unit, hsn_code, gst_rate, default_rate, expected_recovery_pct, low_stock_threshold_qtl)
   - `inventory_batches` (batch_no, product_id, warehouse_id, variety, season, purchase_date, moisture_pct, quantity_qtl, bag_count, avg_cost_per_qtl, status)
   - `inventory_transactions` (batch_id, product_id, warehouse_id, txn_type, direction, quantity_qtl, bag_count, unit_cost, reference_type, reference_id, notes, txn_date)
4. **Procurement & Weighbridge**:
   - `weighbridge_entries` (slip_no, vehicle_no, party_type, farmer_id, supplier_id, first_weight_kg, first_weight_at, second_weight_kg, second_weight_at, net_weight_kg, is_manual_corrected, correction_reason, status)
   - `paddy_purchases` (purchase_no, purchase_date, farmer_id, warehouse_id, weighbridge_id, vehicle_no, season, status, total_gross_kg, total_tare_kg, total_net_qtl, gross_amount, deductions_amount, final_payable, advance_paid, balance_amount, cancelled_reason)
   - `purchase_items` (purchase_id, product_id, variety, gross_weight_kg, tare_weight_kg, net_weight_qtl, input_unit, moisture_pct, quality_grade, rate_per_qtl, deduction_amount, line_amount, batch_id)
5. **Milling & Production**:
   - `production_batches` (batch_no, production_date, paddy_variety, machine_id, operator_name, start_time, end_time, total_input_qtl, total_output_qtl, processing_loss_qtl, rice_recovery_pct, broken_pct, bran_pct, husk_pct, loss_pct, status, notes)
   - `production_inputs` (production_batch_id, inventory_batch_id, product_id, quantity_qtl, moisture_pct)
   - `production_outputs` (production_batch_id, product_id, warehouse_id, output_type, quantity_qtl, bag_count, recovery_pct, valuation_rate, inventory_batch_id)
6. **Sales & Returns**:
   - `sales` (invoice_no, doc_type: `tax_invoice` | `sales_order` | `delivery_challan`, invoice_date, customer_id, status, subtotal, discount_amount, cgst_amount, sgst_amount, igst_amount, transport_charges, total_amount, paid_amount, balance_amount, notes)
   - `sales_items` (sales_id, product_id, inventory_batch_id, variety, grade, quantity_qtl, input_unit, bag_count, rate_per_qtl, discount_amount, gst_rate, gst_amount, line_total)
   - `sales_returns` (credit_note_no, sales_id, customer_id, return_date, reason, subtotal, gst_amount, total_credit, status)
7. **Non-Paddy Purchases & Expenses**:
   - `supplier_purchases` (po_no, grn_no, invoice_no, purchase_date, supplier_id, item_category, description, quantity, unit, unit_rate, gst_amount, total_amount, paid_amount, balance_amount, status)
   - `expenses` (expense_no, expense_date, category, vendor_name, description, amount, payment_mode, account_id, attachment_path, approval_status, approved_by, approved_at)
8. **Double-Entry Accounting**:
   - `accounts` (code, name, account_type: `asset` | `liability` | `equity` | `income` | `expense`, sub_type, opening_balance, current_balance, is_system)
   - `journal_entries` (voucher_no, entry_date, voucher_type: `journal` | `payment` | `receipt` | `contra` | `procurement` | `sales` | `production` | `expense`, description, reference_type, reference_id, total_debit, total_credit, status)
   - `journal_entry_lines` (journal_entry_id, account_id, party_type, party_id, debit, credit, narration)
   - `payments` (voucher_no, payment_date, party_type: `farmer` | `supplier` | `employee` | `expense`, party_id, payment_mode, account_id, amount, reference_no, notes, journal_entry_id)
   - `receipts` (voucher_no, receipt_date, party_type: `customer`, party_id, payment_mode, account_id, amount, reference_no, notes, journal_entry_id)
9. **Machinery, Audit & Settings**:
   - `machinery` (code, name, machine_type, serial_no, purchase_date, purchase_cost, status, service_interval_days, last_service_date, next_service_date)
   - `maintenance_records` (machinery_id, maintenance_date, maintenance_type, description, spare_parts_used, repair_cost, downtime_hours, technician, next_due_date)
   - `audit_logs` (user_id, action, module, record_id, old_values, new_values, reason, created_at)
   - `application_settings` (organization_id, default_weight_unit, allow_negative_stock, default_gst_state_code, cgst_rate, sgst_rate, expected_rice_pct, expected_broken_pct, expected_bran_pct, expected_husk_pct, expected_loss_pct, demo_login_allowed, presentation_code_hash)
