-- =============================================================================
-- Body Amor: financial and data integrity audit (READ-ONLY)
--
-- What it does
--   Checks the invoices, payments, receipts and orders for anything that
--   doesn't add up, and returns ONE table: one row per check, with
--   PASS / WARN / FAIL, how many records are affected and a few example
--   document numbers or ids to look at.
--
-- Why it is safe to run on your real data
--   * This file is a single SELECT statement. It contains no INSERT, UPDATE,
--     DELETE, TRUNCATE, ALTER, CREATE or DROP, and calls only read-only
--     (STABLE) functions.
--   * Even so, run it inside a read-only transaction (below): PostgreSQL then
--     refuses any write at all.
--   * It never fixes anything. Investigate any FAIL before changing data.
--
-- How to run it
--   Supabase dashboard > SQL Editor > New query > paste this whole file > Run.
--   (The editor runs as an admin role, so it audits every business row.)
--   With psql:  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
--                 -c 'set default_transaction_read_only = on' \
--                 -f supabase/audits/financial_integrity_audit.sql
--
-- Reading the result
--   PASS  nothing found.
--   WARN  worth a look, not necessarily wrong (explained in "meaning").
--   FAIL  a real discrepancy. Do not edit financial records by hand; ask a
--         developer to investigate using the examples listed.
-- =============================================================================

