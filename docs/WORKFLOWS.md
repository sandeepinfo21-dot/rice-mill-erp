# Rice Mill Management ERP — Critical Business Workflows

## 1. Paddy Procurement -> Stock -> Accounting
1. Vehicle arrives at mill -> **Weighbridge First Weight** (`first_weight_kg`).
2. Paddy unloaded at selected Godown -> **Weighbridge Second Weight** (`second_weight_kg`).
3. `net_weight_kg = first_weight_kg - second_weight_kg` (or `gross - tare`).
4. Procurement entry records variety, season (Kharif/Rabi), moisture %, quality grade, rate/quintal, moisture/quality deductions, and advance paid.
5. `rpc_create_paddy_purchase` runs atomically:
   - Increases `inventory_batches` & inserts `inventory_transactions` (`IN`).
   - Updates `farmers.outstanding_balance` (+balance_amount).
   - Creates balanced `journal_entries`: Dr Paddy Purchases, Cr Farmer Payable (and if advance paid > 0: Dr Farmer Payable, Cr Cash/Bank).
   - Records `audit_logs`.
6. **Cancellation (`rpc_cancel_paddy_purchase`)**: Verifies batch has enough remaining stock to reverse (prevents negative stock), reduces batch stock, posts reversing `inventory_transactions` (`OUT_REVERSAL`), reverses farmer balance, and posts reversing `journal_entries`.

## 2. Milling / Production Batch Workflow
1. Operator selects Paddy Variety, Raw Paddy Batch(es), Machine/Line, Operator, Start/End time, and Input Quintals.
2. Operator records Outputs: Raw Rice, Boiled Rice, Broken Rice, Rice Bran, Husk, Other Byproducts, and Processing Loss.
3. System enforces reconciliation: `Total Output + Processing Loss = Total Input` (within 0.01 QTL rounding tolerance).
4. Automatically calculates recovery percentages against configurable targets in `application_settings`.
5. `rpc_create_production_batch` atomically deducts raw paddy batch(es), adds/creates finished goods & byproduct `inventory_batches`, logs `inventory_transactions`, and records production valuation journal entries.

## 3. Sales, GST Billing, Dispatch & Returns
1. Sales Operator selects Customer, Document Type (`Tax Invoice`, `Sales Order`, `Delivery Challan`), Products, Bag count / Quintals, Rate, Discount, GST (intra-state CGST+SGST or inter-state IGST), Transport charges, and Paid amount.
2. `rpc_create_sales_invoice` checks stock (prevents negative stock unless configured), checks unique invoice number per org, deducts finished goods `inventory_batches`, updates `customers.outstanding_balance`, and posts balanced `journal_entries` (Dr Customer Receivable, Cr Sales Account, Cr GST Output Payable).
3. **Sales Return / Credit Note & Cancellation**: Restores inventory stock, credits customer receivable, and posts reversing journal entries.

## 4. Payments, Receipts, Expenses & Double-Entry Ledger
- **Payments (`rpc_record_payment`)**: Disburses money to Farmers, Suppliers, or Employees from Cash/Bank account -> reduces party payable & Cash/Bank balance -> posts Payment Voucher.
- **Receipts (`rpc_record_receipt`)**: Collects money from Customers -> reduces Customer Receivable & increases Cash/Bank -> posts Receipt Voucher.
- **Expenses (`rpc_approve_expense`)**: Uploads bill attachment to Supabase Storage (`erp-attachments`), routes through Pending -> Approved/Paid workflow -> posts Expense Voucher.
- **Contra & Journal Vouchers**: Cash <-> Bank transfers and manual adjustments with strict `SUM(debit) = SUM(credit)` enforcement.

## 5. Presentation / Demo Login Access Lifecycle
- **Login Screen**: Standard email/password login + **"Presentation & Demo Mode"** panel.
- **Create Demo Access**: Calls Supabase Edge Function `demo-access` (`action: 'create'`) which ensures demo accounts exist in Supabase Auth for the requested role (or all 7 demo roles) and marks `demo_login_allowed = true`.
- **Remove Demo Access**: Calls `demo-access` (`action: 'remove'`) which sets `demo_login_allowed = false` and bans/removes demo Auth accounts so demo logins cannot be used after the presentation ends.
