-- =============================================================================
-- Draft invoices for open orders created before invoices became automatic
--
-- Only orders that are still open (pending, in progress, completed) and have
-- never had an invoice. Orders with any invoice, including a voided one, and
-- delivered or cancelled orders are left alone. Only drafts are added: no
-- invoice numbers are used and no balances change. Safe to run again.
-- =============================================================================
select public.create_order_invoice_draft(o.business_id, o.id)
from public.orders o
where o.status in ('pending', 'in_progress', 'completed')
  and exists (select 1 from public.order_items oi where oi.order_id = o.id)
  and not exists (select 1 from public.invoices i where i.order_id = o.id);