with
-- Exact amount paid per invoice, counting only payments that were not reversed
paid as (
  select p.invoice_id, sum(p.amount) as amount_paid
  from public.payments p
  where not exists (select 1 from public.payment_reversals r where r.payment_id = p.id)
  group by p.invoice_id
),
item_totals as (
  select invoice_id, sum(line_total) as items_total, count(*) as item_count
  from public.invoice_items
  group by invoice_id
),
checks (sort, check_name, severity, meaning, affected, examples) as (

  -- ---------------------------------------------------------------- receipts
  select 1, 'Every payment has exactly one receipt', 'FAIL',
    'Each recorded payment must have its own receipt.',
    count(*), string_agg(x.payment_number, ', ' order by x.payment_number)
  from (
    select p.payment_number
    from public.payments p
    left join public.receipts r on r.payment_id = p.id
    group by p.id, p.payment_number
    having count(r.id) <> 1
  ) x

  union all
  select 2, 'Receipt details match their payment', 'FAIL',
    'Receipt amount, method, date, business and numbering must match the payment.',
    count(*), string_agg(r.receipt_number, ', ' order by r.receipt_number)
  from public.receipts r
  join public.payments p on p.id = r.payment_id
  where r.amount <> p.amount
     or r.method <> p.method
     or r.paid_at <> p.paid_at
     or r.business_id <> p.business_id
     or r.receipt_number <> 'RCT' || substr(p.payment_number, 4)

  union all
  select 3, 'Receipt arithmetic is consistent', 'FAIL',
    'On each receipt: invoice total − paid to date = balance after, and nothing is negative.',
    count(*), string_agg(r.receipt_number, ', ' order by r.receipt_number)
  from public.receipts r
  where r.invoice_total - r.total_paid_to_date <> r.balance_after
     or r.balance_after < 0
     or r.total_paid_to_date < r.amount

  union all
  select 4, 'Receipts point to the right invoice', 'FAIL',
    'The invoice number printed on a receipt must be the invoice the payment was for.',
    count(*), string_agg(r.receipt_number, ', ' order by r.receipt_number)
  from public.receipts r
  join public.payments p on p.id = r.payment_id
  join public.invoices i on i.id = p.invoice_id
  where r.invoice_number is distinct from i.invoice_number
     or r.invoice_total <> i.total_amount

  -- ---------------------------------------------------------------- payments
  union all
  select 5, 'Payments are positive with at most 2 decimals', 'FAIL',
    'Every payment amount must be greater than zero and in whole kobo.',
    count(*), string_agg(p.payment_number, ', ' order by p.payment_number)
  from public.payments p
  where p.amount <= 0 or p.amount <> round(p.amount, 2)

  union all
  select 6, 'Payments match their invoice''s business and customer', 'FAIL',
    'A payment must belong to the same business and customer as its invoice.',
    count(*), string_agg(p.payment_number, ', ' order by p.payment_number)
  from public.payments p
  join public.invoices i on i.id = p.invoice_id
  where p.business_id <> i.business_id or p.customer_id <> i.customer_id

  union all
  select 7, 'Payments are only on issued or voided invoices', 'FAIL',
    'Drafts cannot be paid.',
    count(*), string_agg(p.payment_number, ', ' order by p.payment_number)
  from public.payments p
  join public.invoices i on i.id = p.invoice_id
  where i.status = 'draft'

  union all
  select 8, 'Voided invoices have no active payments', 'FAIL',
    'Payments must be reversed before an invoice is voided.',
    count(*), string_agg(p.payment_number, ', ' order by p.payment_number)
  from public.payments p
  join public.invoices i on i.id = p.invoice_id
  where i.status = 'void'
    and not exists (select 1 from public.payment_reversals r where r.payment_id = p.id)

  union all
  select 9, 'Reversals match their payment''s business', 'FAIL',
    'A reversal must belong to the same business as the payment.',
    count(*), string_agg(p.payment_number, ', ' order by p.payment_number)
  from public.payment_reversals r
  join public.payments p on p.id = r.payment_id
  where r.business_id <> p.business_id

  -- ---------------------------------------------------------------- invoices
  union all
  select 10, 'No invoice is overpaid', 'FAIL',
    'Active payments on an invoice must not add up to more than its total.',
    count(*), string_agg(coalesce(i.invoice_number, i.id::text), ', ' order by i.invoice_number)
  from public.invoices i
  join paid on paid.invoice_id = i.id
  where paid.amount_paid > i.total_amount

  union all
  select 11, 'Issued invoice totals add up', 'FAIL',
    'Subtotal = sum of item lines; total = subtotal − discount; discount between 0 and subtotal.',
    count(*), string_agg(coalesce(i.invoice_number, i.id::text), ', ' order by i.invoice_number)
  from public.invoices i
  left join item_totals t on t.invoice_id = i.id
  where i.status in ('issued', 'void')
    and (
         i.subtotal_amount is distinct from coalesce(t.items_total, 0)
      or i.total_amount is distinct from i.subtotal_amount - i.discount_amount
      or i.discount_amount < 0
      or i.discount_amount > i.subtotal_amount
      or coalesce(t.item_count, 0) = 0
    )

  union all
  select 12, 'Item lines are calculated correctly', 'FAIL',
    'Each invoice and order line total must equal quantity × unit price.',
    count(*), string_agg(x.ref, ', ' order by x.ref)
  from (
    select 'invoice item ' || ii.id::text as ref
    from public.invoice_items ii
    where ii.line_total <> ii.quantity * ii.unit_price or ii.quantity <= 0 or ii.unit_price < 0
    union all
    select 'order item ' || oi.id::text
    from public.order_items oi
    where oi.line_total <> oi.quantity * oi.unit_price or oi.quantity <= 0 or oi.unit_price < 0
  ) x

  union all
  select 13, 'Issued invoices have their number, date and snapshots', 'FAIL',
    'An issued or voided invoice must keep its number, issue date and the business/customer details as issued.',
    count(*), string_agg(i.id::text, ', ' order by i.id)
  from public.invoices i
  where i.status in ('issued', 'void')
    and (i.invoice_number is null or i.issued_at is null or i.issue_date is null
         or i.business_snapshot is null or i.customer_snapshot is null)

  union all
  select 14, 'Invoices from orders belong to the order''s customer', 'FAIL',
    'An invoice created from an order must be for the same customer and business.',
    count(*), string_agg(coalesce(i.invoice_number, i.id::text), ', ' order by i.invoice_number)
  from public.invoices i
  join public.orders o on o.id = i.order_id
  where o.customer_id <> i.customer_id or o.business_id <> i.business_id

  union all
  select 15, 'At most one active invoice per order', 'FAIL',
    'An order can have one draft or issued invoice at a time (voided ones don''t count).',
    count(*), string_agg(x.order_number, ', ' order by x.order_number)
  from (
    select o.order_number
    from public.invoices i
    join public.orders o on o.id = i.order_id
    where i.status in ('draft', 'issued')
    group by o.id, o.order_number
    having count(*) > 1
  ) x

  -- ---------------------------------------------------------------- numbering
  union all
  select 16, 'Document numbers are unique', 'FAIL',
    'No two orders, invoices, payments or receipts in a business share a number.',
    count(*), string_agg(x.num, ', ' order by x.num)
  from (
    select number as num from (
      select business_id, order_number as number from public.orders
      union all select business_id, invoice_number from public.invoices where invoice_number is not null
      union all select business_id, payment_number from public.payments
      union all select business_id, receipt_number from public.receipts
    ) n
    group by business_id, number
    having count(*) > 1
  ) x

  union all
  select 17, 'Number counters are ahead of every number used', 'FAIL',
    'Each yearly counter must be at least the highest number issued, or the next number would clash.',
    count(*), string_agg(x.kind || ' ' || x.year, ', ' order by x.kind, x.year)
  from (
    select u.kind, u.year
    from (
      select business_id, 'order' as kind, order_year as year, max(order_seq) as max_seq from public.orders group by 1, 2, 3
      union all
      select business_id, 'invoice', invoice_year, max(invoice_seq) from public.invoices where invoice_seq is not null group by 1, 2, 3
      union all
      select business_id, 'payment', payment_year, max(payment_seq) from public.payments group by 1, 2, 3
    ) u
    left join public.document_counters c
      on c.business_id = u.business_id and c.kind = u.kind and c.year = u.year
    where c.last_value is null or c.last_value < u.max_seq
  ) x

  union all
  select 18, 'Invoice and payment numbers have no gaps', 'WARN',
    'Issued invoices and payments are numbered without gaps. A gap means a number was used and the record is missing; it does not affect balances.',
    count(*), string_agg(x.label, ', ' order by x.label)
  from (
    select 'invoice ' || invoice_year || ': ' || count(*) || ' issued, highest ' || max(invoice_seq) as label
    from public.invoices where invoice_seq is not null
    group by business_id, invoice_year
    having count(*) <> max(invoice_seq)
    union all
    select 'payment ' || payment_year || ': ' || count(*) || ' recorded, highest ' || max(payment_seq)
    from public.payments
    group by business_id, payment_year
    having count(*) <> max(payment_seq)
  ) x

  -- ---------------------------------------------------------------- orders
  union all
  select 19, 'Order dates and statuses are consistent', 'FAIL',
    'Delivery date is not before the order date; delivered/cancelled orders have the matching timestamp.',
    count(*), string_agg(o.order_number, ', ' order by o.order_number)
  from public.orders o
  where (o.expected_delivery_date is not null and o.expected_delivery_date < o.order_date)
     or (o.status = 'delivered' and o.delivered_at is null)
     or (o.status = 'cancelled' and o.cancelled_at is null)

  union all
  select 20, 'Orders use their own customer''s measurements', 'FAIL',
    'A measurement set linked to an order must belong to that order''s customer.',
    count(*), string_agg(o.order_number, ', ' order by o.order_number)
  from public.orders o
  join public.measurement_profiles m on m.id = o.measurement_profile_id
  where m.customer_id <> o.customer_id or m.business_id <> o.business_id

  union all
  select 21, 'Cancelled orders have no active invoice', 'WARN',
    'An order that was cancelled while it had a draft or issued invoice. Void or discard that invoice if the work is not going ahead.',
    count(*), string_agg(o.order_number, ', ' order by o.order_number)
  from public.orders o
  where o.status = 'cancelled'
    and exists (select 1 from public.invoices i where i.order_id = o.id and i.status in ('draft', 'issued'))

  -- ---------------------------------------------------------------- overview
  union all
  select 22, 'Outstanding balance (information)', 'INFO',
    'Total still to collect on issued invoices, for comparison with the dashboard.',
    count(*), '₦' || to_char(coalesce(sum(i.total_amount - coalesce(paid.amount_paid, 0)), 0), 'FM999,999,999,990.00')
  from public.invoices i
  left join paid on paid.invoice_id = i.id
  where i.status = 'issued' and i.total_amount - coalesce(paid.amount_paid, 0) > 0
)
select
  sort as "#",
  check_name as "check",
  case
    when severity = 'INFO' then 'INFO'
    when affected = 0 then 'PASS'
    else severity
  end as result,
  affected as "records affected",
  case
    when severity = 'INFO' then examples
    when affected = 0 then ''
    else left(examples, 300) || case when length(examples) > 300 then ' …' else '' end
  end as "examples",
  meaning
from checks
order by sort;
