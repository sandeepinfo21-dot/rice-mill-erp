-- Migration 005: Revoke PUBLIC and anon EXECUTE on SECURITY DEFINER functions

REVOKE ALL ON FUNCTION public.next_doc_no(uuid, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.internal_post_journal(uuid, uuid, date, text, text, text, uuid, jsonb) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.current_org_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.current_role_slug() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.has_permission(text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_get_farmers_list() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_create_paddy_purchase(date, uuid, uuid, uuid, text, text, uuid, text, text, numeric, numeric, numeric, text, numeric, numeric, numeric, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_cancel_paddy_purchase(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_create_production_batch(date, text, uuid, text, text, timestamptz, timestamptz, uuid, numeric, numeric, jsonb, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_stock_movement(text, uuid, uuid, numeric, int, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_create_sales_invoice(text, date, uuid, text, numeric, numeric, numeric, text, text, text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_cancel_sales_invoice(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_create_sales_return(uuid, uuid, uuid, date, numeric, int, numeric, numeric, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_record_payment(date, text, uuid, text, uuid, numeric, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_record_receipt(date, uuid, text, uuid, numeric, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_approve_expense(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_create_manual_journal(date, text, text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_create_supplier_purchase(date, uuid, text, text, numeric, text, numeric, numeric, numeric, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_get_dashboard_summary(date, date) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.current_org_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_role_slug() TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_permission(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_get_farmers_list() TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_create_paddy_purchase(date, uuid, uuid, uuid, text, text, uuid, text, text, numeric, numeric, numeric, text, numeric, numeric, numeric, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_cancel_paddy_purchase(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_create_production_batch(date, text, uuid, text, text, timestamptz, timestamptz, uuid, numeric, numeric, jsonb, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_stock_movement(text, uuid, uuid, numeric, int, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_create_sales_invoice(text, date, uuid, text, numeric, numeric, numeric, text, text, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_cancel_sales_invoice(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_create_sales_return(uuid, uuid, uuid, date, numeric, int, numeric, numeric, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_record_payment(date, text, uuid, text, uuid, numeric, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_record_receipt(date, uuid, text, uuid, numeric, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_approve_expense(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_create_manual_journal(date, text, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_create_supplier_purchase(date, uuid, text, text, numeric, text, numeric, numeric, numeric, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_get_dashboard_summary(date, date) TO authenticated;
