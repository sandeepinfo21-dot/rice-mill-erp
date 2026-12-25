-- Migration 003: Atomic PostgreSQL RPCs for Stock, Milling, Billing, Accounting & Dashboard

-- Internal helper: next sequential voucher/document number
CREATE OR REPLACE FUNCTION public.next_doc_no(p_org_id uuid, p_prefix text, p_table text, p_col text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_count bigint;
  v_candidate text;
  v_exists boolean;
BEGIN
  EXECUTE format('SELECT count(*) FROM public.%I WHERE organization_id = $1', p_table)
    INTO v_count
    USING p_org_id;
  v_count := COALESCE(v_count, 0) + 1;
  LOOP
    v_candidate := p_prefix || '-' || to_char(CURRENT_DATE, 'YYYYMM') || '-' || lpad(v_count::text, 4, '0');
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM public.%I WHERE organization_id = $1 AND %I = $2)', p_table, p_col)
      INTO v_exists
      USING p_org_id, v_candidate;
    IF NOT v_exists THEN
      RETURN v_candidate;
    END IF;
    v_count := v_count + 1;
  END LOOP;
END;
$$;

-- Internal helper: post balanced double-entry journal entry and update account balances
CREATE OR REPLACE FUNCTION public.internal_post_journal(
  p_org_id uuid,
  p_user_id uuid,
  p_entry_date date,
  p_voucher_type text,
  p_description text,
  p_reference_type text,
  p_reference_id uuid,
  p_lines jsonb -- array of {account_code, account_id, party_type, party_id, debit, credit, narration}
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_je_id uuid;
  v_voucher_no text;
  v_total_debit numeric(14,2) := 0;
  v_total_credit numeric(14,2) := 0;
  v_line jsonb;
  v_acc_id uuid;
  v_acc_type text;
  v_debit numeric(14,2);
  v_credit numeric(14,2);
BEGIN
  FOR v_line IN SELECT * FROM jsonb_array_elements(p_lines)
  LOOP
    v_debit := ROUND(COALESCE((v_line->>'debit')::numeric, 0), 2);
    v_credit := ROUND(COALESCE((v_line->>'credit')::numeric, 0), 2);
    v_total_debit := v_total_debit + v_debit;
    v_total_credit := v_total_credit + v_credit;
  END LOOP;

  IF v_total_debit <= 0 OR v_total_debit <> v_total_credit THEN
    RAISE EXCEPTION 'Journal entry is unbalanced or zero (Debit: %, Credit: %)', v_total_debit, v_total_credit;
  END IF;

  v_voucher_no := public.next_doc_no(p_org_id, 'JV', 'journal_entries', 'voucher_no');

  INSERT INTO public.journal_entries (
    organization_id, voucher_no, entry_date, voucher_type, description,
    reference_type, reference_id, total_debit, total_credit, status, created_by
  ) VALUES (
    p_org_id, v_voucher_no, COALESCE(p_entry_date, CURRENT_DATE), p_voucher_type, p_description,
    p_reference_type, p_reference_id, v_total_debit, v_total_credit, 'posted', p_user_id
  ) RETURNING id INTO v_je_id;

  FOR v_line IN SELECT * FROM jsonb_array_elements(p_lines)
  LOOP
    v_debit := ROUND(COALESCE((v_line->>'debit')::numeric, 0), 2);
    v_credit := ROUND(COALESCE((v_line->>'credit')::numeric, 0), 2);

    IF NULLIF(v_line->>'account_id', '') IS NOT NULL THEN
      SELECT id, account_type INTO v_acc_id, v_acc_type
      FROM public.accounts
      WHERE id = (v_line->>'account_id')::uuid AND organization_id = p_org_id
      FOR UPDATE;
    ELSE
      SELECT id, account_type INTO v_acc_id, v_acc_type
      FROM public.accounts
      WHERE code = v_line->>'account_code' AND organization_id = p_org_id
      FOR UPDATE;
    END IF;

    IF v_acc_id IS NULL THEN
      RAISE EXCEPTION 'Account not found for code/id: %', COALESCE(v_line->>'account_code', v_line->>'account_id');
    END IF;

    INSERT INTO public.journal_entry_lines (
      organization_id, journal_entry_id, account_id, party_type, party_id, debit, credit, narration
    ) VALUES (
      p_org_id,
      v_je_id,
      v_acc_id,
      NULLIF(v_line->>'party_type', ''),
      NULLIF(v_line->>'party_id', '')::uuid,
      v_debit,
      v_credit,
      v_line->>'narration'
    );

    -- Update account balance according to normal balance side
    IF v_acc_type IN ('asset', 'expense') THEN
      UPDATE public.accounts SET current_balance = current_balance + v_debit - v_credit WHERE id = v_acc_id;
    ELSE
      UPDATE public.accounts SET current_balance = current_balance + v_credit - v_debit WHERE id = v_acc_id;
    END IF;
  END LOOP;

  RETURN v_je_id;
END;
$$;

-- 1. RPC: Get Farmers List (with sensitive field masking for non-finance/non-admin roles)
CREATE OR REPLACE FUNCTION public.rpc_get_farmers_list()
RETURNS TABLE (
  id uuid,
  farmer_code text,
  name text,
  mobile text,
  address text,
  village text,
  mandal text,
  district text,
  bank_name text,
  bank_account_no text,
  ifsc_code text,
  aadhaar_ref text,
  farmer_type text,
  registration_date date,
  total_purchased_qtl numeric,
  total_payable numeric,
  total_paid numeric,
  outstanding_balance numeric,
  is_active boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_org_id uuid := public.current_org_id();
  v_role text := public.current_role_slug();
  v_can_see_sensitive boolean;
BEGIN
  IF (SELECT auth.uid()) IS NULL OR v_org_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;
  IF NOT (public.has_permission('farmers', 'view') OR public.has_permission('accounting', 'view')) THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;

  v_can_see_sensitive := v_role IN ('super_admin', 'mill_manager', 'accountant');

  RETURN QUERY
  SELECT
    f.id, f.farmer_code, f.name, f.mobile, f.address, f.village, f.mandal, f.district,
    CASE WHEN v_can_see_sensitive THEN f.bank_name ELSE CASE WHEN f.bank_name IS NOT NULL THEN 'Restricted' ELSE NULL END END,
    CASE WHEN v_can_see_sensitive THEN f.bank_account_no ELSE CASE WHEN f.bank_account_no IS NOT NULL THEN 'XXXX' || right(f.bank_account_no, 4) ELSE NULL END END,
    CASE WHEN v_can_see_sensitive THEN f.ifsc_code ELSE CASE WHEN f.ifsc_code IS NOT NULL THEN 'XXXX' || right(f.ifsc_code, 4) ELSE NULL END END,
    CASE WHEN v_can_see_sensitive THEN f.aadhaar_ref ELSE CASE WHEN f.aadhaar_ref IS NOT NULL THEN 'XXXX-XXXX-' || right(f.aadhaar_ref, 4) ELSE NULL END END,
    f.farmer_type, f.registration_date, f.total_purchased_qtl, f.total_payable, f.total_paid, f.outstanding_balance, f.is_active
  FROM public.farmers f
  WHERE f.organization_id = v_org_id
  ORDER BY f.created_at DESC;
END;
$$;

-- 2. RPC: Create Paddy Purchase (Atomic procurement + stock + accounting + audit)
CREATE OR REPLACE FUNCTION public.rpc_create_paddy_purchase(
  p_purchase_date date,
  p_farmer_id uuid,
  p_warehouse_id uuid,
  p_weighbridge_id uuid,
  p_vehicle_no text,
  p_season text,
  p_product_id uuid,
  p_variety text,
  p_input_unit text,
  p_gross_weight_kg numeric,
  p_tare_weight_kg numeric,
  p_moisture_pct numeric,
  p_quality_grade text,
  p_rate_per_qtl numeric,
  p_deductions_amount numeric,
  p_advance_paid numeric,
  p_payment_mode text,
  p_notes text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := (SELECT auth.uid());
  v_org_id uuid := public.current_org_id();
  v_purchase_id uuid;
  v_purchase_no text;
  v_net_kg numeric(14,2);
  v_net_qtl numeric(14,3);
  v_gross_amount numeric(14,2);
  v_final_payable numeric(14,2);
  v_balance numeric(14,2);
  v_batch_id uuid;
  v_batch_no text;
  v_farmer_name text;
  v_je_lines jsonb;
  v_cash_acc_code text;
BEGIN
  IF v_user_id IS NULL OR v_org_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;
  IF NOT public.has_permission('procurement', 'create') THEN
    RAISE EXCEPTION 'Permission denied: procurement:create required';
  END IF;

  v_net_kg := ROUND(p_gross_weight_kg - COALESCE(p_tare_weight_kg, 0), 2);
  IF v_net_kg <= 0 THEN
    RAISE EXCEPTION 'Net weight must be positive (Gross: %, Tare: %)', p_gross_weight_kg, p_tare_weight_kg;
  END IF;
  IF p_rate_per_qtl <= 0 THEN
    RAISE EXCEPTION 'Rate per quintal must be positive';
  END IF;

  v_net_qtl := ROUND(v_net_kg / 100.0, 3);
  v_gross_amount := ROUND(v_net_qtl * p_rate_per_qtl, 2);
  v_final_payable := GREATEST(0, ROUND(v_gross_amount - COALESCE(p_deductions_amount, 0), 2));
  IF COALESCE(p_advance_paid, 0) > v_final_payable THEN
    RAISE EXCEPTION 'Advance paid cannot exceed final payable amount';
  END IF;
  v_balance := ROUND(v_final_payable - COALESCE(p_advance_paid, 0), 2);

  SELECT name INTO v_farmer_name FROM public.farmers WHERE id = p_farmer_id AND organization_id = v_org_id FOR UPDATE;
  IF v_farmer_name IS NULL THEN
    RAISE EXCEPTION 'Farmer not found';
  END IF;

  v_purchase_no := public.next_doc_no(v_org_id, 'PUR', 'paddy_purchases', 'purchase_no');

  INSERT INTO public.paddy_purchases (
    organization_id, purchase_no, purchase_date, farmer_id, warehouse_id, weighbridge_id,
    vehicle_no, season, status, total_gross_kg, total_tare_kg, total_net_qtl,
    gross_amount, deductions_amount, final_payable, advance_paid, balance_amount, notes, created_by
  ) VALUES (
    v_org_id, v_purchase_no, COALESCE(p_purchase_date, CURRENT_DATE), p_farmer_id, p_warehouse_id, p_weighbridge_id,
    p_vehicle_no, COALESCE(p_season, 'Kharif'), 'completed', p_gross_weight_kg, COALESCE(p_tare_weight_kg, 0), v_net_qtl,
    v_gross_amount, COALESCE(p_deductions_amount, 0), v_final_payable, COALESCE(p_advance_paid, 0), v_balance, p_notes, v_user_id
  ) RETURNING id INTO v_purchase_id;

  -- Create inventory batch for raw paddy
  v_batch_no := public.next_doc_no(v_org_id, 'PAD', 'inventory_batches', 'batch_no');
  INSERT INTO public.inventory_batches (
    organization_id, batch_no, product_id, warehouse_id, variety, season, purchase_date,
    moisture_pct, opening_qty_qtl, quantity_qtl, bag_count, avg_cost_per_qtl, status, created_by
  ) VALUES (
    v_org_id, v_batch_no, p_product_id, p_warehouse_id, p_variety, COALESCE(p_season, 'Kharif'),
    COALESCE(p_purchase_date, CURRENT_DATE), p_moisture_pct, v_net_qtl, v_net_qtl, 0,
    ROUND(v_final_payable / v_net_qtl, 2), 'active', v_user_id
  ) RETURNING id INTO v_batch_id;

  INSERT INTO public.purchase_items (
    organization_id, purchase_id, product_id, batch_id, variety, input_unit,
    gross_weight_kg, tare_weight_kg, net_weight_qtl, moisture_pct, quality_grade,
    rate_per_qtl, deduction_amount, line_amount
  ) VALUES (
    v_org_id, v_purchase_id, p_product_id, v_batch_id, p_variety, COALESCE(p_input_unit, 'quintal'),
    p_gross_weight_kg, COALESCE(p_tare_weight_kg, 0), v_net_qtl, COALESCE(p_moisture_pct, 14.0),
    COALESCE(p_quality_grade, 'Grade-A'), p_rate_per_qtl, COALESCE(p_deductions_amount, 0), v_final_payable
  );

  INSERT INTO public.inventory_transactions (
    organization_id, batch_id, product_id, warehouse_id, txn_type, direction,
    quantity_qtl, bag_count, unit_cost, reference_type, reference_id, notes, txn_date, created_by
  ) VALUES (
    v_org_id, v_batch_id, p_product_id, p_warehouse_id, 'purchase', 'IN',
    v_net_qtl, 0, ROUND(v_final_payable / v_net_qtl, 2), 'paddy_purchase', v_purchase_id,
    'Paddy purchase ' || v_purchase_no || ' from ' || v_farmer_name, COALESCE(p_purchase_date, CURRENT_DATE), v_user_id
  );

  IF p_weighbridge_id IS NOT NULL THEN
    UPDATE public.weighbridge_entries
    SET status = 'linked'
    WHERE id = p_weighbridge_id AND organization_id = v_org_id;
  END IF;

  -- Update farmer balances
  UPDATE public.farmers
  SET total_purchased_qtl = total_purchased_qtl + v_net_qtl,
      total_payable = total_payable + v_final_payable,
      total_paid = total_paid + COALESCE(p_advance_paid, 0),
      outstanding_balance = outstanding_balance + v_balance
  WHERE id = p_farmer_id;

  -- Post Double-Entry Journal: Dr Paddy Purchases (5010), Cr Farmer Payable (2010)
  v_je_lines := jsonb_build_array(
    jsonb_build_object('account_code', '5010', 'debit', v_final_payable, 'credit', 0, 'narration', 'Paddy Purchase ' || v_purchase_no),
    jsonb_build_object('account_code', '2010', 'party_type', 'farmer', 'party_id', p_farmer_id, 'debit', 0, 'credit', v_final_payable, 'narration', 'Payable to ' || v_farmer_name)
  );

  IF COALESCE(p_advance_paid, 0) > 0 THEN
    v_cash_acc_code := CASE WHEN COALESCE(p_payment_mode, 'cash') = 'cash' THEN '1010' ELSE '1020' END;
    v_je_lines := v_je_lines || jsonb_build_array(
      jsonb_build_object('account_code', '2010', 'party_type', 'farmer', 'party_id', p_farmer_id, 'debit', p_advance_paid, 'credit', 0, 'narration', 'Advance paid ' || v_purchase_no),
      jsonb_build_object('account_code', v_cash_acc_code, 'debit', 0, 'credit', p_advance_paid, 'narration', 'Advance payout ' || v_purchase_no)
    );

    INSERT INTO public.payments (
      organization_id, voucher_no, payment_date, party_type, party_id, party_name,
      payment_mode, account_id, amount, reference_no, notes, created_by
    )
    SELECT v_org_id, public.next_doc_no(v_org_id, 'PAY', 'payments', 'voucher_no'),
           COALESCE(p_purchase_date, CURRENT_DATE), 'farmer', p_farmer_id, v_farmer_name,
           COALESCE(p_payment_mode, 'cash'), a.id, p_advance_paid, v_purchase_no,
           'Advance on purchase ' || v_purchase_no, v_user_id
    FROM public.accounts a WHERE a.organization_id = v_org_id AND a.code = v_cash_acc_code;
  END IF;

  PERFORM public.internal_post_journal(
    v_org_id, v_user_id, COALESCE(p_purchase_date, CURRENT_DATE), 'procurement',
    'Paddy Purchase ' || v_purchase_no || ' - ' || v_farmer_name,
    'paddy_purchase', v_purchase_id, v_je_lines
  );

  INSERT INTO public.audit_logs (organization_id, user_id, action, module, record_id, new_values)
  VALUES (v_org_id, v_user_id, 'create', 'procurement', v_purchase_id,
    jsonb_build_object('purchase_no', v_purchase_no, 'net_qtl', v_net_qtl, 'final_payable', v_final_payable));

  RETURN v_purchase_id;
END;
$$;

-- 3. RPC: Cancel Paddy Purchase (Atomic stock & financial reversal)
CREATE OR REPLACE FUNCTION public.rpc_cancel_paddy_purchase(p_purchase_id uuid, p_reason text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := (SELECT auth.uid());
  v_org_id uuid := public.current_org_id();
  v_pur record;
  v_item record;
  v_batch_qty numeric(14,3);
  v_farmer_name text;
  v_je_lines jsonb;
BEGIN
  IF v_user_id IS NULL OR v_org_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;
  IF NOT (public.has_permission('procurement', 'approve') OR public.has_permission('procurement', 'delete')) THEN
    RAISE EXCEPTION 'Permission denied: authorization required to cancel purchase';
  END IF;

  SELECT * INTO v_pur FROM public.paddy_purchases
  WHERE id = p_purchase_id AND organization_id = v_org_id FOR UPDATE;
  IF v_pur IS NULL THEN
    RAISE EXCEPTION 'Purchase not found';
  END IF;
  IF v_pur.status = 'cancelled' THEN
    RAISE EXCEPTION 'Purchase is already cancelled';
  END IF;

  SELECT name INTO v_farmer_name FROM public.farmers WHERE id = v_pur.farmer_id FOR UPDATE;

  -- Check and reverse each batch
  FOR v_item IN SELECT * FROM public.purchase_items WHERE purchase_id = p_purchase_id
  LOOP
    SELECT quantity_qtl INTO v_batch_qty FROM public.inventory_batches WHERE id = v_item.batch_id FOR UPDATE;
    IF v_batch_qty IS NULL OR v_batch_qty < v_item.net_weight_qtl THEN
      RAISE EXCEPTION 'Cannot cancel purchase: paddy batch already consumed in production (Available: % qtl, Required: % qtl)',
        COALESCE(v_batch_qty, 0), v_item.net_weight_qtl;
    END IF;

    UPDATE public.inventory_batches
    SET quantity_qtl = quantity_qtl - v_item.net_weight_qtl,
        status = CASE WHEN quantity_qtl - v_item.net_weight_qtl = 0 THEN 'depleted' ELSE status END
    WHERE id = v_item.batch_id;

    INSERT INTO public.inventory_transactions (
      organization_id, batch_id, product_id, warehouse_id, txn_type, direction,
      quantity_qtl, bag_count, unit_cost, reference_type, reference_id, notes, txn_date, created_by
    ) VALUES (
      v_org_id, v_item.batch_id, v_item.product_id, v_pur.warehouse_id, 'purchase_reversal', 'OUT',
      v_item.net_weight_qtl, 0, v_item.rate_per_qtl, 'paddy_purchase_cancel', p_purchase_id,
      'Cancelled purchase ' || v_pur.purchase_no || ': ' || COALESCE(p_reason, 'Authorized cancellation'),
      CURRENT_DATE, v_user_id
    );
  END LOOP;

  UPDATE public.paddy_purchases
  SET status = 'cancelled',
      cancelled_reason = COALESCE(p_reason, 'Cancelled'),
      cancelled_by = v_user_id,
      cancelled_at = now()
  WHERE id = p_purchase_id;

  UPDATE public.farmers
  SET total_purchased_qtl = GREATEST(0, total_purchased_qtl - v_pur.total_net_qtl),
      total_payable = GREATEST(0, total_payable - v_pur.final_payable),
      total_paid = GREATEST(0, total_paid - v_pur.advance_paid),
      outstanding_balance = outstanding_balance - v_pur.balance_amount
  WHERE id = v_pur.farmer_id;

  v_je_lines := jsonb_build_array(
    jsonb_build_object('account_code', '2010', 'party_type', 'farmer', 'party_id', v_pur.farmer_id, 'debit', v_pur.final_payable, 'credit', 0, 'narration', 'Reversal ' || v_pur.purchase_no),
    jsonb_build_object('account_code', '5010', 'debit', 0, 'credit', v_pur.final_payable, 'narration', 'Purchase Reversal ' || v_pur.purchase_no)
  );
  IF v_pur.advance_paid > 0 THEN
    v_je_lines := v_je_lines || jsonb_build_array(
      jsonb_build_object('account_code', '1010', 'debit', v_pur.advance_paid, 'credit', 0, 'narration', 'Advance refund ' || v_pur.purchase_no),
      jsonb_build_object('account_code', '2010', 'party_type', 'farmer', 'party_id', v_pur.farmer_id, 'debit', 0, 'credit', v_pur.advance_paid, 'narration', 'Advance reversal ' || v_pur.purchase_no)
    );
  END IF;

  PERFORM public.internal_post_journal(
    v_org_id, v_user_id, CURRENT_DATE, 'reversal',
    'Purchase Cancellation ' || v_pur.purchase_no || ' - ' || COALESCE(p_reason, ''),
    'paddy_purchase_cancel', p_purchase_id, v_je_lines
  );

  INSERT INTO public.audit_logs (organization_id, user_id, action, module, record_id, reason)
  VALUES (v_org_id, v_user_id, 'cancel', 'procurement', p_purchase_id, p_reason);
END;
$$;

-- 4. RPC: Create Production / Milling Batch (Atomic raw paddy consumption + finished/byproduct stock creation)
CREATE OR REPLACE FUNCTION public.rpc_create_production_batch(
  p_production_date date,
  p_paddy_variety text,
  p_machine_id uuid,
  p_machine_line text,
  p_operator_name text,
  p_start_time timestamptz,
  p_end_time timestamptz,
  p_input_batch_id uuid,
  p_input_qty_qtl numeric,
  p_processing_loss_qtl numeric,
  p_outputs jsonb, -- array of {product_id, warehouse_id, output_type, quantity_qtl, bag_count, valuation_rate}
  p_notes text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := (SELECT auth.uid());
  v_org_id uuid := public.current_org_id();
  v_in_batch record;
  v_prod_id uuid;
  v_batch_no text;
  v_out jsonb;
  v_total_output numeric(14,3) := 0;
  v_rice_qtl numeric(14,3) := 0;
  v_broken_qtl numeric(14,3) := 0;
  v_bran_qtl numeric(14,3) := 0;
  v_husk_qtl numeric(14,3) := 0;
  v_out_qty numeric(14,3);
  v_out_bags int;
  v_out_type text;
  v_out_batch_id uuid;
  v_out_batch_no text;
  v_total_out_val numeric(14,2) := 0;
BEGIN
  IF v_user_id IS NULL OR v_org_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;
  IF NOT public.has_permission('production', 'create') THEN
    RAISE EXCEPTION 'Permission denied: production:create required';
  END IF;

  SELECT * INTO v_in_batch FROM public.inventory_batches
  WHERE id = p_input_batch_id AND organization_id = v_org_id FOR UPDATE;
  IF v_in_batch IS NULL THEN
    RAISE EXCEPTION 'Input paddy batch not found';
  END IF;
  IF v_in_batch.quantity_qtl < p_input_qty_qtl THEN
    RAISE EXCEPTION 'Insufficient paddy stock in batch % (Available: % qtl, Requested: % qtl)',
      v_in_batch.batch_no, v_in_batch.quantity_qtl, p_input_qty_qtl;
  END IF;

  FOR v_out IN SELECT * FROM jsonb_array_elements(p_outputs)
  LOOP
    v_out_qty := COALESCE((v_out->>'quantity_qtl')::numeric, 0);
    v_out_type := v_out->>'output_type';
    v_total_output := v_total_output + v_out_qty;
    IF v_out_type IN ('raw_rice', 'boiled_rice') THEN
      v_rice_qtl := v_rice_qtl + v_out_qty;
    ELSIF v_out_type = 'broken_rice' THEN
      v_broken_qtl := v_broken_qtl + v_out_qty;
    ELSIF v_out_type = 'bran' THEN
      v_bran_qtl := v_bran_qtl + v_out_qty;
    ELSIF v_out_type = 'husk' THEN
      v_husk_qtl := v_husk_qtl + v_out_qty;
    END IF;
  END LOOP;

  IF ABS(p_input_qty_qtl - (v_total_output + COALESCE(p_processing_loss_qtl, 0))) > 0.05 THEN
    RAISE EXCEPTION 'Mass balance mismatch: Input (% qtl) must equal Total Outputs (% qtl) + Processing Loss (% qtl)',
      p_input_qty_qtl, v_total_output, COALESCE(p_processing_loss_qtl, 0);
  END IF;

  v_batch_no := public.next_doc_no(v_org_id, 'MIL', 'production_batches', 'batch_no');

  INSERT INTO public.production_batches (
    organization_id, batch_no, production_date, paddy_variety, machine_id, machine_line, operator_name,
    start_time, end_time, total_input_qtl, total_output_qtl, processing_loss_qtl,
    rice_recovery_pct, broken_pct, bran_pct, husk_pct, loss_pct, status, notes, created_by
  ) VALUES (
    v_org_id, v_batch_no, COALESCE(p_production_date, CURRENT_DATE), p_paddy_variety, p_machine_id,
    p_machine_line, p_operator_name, p_start_time, p_end_time, p_input_qty_qtl, v_total_output,
    COALESCE(p_processing_loss_qtl, 0),
    ROUND((v_rice_qtl / p_input_qty_qtl) * 100.0, 2),
    ROUND((v_broken_qtl / p_input_qty_qtl) * 100.0, 2),
    ROUND((v_bran_qtl / p_input_qty_qtl) * 100.0, 2),
    ROUND((v_husk_qtl / p_input_qty_qtl) * 100.0, 2),
    ROUND((COALESCE(p_processing_loss_qtl, 0) / p_input_qty_qtl) * 100.0, 2),
    'completed', p_notes, v_user_id
  ) RETURNING id INTO v_prod_id;

  -- Deduct raw paddy input batch
  UPDATE public.inventory_batches
  SET quantity_qtl = quantity_qtl - p_input_qty_qtl,
      status = CASE WHEN quantity_qtl - p_input_qty_qtl = 0 THEN 'depleted' ELSE status END
  WHERE id = p_input_batch_id;

  INSERT INTO public.production_inputs (
    organization_id, production_batch_id, inventory_batch_id, product_id, quantity_qtl, moisture_pct
  ) VALUES (
    v_org_id, v_prod_id, p_input_batch_id, v_in_batch.product_id, p_input_qty_qtl, v_in_batch.moisture_pct
  );

  INSERT INTO public.inventory_transactions (
    organization_id, batch_id, product_id, warehouse_id, txn_type, direction,
    quantity_qtl, bag_count, unit_cost, reference_type, reference_id, notes, txn_date, created_by
  ) VALUES (
    v_org_id, p_input_batch_id, v_in_batch.product_id, v_in_batch.warehouse_id, 'production_out', 'OUT',
    p_input_qty_qtl, 0, v_in_batch.avg_cost_per_qtl, 'production_batch', v_prod_id,
    'Milling input for ' || v_batch_no, COALESCE(p_production_date, CURRENT_DATE), v_user_id
  );

  -- Record outputs and increase finished goods / byproduct batches
  FOR v_out IN SELECT * FROM jsonb_array_elements(p_outputs)
  LOOP
    v_out_qty := COALESCE((v_out->>'quantity_qtl')::numeric, 0);
    IF v_out_qty > 0 THEN
      v_out_bags := COALESCE((v_out->>'bag_count')::int, 0);
      v_out_batch_no := public.next_doc_no(v_org_id, 'FG', 'inventory_batches', 'batch_no');

      INSERT INTO public.inventory_batches (
        organization_id, batch_no, product_id, warehouse_id, variety, season, purchase_date,
        opening_qty_qtl, quantity_qtl, bag_count, avg_cost_per_qtl, status, created_by
      ) VALUES (
        v_org_id, v_out_batch_no, (v_out->>'product_id')::uuid, (v_out->>'warehouse_id')::uuid,
        p_paddy_variety, 'General', COALESCE(p_production_date, CURRENT_DATE),
        v_out_qty, v_out_qty, v_out_bags, COALESCE((v_out->>'valuation_rate')::numeric, 0), 'active', v_user_id
      ) RETURNING id INTO v_out_batch_id;

      INSERT INTO public.production_outputs (
        organization_id, production_batch_id, product_id, warehouse_id, inventory_batch_id,
        output_type, quantity_qtl, bag_count, recovery_pct, valuation_rate
      ) VALUES (
        v_org_id, v_prod_id, (v_out->>'product_id')::uuid, (v_out->>'warehouse_id')::uuid, v_out_batch_id,
        v_out->>'output_type', v_out_qty, v_out_bags,
        ROUND((v_out_qty / p_input_qty_qtl) * 100.0, 2),
        COALESCE((v_out->>'valuation_rate')::numeric, 0)
      );

      INSERT INTO public.inventory_transactions (
        organization_id, batch_id, product_id, warehouse_id, txn_type, direction,
        quantity_qtl, bag_count, unit_cost, reference_type, reference_id, notes, txn_date, created_by
      ) VALUES (
        v_org_id, v_out_batch_id, (v_out->>'product_id')::uuid, (v_out->>'warehouse_id')::uuid, 'production_in', 'IN',
        v_out_qty, v_out_bags, COALESCE((v_out->>'valuation_rate')::numeric, 0), 'production_batch', v_prod_id,
        'Milling output (' || (v_out->>'output_type') || ') from ' || v_batch_no, COALESCE(p_production_date, CURRENT_DATE), v_user_id
      );

      v_total_out_val := v_total_out_val + ROUND(v_out_qty * COALESCE((v_out->>'valuation_rate')::numeric, 0), 2);
    END IF;
  END LOOP;

  IF v_total_out_val > 0 THEN
    PERFORM public.internal_post_journal(
      v_org_id, v_user_id, COALESCE(p_production_date, CURRENT_DATE), 'production',
      'Milling Batch ' || v_batch_no || ' (' || p_paddy_variety || ')',
      'production_batch', v_prod_id,
      jsonb_build_array(
        jsonb_build_object('account_code', '1210', 'debit', v_total_out_val, 'credit', 0, 'narration', 'Finished goods produced ' || v_batch_no),
        jsonb_build_object('account_code', '1200', 'debit', 0, 'credit', v_total_out_val, 'narration', 'Raw paddy consumed ' || v_batch_no)
      )
    );
  END IF;

  INSERT INTO public.audit_logs (organization_id, user_id, action, module, record_id, new_values)
  VALUES (v_org_id, v_user_id, 'create', 'production', v_prod_id,
    jsonb_build_object('batch_no', v_batch_no, 'input_qtl', p_input_qty_qtl, 'rice_pct', ROUND((v_rice_qtl / p_input_qty_qtl) * 100.0, 2)));

  RETURN v_prod_id;
END;
$$;

-- 5. RPC: Stock Transfer or Adjustment / Physical Audit
CREATE OR REPLACE FUNCTION public.rpc_stock_movement(
  p_action text, -- 'transfer', 'adjustment_in', 'adjustment_out', 'physical_audit'
  p_batch_id uuid,
  p_target_warehouse_id uuid,
  p_quantity_qtl numeric,
  p_bag_count int,
  p_notes text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := (SELECT auth.uid());
  v_org_id uuid := public.current_org_id();
  v_batch record;
  v_new_batch_id uuid;
  v_new_batch_no text;
  v_diff numeric(14,3);
BEGIN
  IF v_user_id IS NULL OR v_org_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;
  IF NOT public.has_permission('inventory', 'edit') THEN
    RAISE EXCEPTION 'Permission denied: inventory:edit required';
  END IF;

  SELECT * INTO v_batch FROM public.inventory_batches WHERE id = p_batch_id AND organization_id = v_org_id FOR UPDATE;
  IF v_batch IS NULL THEN
    RAISE EXCEPTION 'Batch not found';
  END IF;

  IF p_action = 'transfer' THEN
    IF p_target_warehouse_id IS NULL OR p_target_warehouse_id = v_batch.warehouse_id THEN
      RAISE EXCEPTION 'Target warehouse must differ from source warehouse';
    END IF;
    IF p_quantity_qtl <= 0 OR p_quantity_qtl > v_batch.quantity_qtl THEN
      RAISE EXCEPTION 'Invalid transfer quantity (Available: % qtl)', v_batch.quantity_qtl;
    END IF;

    UPDATE public.inventory_batches
    SET quantity_qtl = quantity_qtl - p_quantity_qtl,
        bag_count = GREATEST(0, bag_count - COALESCE(p_bag_count, 0)),
        status = CASE WHEN quantity_qtl - p_quantity_qtl = 0 THEN 'depleted' ELSE status END
    WHERE id = p_batch_id;

    v_new_batch_no := public.next_doc_no(v_org_id, 'TRF', 'inventory_batches', 'batch_no');
    INSERT INTO public.inventory_batches (
      organization_id, batch_no, product_id, warehouse_id, variety, season, purchase_date,
      moisture_pct, opening_qty_qtl, quantity_qtl, bag_count, avg_cost_per_qtl, status, created_by
    ) VALUES (
      v_org_id, v_new_batch_no, v_batch.product_id, p_target_warehouse_id, v_batch.variety, v_batch.season,
      v_batch.purchase_date, v_batch.moisture_pct, p_quantity_qtl, p_quantity_qtl, COALESCE(p_bag_count, 0),
      v_batch.avg_cost_per_qtl, 'active', v_user_id
    ) RETURNING id INTO v_new_batch_id;

    INSERT INTO public.inventory_transactions (
      organization_id, batch_id, product_id, warehouse_id, txn_type, direction,
      quantity_qtl, bag_count, unit_cost, reference_type, reference_id, notes, txn_date, created_by
    ) VALUES
    (v_org_id, p_batch_id, v_batch.product_id, v_batch.warehouse_id, 'transfer_out', 'OUT',
      p_quantity_qtl, COALESCE(p_bag_count, 0), v_batch.avg_cost_per_qtl, 'stock_transfer', v_new_batch_id, p_notes, CURRENT_DATE, v_user_id),
    (v_org_id, v_new_batch_id, v_batch.product_id, p_target_warehouse_id, 'transfer_in', 'IN',
      p_quantity_qtl, COALESCE(p_bag_count, 0), v_batch.avg_cost_per_qtl, 'stock_transfer', p_batch_id, p_notes, CURRENT_DATE, v_user_id);

  ELSIF p_action = 'adjustment_in' THEN
    UPDATE public.inventory_batches
    SET quantity_qtl = quantity_qtl + p_quantity_qtl,
        bag_count = bag_count + COALESCE(p_bag_count, 0),
        status = 'active'
    WHERE id = p_batch_id;

    INSERT INTO public.inventory_transactions (
      organization_id, batch_id, product_id, warehouse_id, txn_type, direction,
      quantity_qtl, bag_count, unit_cost, reference_type, reference_id, notes, txn_date, created_by
    ) VALUES (
      v_org_id, p_batch_id, v_batch.product_id, v_batch.warehouse_id, 'adjustment', 'IN',
      p_quantity_qtl, COALESCE(p_bag_count, 0), v_batch.avg_cost_per_qtl, 'adjustment', p_batch_id, p_notes, CURRENT_DATE, v_user_id
    );

  ELSIF p_action = 'adjustment_out' THEN
    IF p_quantity_qtl > v_batch.quantity_qtl THEN
      RAISE EXCEPTION 'Cannot adjust below zero stock';
    END IF;
    UPDATE public.inventory_batches
    SET quantity_qtl = quantity_qtl - p_quantity_qtl,
        bag_count = GREATEST(0, bag_count - COALESCE(p_bag_count, 0)),
        status = CASE WHEN quantity_qtl - p_quantity_qtl = 0 THEN 'depleted' ELSE status END
    WHERE id = p_batch_id;

    INSERT INTO public.inventory_transactions (
      organization_id, batch_id, product_id, warehouse_id, txn_type, direction,
      quantity_qtl, bag_count, unit_cost, reference_type, reference_id, notes, txn_date, created_by
    ) VALUES (
      v_org_id, p_batch_id, v_batch.product_id, v_batch.warehouse_id, 'adjustment', 'OUT',
      p_quantity_qtl, COALESCE(p_bag_count, 0), v_batch.avg_cost_per_qtl, 'adjustment', p_batch_id, p_notes, CURRENT_DATE, v_user_id
    );

  ELSIF p_action = 'physical_audit' THEN
    v_diff := p_quantity_qtl - v_batch.quantity_qtl;
    UPDATE public.inventory_batches
    SET quantity_qtl = p_quantity_qtl,
        bag_count = COALESCE(p_bag_count, bag_count),
        status = CASE WHEN p_quantity_qtl = 0 THEN 'depleted' ELSE 'active' END
    WHERE id = p_batch_id;

    IF v_diff <> 0 THEN
      INSERT INTO public.inventory_transactions (
        organization_id, batch_id, product_id, warehouse_id, txn_type, direction,
        quantity_qtl, bag_count, unit_cost, reference_type, reference_id, notes, txn_date, created_by
      ) VALUES (
        v_org_id, p_batch_id, v_batch.product_id, v_batch.warehouse_id, 'physical_audit',
        CASE WHEN v_diff > 0 THEN 'IN' ELSE 'OUT' END,
        ABS(v_diff), 0, v_batch.avg_cost_per_qtl, 'physical_audit', p_batch_id,
        'Physical verification: ' || COALESCE(p_notes, ''), CURRENT_DATE, v_user_id
      );
    END IF;
  END IF;

  INSERT INTO public.audit_logs (organization_id, user_id, action, module, record_id, reason)
  VALUES (v_org_id, v_user_id, p_action, 'inventory', p_batch_id, p_notes);
END;
$$;

-- 6. RPC: Create Sales Invoice / Order / Challan (Atomic stock reduction + GST + accounting)
CREATE OR REPLACE FUNCTION public.rpc_create_sales_invoice(
  p_doc_type text,
  p_invoice_date date,
  p_customer_id uuid,
  p_gst_mode text,
  p_discount_amount numeric,
  p_transport_charges numeric,
  p_paid_amount numeric,
  p_payment_mode text,
  p_vehicle_no text,
  p_notes text,
  p_items jsonb -- [{product_id, inventory_batch_id, warehouse_id, variety, grade, input_unit, quantity_qtl, bag_count, rate_per_qtl, discount_amount, gst_rate}]
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := (SELECT auth.uid());
  v_org_id uuid := public.current_org_id();
  v_allow_neg boolean := false;
  v_sales_id uuid;
  v_invoice_no text;
  v_prefix text;
  v_cust record;
  v_item jsonb;
  v_batch record;
  v_qty numeric(14,3);
  v_bags int;
  v_rate numeric(12,2);
  v_item_disc numeric(12,2);
  v_gst_rate numeric(5,2);
  v_taxable numeric(14,2);
  v_gst_amt numeric(14,2);
  v_subtotal numeric(14,2) := 0;
  v_total_gst numeric(14,2) := 0;
  v_cgst numeric(14,2) := 0;
  v_sgst numeric(14,2) := 0;
  v_igst numeric(14,2) := 0;
  v_total numeric(14,2) := 0;
  v_balance numeric(14,2) := 0;
  v_je_lines jsonb;
  v_cash_acc_code text;
BEGIN
  IF v_user_id IS NULL OR v_org_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;
  IF NOT public.has_permission('sales', 'create') THEN
    RAISE EXCEPTION 'Permission denied: sales:create required';
  END IF;

  SELECT allow_negative_stock INTO v_allow_neg FROM public.application_settings WHERE organization_id = v_org_id;
  SELECT * INTO v_cust FROM public.customers WHERE id = p_customer_id AND organization_id = v_org_id FOR UPDATE;
  IF v_cust IS NULL THEN
    RAISE EXCEPTION 'Customer not found';
  END IF;

  v_prefix := CASE p_doc_type
    WHEN 'sales_order' THEN 'SO'
    WHEN 'delivery_challan' THEN 'DC'
    ELSE 'INV'
  END;
  v_invoice_no := public.next_doc_no(v_org_id, v_prefix, 'sales', 'invoice_no');

  INSERT INTO public.sales (
    organization_id, invoice_no, doc_type, invoice_date, customer_id, status, gst_mode,
    discount_amount, transport_charges, paid_amount, vehicle_no, notes, created_by
  ) VALUES (
    v_org_id, v_invoice_no, COALESCE(p_doc_type, 'tax_invoice'), COALESCE(p_invoice_date, CURRENT_DATE),
    p_customer_id, CASE WHEN p_doc_type = 'sales_order' THEN 'confirmed' ELSE 'completed' END,
    COALESCE(p_gst_mode, 'intra'), COALESCE(p_discount_amount, 0), COALESCE(p_transport_charges, 0),
    COALESCE(p_paid_amount, 0), p_vehicle_no, p_notes, v_user_id
  ) RETURNING id INTO v_sales_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := COALESCE((v_item->>'quantity_qtl')::numeric, 0);
    v_bags := COALESCE((v_item->>'bag_count')::int, 0);
    v_rate := COALESCE((v_item->>'rate_per_qtl')::numeric, 0);
    v_item_disc := COALESCE((v_item->>'discount_amount')::numeric, 0);
    v_gst_rate := CASE WHEN COALESCE(p_gst_mode, 'intra') = 'exempt' THEN 0 ELSE COALESCE((v_item->>'gst_rate')::numeric, 0) END;

    IF v_qty <= 0 THEN
      RAISE EXCEPTION 'Quantity must be positive';
    END IF;

    v_taxable := GREATEST(0, ROUND((v_qty * v_rate) - v_item_disc, 2));
    v_gst_amt := ROUND(v_taxable * (v_gst_rate / 100.0), 2);
    v_subtotal := v_subtotal + v_taxable;
    v_total_gst := v_total_gst + v_gst_amt;

    -- Deduct inventory for tax_invoice and delivery_challan
    IF COALESCE(p_doc_type, 'tax_invoice') <> 'sales_order' AND NULLIF(v_item->>'inventory_batch_id', '') IS NOT NULL THEN
      SELECT * INTO v_batch FROM public.inventory_batches
      WHERE id = (v_item->>'inventory_batch_id')::uuid AND organization_id = v_org_id FOR UPDATE;
      IF v_batch IS NULL THEN
        RAISE EXCEPTION 'Selected stock batch not found';
      END IF;
      IF NOT COALESCE(v_allow_neg, false) AND v_batch.quantity_qtl < v_qty THEN
        RAISE EXCEPTION 'Insufficient stock in batch % (Available: % qtl, Requested: % qtl)',
          v_batch.batch_no, v_batch.quantity_qtl, v_qty;
      END IF;

      UPDATE public.inventory_batches
      SET quantity_qtl = GREATEST(0, quantity_qtl - v_qty),
          bag_count = GREATEST(0, bag_count - v_bags),
          status = CASE WHEN quantity_qtl - v_qty <= 0 THEN 'depleted' ELSE status END
      WHERE id = v_batch.id;

      INSERT INTO public.inventory_transactions (
        organization_id, batch_id, product_id, warehouse_id, txn_type, direction,
        quantity_qtl, bag_count, unit_cost, reference_type, reference_id, notes, txn_date, created_by
      ) VALUES (
        v_org_id, v_batch.id, (v_item->>'product_id')::uuid, v_batch.warehouse_id, 'sale', 'OUT',
        v_qty, v_bags, v_batch.avg_cost_per_qtl, 'sales', v_sales_id,
        'Sold via ' || v_invoice_no || ' to ' || v_cust.name, COALESCE(p_invoice_date, CURRENT_DATE), v_user_id
      );
    END IF;

    INSERT INTO public.sales_items (
      organization_id, sales_id, product_id, inventory_batch_id, warehouse_id,
      variety, grade, input_unit, quantity_qtl, bag_count, rate_per_qtl,
      discount_amount, gst_rate, gst_amount, line_total
    ) VALUES (
      v_org_id, v_sales_id, (v_item->>'product_id')::uuid,
      NULLIF(v_item->>'inventory_batch_id', '')::uuid,
      NULLIF(v_item->>'warehouse_id', '')::uuid,
      v_item->>'variety', v_item->>'grade', COALESCE(v_item->>'input_unit', 'quintal'),
      v_qty, v_bags, v_rate, v_item_disc, v_gst_rate, v_gst_amt, v_taxable + v_gst_amt
    );
  END LOOP;

  IF COALESCE(p_gst_mode, 'intra') = 'intra' THEN
    v_cgst := ROUND(v_total_gst / 2.0, 2);
    v_sgst := v_total_gst - v_cgst;
  ELSIF COALESCE(p_gst_mode, 'intra') = 'inter' THEN
    v_igst := v_total_gst;
  END IF;

  v_total := GREATEST(0, ROUND(v_subtotal - COALESCE(p_discount_amount, 0) + v_total_gst + COALESCE(p_transport_charges, 0), 2));
  IF COALESCE(p_paid_amount, 0) > v_total THEN
    RAISE EXCEPTION 'Paid amount cannot exceed invoice total';
  END IF;
  v_balance := ROUND(v_total - COALESCE(p_paid_amount, 0), 2);

  UPDATE public.sales
  SET subtotal = v_subtotal,
      cgst_amount = v_cgst,
      sgst_amount = v_sgst,
      igst_amount = v_igst,
      total_amount = v_total,
      balance_amount = v_balance
  WHERE id = v_sales_id;

  IF COALESCE(p_doc_type, 'tax_invoice') = 'tax_invoice' THEN
    UPDATE public.customers
    SET total_sales = total_sales + v_total,
        total_received = total_received + COALESCE(p_paid_amount, 0),
        outstanding_balance = outstanding_balance + v_balance
    WHERE id = p_customer_id;

    v_je_lines := jsonb_build_array(
      jsonb_build_object('account_code', '1100', 'party_type', 'customer', 'party_id', p_customer_id, 'debit', v_total, 'credit', 0, 'narration', 'Receivable ' || v_invoice_no),
      jsonb_build_object('account_code', '4010', 'debit', 0, 'credit', v_total - v_total_gst, 'narration', 'Sales Revenue ' || v_invoice_no)
    );
    IF v_total_gst > 0 THEN
      v_je_lines := v_je_lines || jsonb_build_array(
        jsonb_build_object('account_code', '2050', 'debit', 0, 'credit', v_total_gst, 'narration', 'GST Output ' || v_invoice_no)
      );
    END IF;
    IF COALESCE(p_paid_amount, 0) > 0 THEN
      v_cash_acc_code := CASE WHEN COALESCE(p_payment_mode, 'bank') = 'cash' THEN '1010' ELSE '1020' END;
      v_je_lines := v_je_lines || jsonb_build_array(
        jsonb_build_object('account_code', v_cash_acc_code, 'debit', p_paid_amount, 'credit', 0, 'narration', 'Receipt ' || v_invoice_no),
        jsonb_build_object('account_code', '1100', 'party_type', 'customer', 'party_id', p_customer_id, 'debit', 0, 'credit', p_paid_amount, 'narration', 'Settled ' || v_invoice_no)
      );
      INSERT INTO public.receipts (
        organization_id, voucher_no, receipt_date, party_type, party_id, party_name,
        payment_mode, account_id, amount, reference_no, notes, created_by
      )
      SELECT v_org_id, public.next_doc_no(v_org_id, 'RCT', 'receipts', 'voucher_no'),
             COALESCE(p_invoice_date, CURRENT_DATE), 'customer', p_customer_id, v_cust.name,
             COALESCE(p_payment_mode, 'bank'), a.id, p_paid_amount, v_invoice_no,
             'Receipt on invoice ' || v_invoice_no, v_user_id
      FROM public.accounts a WHERE a.organization_id = v_org_id AND a.code = v_cash_acc_code;
    END IF;

    PERFORM public.internal_post_journal(
      v_org_id, v_user_id, COALESCE(p_invoice_date, CURRENT_DATE), 'sales',
      'Sales Invoice ' || v_invoice_no || ' - ' || v_cust.name,
      'sales', v_sales_id, v_je_lines
    );
  END IF;

  INSERT INTO public.audit_logs (organization_id, user_id, action, module, record_id, new_values)
  VALUES (v_org_id, v_user_id, 'create', 'sales', v_sales_id,
    jsonb_build_object('invoice_no', v_invoice_no, 'total', v_total));

  RETURN v_sales_id;
END;
$$;

-- 7. RPC: Cancel Sales Invoice (Restores stock & reverses customer receivable + accounting)
CREATE OR REPLACE FUNCTION public.rpc_cancel_sales_invoice(p_sales_id uuid, p_reason text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := (SELECT auth.uid());
  v_org_id uuid := public.current_org_id();
  v_sale record;
  v_item record;
  v_je_lines jsonb;
  v_gst_total numeric(14,2);
BEGIN
  IF v_user_id IS NULL OR v_org_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;
  IF NOT (public.has_permission('sales', 'approve') OR public.has_permission('sales', 'delete')) THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;

  SELECT * INTO v_sale FROM public.sales WHERE id = p_sales_id AND organization_id = v_org_id FOR UPDATE;
  IF v_sale IS NULL THEN RAISE EXCEPTION 'Sales record not found'; END IF;
  IF v_sale.status = 'cancelled' THEN RAISE EXCEPTION 'Already cancelled'; END IF;

  IF v_sale.doc_type <> 'sales_order' THEN
    FOR v_item IN SELECT * FROM public.sales_items WHERE sales_id = p_sales_id
    LOOP
      IF v_item.inventory_batch_id IS NOT NULL THEN
        UPDATE public.inventory_batches
        SET quantity_qtl = quantity_qtl + v_item.quantity_qtl,
            bag_count = bag_count + v_item.bag_count,
            status = 'active'
        WHERE id = v_item.inventory_batch_id;

        INSERT INTO public.inventory_transactions (
          organization_id, batch_id, product_id, warehouse_id, txn_type, direction,
          quantity_qtl, bag_count, unit_cost, reference_type, reference_id, notes, txn_date, created_by
        ) VALUES (
          v_org_id, v_item.inventory_batch_id, v_item.product_id, v_item.warehouse_id, 'sale_reversal', 'IN',
          v_item.quantity_qtl, v_item.bag_count, v_item.rate_per_qtl, 'sales_cancel', p_sales_id,
          'Cancelled ' || v_sale.invoice_no || ': ' || COALESCE(p_reason, ''), CURRENT_DATE, v_user_id
        );
      END IF;
    END LOOP;
  END IF;

  UPDATE public.sales SET status = 'cancelled', cancelled_reason = p_reason WHERE id = p_sales_id;

  IF v_sale.doc_type = 'tax_invoice' THEN
    UPDATE public.customers
    SET total_sales = GREATEST(0, total_sales - v_sale.total_amount),
        total_received = GREATEST(0, total_received - v_sale.paid_amount),
        outstanding_balance = outstanding_balance - v_sale.balance_amount
    WHERE id = v_sale.customer_id;

    v_gst_total := v_sale.cgst_amount + v_sale.sgst_amount + v_sale.igst_amount;
    v_je_lines := jsonb_build_array(
      jsonb_build_object('account_code', '4010', 'debit', v_sale.total_amount - v_gst_total, 'credit', 0, 'narration', 'Sales reversal ' || v_sale.invoice_no),
      jsonb_build_object('account_code', '1100', 'party_type', 'customer', 'party_id', v_sale.customer_id, 'debit', 0, 'credit', v_sale.total_amount, 'narration', 'Reversal ' || v_sale.invoice_no)
    );
    IF v_gst_total > 0 THEN
      v_je_lines := v_je_lines || jsonb_build_array(
        jsonb_build_object('account_code', '2050', 'debit', v_gst_total, 'credit', 0, 'narration', 'GST Reversal ' || v_sale.invoice_no)
      );
    END IF;
    PERFORM public.internal_post_journal(
      v_org_id, v_user_id, CURRENT_DATE, 'reversal',
      'Sales Cancellation ' || v_sale.invoice_no, 'sales_cancel', p_sales_id, v_je_lines
    );
  END IF;

  INSERT INTO public.audit_logs (organization_id, user_id, action, module, record_id, reason)
  VALUES (v_org_id, v_user_id, 'cancel', 'sales', p_sales_id, p_reason);
END;
$$;

-- 8. RPC: Create Sales Return / Credit Note
CREATE OR REPLACE FUNCTION public.rpc_create_sales_return(
  p_sales_id uuid,
  p_product_id uuid,
  p_warehouse_id uuid,
  p_return_date date,
  p_quantity_qtl numeric,
  p_bag_count int,
  p_subtotal numeric,
  p_gst_amount numeric,
  p_reason text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := (SELECT auth.uid());
  v_org_id uuid := public.current_org_id();
  v_sale record;
  v_cn_no text;
  v_ret_id uuid;
  v_total_credit numeric(14,2);
  v_batch_no text;
  v_batch_id uuid;
  v_je_lines jsonb;
BEGIN
  IF v_user_id IS NULL OR v_org_id IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF NOT public.has_permission('sales', 'create') THEN RAISE EXCEPTION 'Permission denied'; END IF;

  SELECT * INTO v_sale FROM public.sales WHERE id = p_sales_id AND organization_id = v_org_id FOR UPDATE;
  IF v_sale IS NULL THEN RAISE EXCEPTION 'Original invoice not found'; END IF;

  v_total_credit := ROUND(p_subtotal + COALESCE(p_gst_amount, 0), 2);
  v_cn_no := public.next_doc_no(v_org_id, 'CN', 'sales_returns', 'credit_note_no');

  INSERT INTO public.sales_returns (
    organization_id, credit_note_no, sales_id, customer_id, product_id, warehouse_id,
    return_date, quantity_qtl, bag_count, subtotal, gst_amount, total_credit, reason, status, created_by
  ) VALUES (
    v_org_id, v_cn_no, p_sales_id, v_sale.customer_id, p_product_id, p_warehouse_id,
    COALESCE(p_return_date, CURRENT_DATE), p_quantity_qtl, COALESCE(p_bag_count, 0),
    p_subtotal, COALESCE(p_gst_amount, 0), v_total_credit, p_reason, 'approved', v_user_id
  ) RETURNING id INTO v_ret_id;

  v_batch_no := public.next_doc_no(v_org_id, 'RET', 'inventory_batches', 'batch_no');
  INSERT INTO public.inventory_batches (
    organization_id, batch_no, product_id, warehouse_id, variety, season, purchase_date,
    opening_qty_qtl, quantity_qtl, bag_count, avg_cost_per_qtl, status, created_by
  ) VALUES (
    v_org_id, v_batch_no, p_product_id, p_warehouse_id, 'Returned Stock', 'General', COALESCE(p_return_date, CURRENT_DATE),
    p_quantity_qtl, p_quantity_qtl, COALESCE(p_bag_count, 0), ROUND(p_subtotal / p_quantity_qtl, 2), 'active', v_user_id
  ) RETURNING id INTO v_batch_id;

  INSERT INTO public.inventory_transactions (
    organization_id, batch_id, product_id, warehouse_id, txn_type, direction,
    quantity_qtl, bag_count, unit_cost, reference_type, reference_id, notes, txn_date, created_by
  ) VALUES (
    v_org_id, v_batch_id, p_product_id, p_warehouse_id, 'sale_return', 'IN',
    p_quantity_qtl, COALESCE(p_bag_count, 0), ROUND(p_subtotal / p_quantity_qtl, 2), 'sales_return', v_ret_id,
    'Credit Note ' || v_cn_no || ': ' || p_reason, COALESCE(p_return_date, CURRENT_DATE), v_user_id
  );

  UPDATE public.customers
  SET outstanding_balance = outstanding_balance - v_total_credit
  WHERE id = v_sale.customer_id;

  v_je_lines := jsonb_build_array(
    jsonb_build_object('account_code', '4010', 'debit', p_subtotal, 'credit', 0, 'narration', 'Sales Return ' || v_cn_no),
    jsonb_build_object('account_code', '1100', 'party_type', 'customer', 'party_id', v_sale.customer_id, 'debit', 0, 'credit', v_total_credit, 'narration', 'Credit Note ' || v_cn_no)
  );
  IF COALESCE(p_gst_amount, 0) > 0 THEN
    v_je_lines := v_je_lines || jsonb_build_array(
      jsonb_build_object('account_code', '2050', 'debit', p_gst_amount, 'credit', 0, 'narration', 'GST Return ' || v_cn_no)
    );
  END IF;

  PERFORM public.internal_post_journal(
    v_org_id, v_user_id, COALESCE(p_return_date, CURRENT_DATE), 'reversal',
    'Sales Return ' || v_cn_no, 'sales_return', v_ret_id, v_je_lines
  );

  RETURN v_ret_id;
END;
$$;

-- 9. RPC: Record Payment (Farmer, Supplier, Employee)
CREATE OR REPLACE FUNCTION public.rpc_record_payment(
  p_payment_date date,
  p_party_type text,
  p_party_id uuid,
  p_payment_mode text,
  p_account_id uuid,
  p_amount numeric,
  p_reference_no text,
  p_notes text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := (SELECT auth.uid());
  v_org_id uuid := public.current_org_id();
  v_voucher_no text;
  v_pay_id uuid;
  v_party_name text;
  v_debit_acc_code text;
  v_je_id uuid;
BEGIN
  IF v_user_id IS NULL OR v_org_id IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF NOT public.has_permission('accounting', 'create') THEN RAISE EXCEPTION 'Permission denied'; END IF;
  IF p_amount <= 0 THEN RAISE EXCEPTION 'Payment amount must be positive'; END IF;

  IF p_party_type = 'farmer' THEN
    SELECT name INTO v_party_name FROM public.farmers WHERE id = p_party_id AND organization_id = v_org_id FOR UPDATE;
    UPDATE public.farmers SET total_paid = total_paid + p_amount, outstanding_balance = outstanding_balance - p_amount WHERE id = p_party_id;
    v_debit_acc_code := '2010';
  ELSIF p_party_type = 'supplier' THEN
    SELECT name INTO v_party_name FROM public.suppliers WHERE id = p_party_id AND organization_id = v_org_id FOR UPDATE;
    UPDATE public.suppliers SET total_paid = total_paid + p_amount, outstanding_balance = outstanding_balance - p_amount WHERE id = p_party_id;
    v_debit_acc_code := '2020';
  ELSIF p_party_type = 'employee' THEN
    SELECT name INTO v_party_name FROM public.employees WHERE id = p_party_id AND organization_id = v_org_id FOR UPDATE;
    UPDATE public.employees SET total_paid = total_paid + p_amount, advance_balance = advance_balance + p_amount WHERE id = p_party_id;
    v_debit_acc_code := '5210';
  ELSE
    v_party_name := COALESCE(p_notes, 'General Payment');
    v_debit_acc_code := '5290';
  END IF;

  IF v_party_name IS NULL THEN RAISE EXCEPTION 'Party not found'; END IF;

  v_voucher_no := public.next_doc_no(v_org_id, 'PAY', 'payments', 'voucher_no');

  INSERT INTO public.payments (
    organization_id, voucher_no, payment_date, party_type, party_id, party_name,
    payment_mode, account_id, amount, reference_no, notes, created_by
  ) VALUES (
    v_org_id, v_voucher_no, COALESCE(p_payment_date, CURRENT_DATE), p_party_type, p_party_id, v_party_name,
    p_payment_mode, p_account_id, p_amount, p_reference_no, p_notes, v_user_id
  ) RETURNING id INTO v_pay_id;

  v_je_id := public.internal_post_journal(
    v_org_id, v_user_id, COALESCE(p_payment_date, CURRENT_DATE), 'payment',
    'Payment ' || v_voucher_no || ' to ' || v_party_name, 'payment', v_pay_id,
    jsonb_build_array(
      jsonb_build_object('account_code', v_debit_acc_code, 'party_type', CASE WHEN p_party_type <> 'expense' THEN p_party_type ELSE NULL END, 'party_id', p_party_id, 'debit', p_amount, 'credit', 0, 'narration', v_voucher_no),
      jsonb_build_object('account_id', p_account_id, 'debit', 0, 'credit', p_amount, 'narration', 'Paid via ' || p_payment_mode)
    )
  );

  UPDATE public.payments SET journal_entry_id = v_je_id WHERE id = v_pay_id;
  RETURN v_pay_id;
END;
$$;

-- 10. RPC: Record Customer Receipt
CREATE OR REPLACE FUNCTION public.rpc_record_receipt(
  p_receipt_date date,
  p_customer_id uuid,
  p_payment_mode text,
  p_account_id uuid,
  p_amount numeric,
  p_reference_no text,
  p_notes text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := (SELECT auth.uid());
  v_org_id uuid := public.current_org_id();
  v_voucher_no text;
  v_rct_id uuid;
  v_cust_name text;
  v_je_id uuid;
BEGIN
  IF v_user_id IS NULL OR v_org_id IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF NOT public.has_permission('accounting', 'create') THEN RAISE EXCEPTION 'Permission denied'; END IF;
  IF p_amount <= 0 THEN RAISE EXCEPTION 'Receipt amount must be positive'; END IF;

  SELECT name INTO v_cust_name FROM public.customers WHERE id = p_customer_id AND organization_id = v_org_id FOR UPDATE;
  IF v_cust_name IS NULL THEN RAISE EXCEPTION 'Customer not found'; END IF;

  UPDATE public.customers
  SET total_received = total_received + p_amount,
      outstanding_balance = outstanding_balance - p_amount
  WHERE id = p_customer_id;

  v_voucher_no := public.next_doc_no(v_org_id, 'RCT', 'receipts', 'voucher_no');
  INSERT INTO public.receipts (
    organization_id, voucher_no, receipt_date, party_type, party_id, party_name,
    payment_mode, account_id, amount, reference_no, notes, created_by
  ) VALUES (
    v_org_id, v_voucher_no, COALESCE(p_receipt_date, CURRENT_DATE), 'customer', p_customer_id, v_cust_name,
    p_payment_mode, p_account_id, p_amount, p_reference_no, p_notes, v_user_id
  ) RETURNING id INTO v_rct_id;

  v_je_id := public.internal_post_journal(
    v_org_id, v_user_id, COALESCE(p_receipt_date, CURRENT_DATE), 'receipt',
    'Receipt ' || v_voucher_no || ' from ' || v_cust_name, 'receipt', v_rct_id,
    jsonb_build_array(
      jsonb_build_object('account_id', p_account_id, 'debit', p_amount, 'credit', 0, 'narration', 'Received via ' || p_payment_mode),
      jsonb_build_object('account_code', '1100', 'party_type', 'customer', 'party_id', p_customer_id, 'debit', 0, 'credit', p_amount, 'narration', v_voucher_no)
    )
  );

  UPDATE public.receipts SET journal_entry_id = v_je_id WHERE id = v_rct_id;
  RETURN v_rct_id;
END;
$$;

-- 11. RPC: Approve / Pay Expense
CREATE OR REPLACE FUNCTION public.rpc_approve_expense(p_expense_id uuid, p_status text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := (SELECT auth.uid());
  v_org_id uuid := public.current_org_id();
  v_exp record;
  v_credit_acc_id uuid;
BEGIN
  IF v_user_id IS NULL OR v_org_id IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF NOT public.has_permission('expenses', 'approve') THEN RAISE EXCEPTION 'Permission denied'; END IF;

  SELECT * INTO v_exp FROM public.expenses WHERE id = p_expense_id AND organization_id = v_org_id FOR UPDATE;
  IF v_exp IS NULL THEN RAISE EXCEPTION 'Expense not found'; END IF;

  UPDATE public.expenses
  SET approval_status = p_status,
      approved_by = v_user_id,
      approved_at = now()
  WHERE id = p_expense_id;

  IF p_status IN ('approved', 'paid') AND v_exp.approval_status = 'pending' THEN
    IF v_exp.account_id IS NOT NULL THEN
      v_credit_acc_id := v_exp.account_id;
    ELSE
      SELECT id INTO v_credit_acc_id FROM public.accounts
      WHERE organization_id = v_org_id AND code = CASE WHEN v_exp.payment_mode = 'cash' THEN '1010' ELSE '1020' END;
    END IF;

    PERFORM public.internal_post_journal(
      v_org_id, v_user_id, v_exp.expense_date, 'expense',
      'Expense ' || v_exp.expense_no || ' (' || v_exp.category || ')', 'expense', p_expense_id,
      jsonb_build_array(
        jsonb_build_object('account_code', '5290', 'debit', v_exp.amount, 'credit', 0, 'narration', v_exp.description),
        jsonb_build_object('account_id', v_credit_acc_id, 'debit', 0, 'credit', v_exp.amount, 'narration', v_exp.expense_no)
      )
    );
  END IF;

  INSERT INTO public.audit_logs (organization_id, user_id, action, module, record_id, new_values)
  VALUES (v_org_id, v_user_id, p_status, 'expenses', p_expense_id, jsonb_build_object('expense_no', v_exp.expense_no));
END;
$$;

-- 12. RPC: Create Manual Journal or Contra Voucher
CREATE OR REPLACE FUNCTION public.rpc_create_manual_journal(
  p_entry_date date,
  p_voucher_type text,
  p_description text,
  p_lines jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := (SELECT auth.uid());
  v_org_id uuid := public.current_org_id();
BEGIN
  IF v_user_id IS NULL OR v_org_id IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF NOT public.has_permission('accounting', 'create') THEN RAISE EXCEPTION 'Permission denied'; END IF;
  RETURN public.internal_post_journal(v_org_id, v_user_id, p_entry_date, p_voucher_type, p_description, 'manual', NULL, p_lines);
END;
$$;

-- 13. RPC: Record Non-Paddy Supplier Purchase
CREATE OR REPLACE FUNCTION public.rpc_create_supplier_purchase(
  p_purchase_date date,
  p_supplier_id uuid,
  p_item_category text,
  p_description text,
  p_quantity numeric,
  p_unit text,
  p_unit_rate numeric,
  p_gst_amount numeric,
  p_paid_amount numeric,
  p_payment_mode text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := (SELECT auth.uid());
  v_org_id uuid := public.current_org_id();
  v_po_no text;
  v_id uuid;
  v_total numeric(14,2);
  v_bal numeric(14,2);
  v_sup_name text;
  v_je_lines jsonb;
  v_cash_acc_code text;
BEGIN
  IF v_user_id IS NULL OR v_org_id IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF NOT public.has_permission('suppliers', 'create') THEN RAISE EXCEPTION 'Permission denied'; END IF;

  SELECT name INTO v_sup_name FROM public.suppliers WHERE id = p_supplier_id AND organization_id = v_org_id FOR UPDATE;
  IF v_sup_name IS NULL THEN RAISE EXCEPTION 'Supplier not found'; END IF;

  v_total := ROUND((p_quantity * p_unit_rate) + COALESCE(p_gst_amount, 0), 2);
  v_bal := ROUND(v_total - COALESCE(p_paid_amount, 0), 2);
  v_po_no := public.next_doc_no(v_org_id, 'PO', 'supplier_purchases', 'po_no');

  INSERT INTO public.supplier_purchases (
    organization_id, po_no, grn_no, purchase_date, supplier_id, item_category, description,
    quantity, unit, unit_rate, gst_amount, total_amount, paid_amount, balance_amount, status, created_by
  ) VALUES (
    v_org_id, v_po_no, replace(v_po_no, 'PO-', 'GRN-'), COALESCE(p_purchase_date, CURRENT_DATE), p_supplier_id,
    p_item_category, p_description, p_quantity, p_unit, p_unit_rate, COALESCE(p_gst_amount, 0),
    v_total, COALESCE(p_paid_amount, 0), v_bal, 'received', v_user_id
  ) RETURNING id INTO v_id;

  UPDATE public.suppliers
  SET total_purchased = total_purchased + v_total,
      total_paid = total_paid + COALESCE(p_paid_amount, 0),
      outstanding_balance = outstanding_balance + v_bal
  WHERE id = p_supplier_id;

  v_je_lines := jsonb_build_array(
    jsonb_build_object('account_code', '5020', 'debit', v_total, 'credit', 0, 'narration', p_description),
    jsonb_build_object('account_code', '2020', 'party_type', 'supplier', 'party_id', p_supplier_id, 'debit', 0, 'credit', v_total, 'narration', v_po_no)
  );
  IF COALESCE(p_paid_amount, 0) > 0 THEN
    v_cash_acc_code := CASE WHEN COALESCE(p_payment_mode, 'bank') = 'cash' THEN '1010' ELSE '1020' END;
    v_je_lines := v_je_lines || jsonb_build_array(
      jsonb_build_object('account_code', '2020', 'party_type', 'supplier', 'party_id', p_supplier_id, 'debit', p_paid_amount, 'credit', 0, 'narration', 'Paid ' || v_po_no),
      jsonb_build_object('account_code', v_cash_acc_code, 'debit', 0, 'credit', p_paid_amount, 'narration', v_po_no)
    );
  END IF;

  PERFORM public.internal_post_journal(
    v_org_id, v_user_id, COALESCE(p_purchase_date, CURRENT_DATE), 'procurement',
    'Supplier Purchase ' || v_po_no || ' - ' || v_sup_name, 'supplier_purchase', v_id, v_je_lines
  );

  RETURN v_id;
END;
$$;

-- 14. RPC: Executive Dashboard Summary (KPIs + Charts)
CREATE OR REPLACE FUNCTION public.rpc_get_dashboard_summary(p_start_date date, p_end_date date)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_org_id uuid := public.current_org_id();
  v_paddy_purchased_qtl numeric := 0;
  v_total_purchases_amt numeric := 0;
  v_paddy_stock_qtl numeric := 0;
  v_rice_produced_qtl numeric := 0;
  v_rice_stock_qtl numeric := 0;
  v_broken_stock_qtl numeric := 0;
  v_bran_stock_qtl numeric := 0;
  v_husk_stock_qtl numeric := 0;
  v_total_sales_amt numeric := 0;
  v_farmer_outstanding numeric := 0;
  v_customer_outstanding numeric := 0;
  v_daily_production_qtl numeric := 0;
  v_monthly_revenue numeric := 0;
  v_monthly_expenses numeric := 0;
  v_period_expenses numeric := 0;
  v_gross_profit numeric := 0;
  v_net_profit numeric := 0;
  v_trend jsonb;
  v_stock_breakdown jsonb;
  v_recovery_avg jsonb;
  v_low_stock jsonb;
BEGIN
  IF (SELECT auth.uid()) IS NULL OR v_org_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  -- Period KPIs
  SELECT COALESCE(SUM(total_net_qtl), 0), COALESCE(SUM(final_payable), 0)
  INTO v_paddy_purchased_qtl, v_total_purchases_amt
  FROM public.paddy_purchases
  WHERE organization_id = v_org_id AND status = 'completed'
    AND purchase_date BETWEEN p_start_date AND p_end_date;

  SELECT COALESCE(SUM(total_output_qtl), 0)
  INTO v_rice_produced_qtl
  FROM public.production_batches
  WHERE organization_id = v_org_id AND status = 'completed'
    AND production_date BETWEEN p_start_date AND p_end_date;

  SELECT COALESCE(SUM(total_output_qtl), 0)
  INTO v_daily_production_qtl
  FROM public.production_batches
  WHERE organization_id = v_org_id AND status = 'completed'
    AND production_date = CURRENT_DATE;

  SELECT COALESCE(SUM(total_amount), 0)
  INTO v_total_sales_amt
  FROM public.sales
  WHERE organization_id = v_org_id AND status <> 'cancelled' AND doc_type = 'tax_invoice'
    AND invoice_date BETWEEN p_start_date AND p_end_date;

  SELECT COALESCE(SUM(amount), 0)
  INTO v_period_expenses
  FROM public.expenses
  WHERE organization_id = v_org_id AND approval_status IN ('approved', 'paid')
    AND expense_date BETWEEN p_start_date AND p_end_date;

  -- Current Month Revenue & Expenses
  SELECT COALESCE(SUM(total_amount), 0) INTO v_monthly_revenue
  FROM public.sales
  WHERE organization_id = v_org_id AND status <> 'cancelled' AND doc_type = 'tax_invoice'
    AND date_trunc('month', invoice_date) = date_trunc('month', CURRENT_DATE);

  SELECT COALESCE(SUM(amount), 0) INTO v_monthly_expenses
  FROM public.expenses
  WHERE organization_id = v_org_id AND approval_status IN ('approved', 'paid')
    AND date_trunc('month', expense_date) = date_trunc('month', CURRENT_DATE);

  -- Live Stock Snapshot
  SELECT
    COALESCE(SUM(CASE WHEN pc.kind = 'paddy' THEN ib.quantity_qtl ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN pc.kind = 'finished_rice' THEN ib.quantity_qtl ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN p.sku ILIKE '%BRK%' OR p.name ILIKE '%Broken%' THEN ib.quantity_qtl ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN p.sku ILIKE '%BRN%' OR p.name ILIKE '%Bran%' THEN ib.quantity_qtl ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN p.sku ILIKE '%HSK%' OR p.name ILIKE '%Husk%' THEN ib.quantity_qtl ELSE 0 END), 0)
  INTO v_paddy_stock_qtl, v_rice_stock_qtl, v_broken_stock_qtl, v_bran_stock_qtl, v_husk_stock_qtl
  FROM public.inventory_batches ib
  JOIN public.products p ON p.id = ib.product_id
  JOIN public.product_categories pc ON pc.id = p.category_id
  WHERE ib.organization_id = v_org_id AND ib.status = 'active';

  -- Outstanding Balances
  SELECT COALESCE(SUM(outstanding_balance), 0) INTO v_farmer_outstanding FROM public.farmers WHERE organization_id = v_org_id;
  SELECT COALESCE(SUM(outstanding_balance), 0) INTO v_customer_outstanding FROM public.customers WHERE organization_id = v_org_id;

  -- Gross Profit = Sales - Purchases (or COGS approximation) + Closing Stock Value delta; simple operational Gross & Net
  v_gross_profit := ROUND(v_total_sales_amt - (v_total_purchases_amt * 0.85), 2);
  v_net_profit := ROUND(v_gross_profit - v_period_expenses, 2);

  -- Monthly Trend (Last 6 months)
  SELECT COALESCE(jsonb_agg(row_to_json(t) ORDER BY t.month_key), '[]'::jsonb)
  INTO v_trend
  FROM (
    SELECT
      to_char(m.month_dt, 'YYYY-MM') AS month_key,
      to_char(m.month_dt, 'Mon YY') AS label,
      COALESCE((SELECT SUM(s.total_amount) FROM public.sales s WHERE s.organization_id = v_org_id AND s.status <> 'cancelled' AND s.doc_type = 'tax_invoice' AND date_trunc('month', s.invoice_date) = m.month_dt), 0) AS sales,
      COALESCE((SELECT SUM(pp.final_payable) FROM public.paddy_purchases pp WHERE pp.organization_id = v_org_id AND pp.status = 'completed' AND date_trunc('month', pp.purchase_date) = m.month_dt), 0) AS purchases,
      COALESCE((SELECT SUM(pb.total_output_qtl) FROM public.production_batches pb WHERE pb.organization_id = v_org_id AND pb.status = 'completed' AND date_trunc('month', pb.production_date) = m.month_dt), 0) AS production_qtl,
      COALESCE((SELECT SUM(ex.amount) FROM public.expenses ex WHERE ex.organization_id = v_org_id AND ex.approval_status IN ('approved', 'paid') AND date_trunc('month', ex.expense_date) = m.month_dt), 0) AS expenses
    FROM generate_series(
      date_trunc('month', CURRENT_DATE) - interval '5 months',
      date_trunc('month', CURRENT_DATE),
      interval '1 month'
    ) AS m(month_dt)
  ) t;

  -- Stock by Warehouse & Category
  SELECT COALESCE(jsonb_agg(row_to_json(sb)), '[]'::jsonb)
  INTO v_stock_breakdown
  FROM (
    SELECT p.name AS product_name, pc.kind, SUM(ib.quantity_qtl) AS quantity_qtl, SUM(ib.quantity_qtl * ib.avg_cost_per_qtl) AS valuation
    FROM public.inventory_batches ib
    JOIN public.products p ON p.id = ib.product_id
    JOIN public.product_categories pc ON pc.id = p.category_id
    WHERE ib.organization_id = v_org_id AND ib.status = 'active' AND ib.quantity_qtl > 0
    GROUP BY p.name, pc.kind
    ORDER BY SUM(ib.quantity_qtl) DESC
    LIMIT 8
  ) sb;

  -- Average Recovery Metrics
  SELECT jsonb_build_object(
    'rice_pct', COALESCE(ROUND(AVG(rice_recovery_pct), 2), 65),
    'broken_pct', COALESCE(ROUND(AVG(broken_pct), 2), 8),
    'bran_pct', COALESCE(ROUND(AVG(bran_pct), 2), 5),
    'husk_pct', COALESCE(ROUND(AVG(husk_pct), 2), 20),
    'loss_pct', COALESCE(ROUND(AVG(loss_pct), 2), 2)
  ) INTO v_recovery_avg
  FROM public.production_batches
  WHERE organization_id = v_org_id AND status = 'completed';

  -- Low Stock Alerts
  SELECT COALESCE(jsonb_agg(row_to_json(ls)), '[]'::jsonb)
  INTO v_low_stock
  FROM (
    SELECT p.id, p.name, p.sku, p.low_stock_threshold_qtl, COALESCE(SUM(ib.quantity_qtl), 0) AS current_qtl
    FROM public.products p
    LEFT JOIN public.inventory_batches ib ON ib.product_id = p.id AND ib.status = 'active'
    WHERE p.organization_id = v_org_id AND p.is_active = true
    GROUP BY p.id, p.name, p.sku, p.low_stock_threshold_qtl
    HAVING COALESCE(SUM(ib.quantity_qtl), 0) < p.low_stock_threshold_qtl
    LIMIT 6
  ) ls;

  RETURN jsonb_build_object(
    'kpis', jsonb_build_object(
      'paddy_purchased_qtl', v_paddy_purchased_qtl,
      'total_purchases_amt', v_total_purchases_amt,
      'paddy_stock_qtl', v_paddy_stock_qtl,
      'rice_produced_qtl', v_rice_produced_qtl,
      'rice_stock_qtl', v_rice_stock_qtl,
      'broken_stock_qtl', v_broken_stock_qtl,
      'bran_stock_qtl', v_bran_stock_qtl,
      'husk_stock_qtl', v_husk_stock_qtl,
      'total_sales_amt', v_total_sales_amt,
      'farmer_outstanding', v_farmer_outstanding,
      'customer_outstanding', v_customer_outstanding,
      'daily_production_qtl', v_daily_production_qtl,
      'monthly_revenue', v_monthly_revenue,
      'monthly_expenses', v_monthly_expenses,
      'gross_profit', v_gross_profit,
      'net_profit', v_net_profit
    ),
    'trend', v_trend,
    'stock_breakdown', v_stock_breakdown,
    'recovery_avg', v_recovery_avg,
    'low_stock', v_low_stock
  );
END;
$$;
