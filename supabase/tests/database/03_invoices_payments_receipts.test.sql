-- =============================================================================
-- Milestone 3 tests (pgTAP): invoices, payments, receipts
-- Run with:  pnpm db:test   (= supabase test db)
-- Everything runs in a transaction and is rolled back.
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(78);

insert into auth.users (id, email, aud, role)
values
  ('a3a3a3a3-0000-0000-0000-000000000001', 'm3-owner-a@test.local', 'authenticated', 'authenticated'),
  ('b3b3b3b3-0000-0000-0000-000000000002', 'm3-owner-b@test.local', 'authenticated', 'authenticated');

create or replace function pg_temp.act_as(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated, anon;

set local role authenticated;

-- Owner B: a business, a customer, an issued invoice
select pg_temp.act_as('b3b3b3b3-0000-0000-0000-000000000002');
insert into ids values ('biz_b', public.create_business('Shop B'));
insert into public.customers (full_name, gender) values ('Bisi B', 'female');
insert into ids select 'cust_b', id from public.customers where full_name = 'Bisi B';
insert into ids values ('inv_b', public.create_invoice_draft(
  (select id from ids where name = 'cust_b'), null, null, '0', null,
  '[{"description":"Gown","quantity":"1","unit_price":"50000"}]'::jsonb));
select public.issue_invoice((select id from ids where name = 'inv_b'));

-- Owner A
select pg_temp.act_as('a3a3a3a3-0000-0000-0000-000000000001');
insert into ids values ('biz_a', public.create_business('Ade Couture'));
update public.business_settings set phone = '08011112222', logo_path = (select id from ids where name = 'biz_a')::text || '/logo-1.png';
insert into public.customers (full_name, gender, phone) values ('Adebayo O', 'male', '08033334444');
insert into ids select 'cust_a', id from public.customers where full_name = 'Adebayo O';
insert into public.customers (full_name, gender) values ('Chika C', 'female');
insert into ids select 'cust_a2', id from public.customers where full_name = 'Chika C';

insert into ids values ('order_a', public.create_order(
  (select id from ids where name = 'cust_a'), null, public.lagos_today(), null, null,
  '[{"category":"Agbada","description":"Cream lace","quantity":2,"unit_price":"35000"},
    {"category":"Cap","quantity":1,"unit_price":"30000"}]'::jsonb));

-- -----------------------------------------------------------------------------
-- Invoice from an order
-- -----------------------------------------------------------------------------
-- Since 20261212150000 every new order gets its draft invoice automatically
insert into ids select 'inv_1', i.id from public.invoices i where i.order_id = (select id from ids where name = 'order_a');
select is(
  (select count(*)::int from ids where name = 'inv_1'),
  1,
  'Creating an order also creates its draft invoice'
);

select results_eq(
  format($$ select description, quantity, unit_price from public.invoice_items where invoice_id = %L order by position $$,
    (select id from ids where name = 'inv_1')),
  $$ values ('Agbada – Cream lace'::text, 2, 35000::numeric), ('Cap', 1, 30000) $$,
  'Draft copies the order items (category, description, quantity, price)'
);

select results_eq(
  format($$ select status::text, invoice_number, payment_status from public.invoices_with_balance where id = %L $$,
    (select id from ids where name = 'inv_1')),
  $$ values ('draft'::text, null::text, 'draft'::text) $$,
  'A draft has no number and is not payable'
);

select throws_ok(
  format($$ select public.create_invoice_from_order(%L) $$, (select id from ids where name = 'order_a')),
  '23505', null,
  'One active invoice per order'
);

select throws_ok(
  format($$ select public.record_payment(%L, '1000', 'cash', now(), null, null) $$, (select id from ids where name = 'inv_1')),
  '22023', null,
  'Payments cannot be recorded on a draft'
);

-- Edit the draft: add a discount and due date
select lives_ok(
  format($$ select public.update_invoice_draft(%L, public.lagos_today(), public.lagos_today() + 14, '0.00', 'Wedding',
    '[{"description":"Agbada – Cream lace","quantity":"2","unit_price":"35000"},
      {"description":"Cap","quantity":"1","unit_price":"30000"}]'::jsonb) $$,
    (select id from ids where name = 'inv_1')),
  'Owner can edit a draft'
);

select throws_ok(
  format($$ select public.update_invoice_draft(%L, public.lagos_today(), null, '10.555', null,
    '[{"description":"X","quantity":"1","unit_price":"1"}]'::jsonb) $$, (select id from ids where name = 'inv_1')),
  '22023', null,
  'Discounts with more than 2 decimals are rejected'
);

select throws_ok(
  format($$ select public.update_invoice_draft(%L, public.lagos_today(), null, '0', null,
    '[{"description":"X","quantity":"1","unit_price":"1.005"}]'::jsonb) $$, (select id from ids where name = 'inv_1')),
  '22023', null,
  'Item prices with more than 2 decimals are rejected'
);

-- -----------------------------------------------------------------------------
-- Issue: number, totals, snapshots
-- -----------------------------------------------------------------------------
select is(
  public.issue_invoice((select id from ids where name = 'inv_1')),
  'INV-' || extract(year from public.lagos_today())::int || '-0001',
  'Issuing assigns INV-YYYY-0001 (numbering is per business)'
);

select results_eq(
  format($$ select subtotal_amount, discount_amount, total_amount, amount_paid, balance_due, payment_status
            from public.invoices_with_balance where id = %L $$, (select id from ids where name = 'inv_1')),
  $$ values (100000::numeric, 0::numeric, 100000::numeric, 0::numeric, 100000::numeric, 'unpaid'::text) $$,
  'Issued invoice: subtotal ₦100,000, total ₦100,000, unpaid'
);

select results_eq(
  format($$ select business_snapshot ->> 'name', business_snapshot ->> 'logo_path', customer_snapshot ->> 'name', customer_snapshot ->> 'phone'
            from public.invoices where id = %L $$, (select id from ids where name = 'inv_1')),
  format($$ values ('Ade Couture'::text, %L::text, 'Adebayo O'::text, '08033334444'::text) $$,
    (select id from ids where name = 'biz_a')::text || '/logo-1.png'),
  'Business (incl. exact logo path) and customer are snapshotted at issue'
);

select throws_ok(
  format($$ select public.update_invoice_draft(%L, public.lagos_today(), null, '0', null,
    '[{"description":"X","quantity":"1","unit_price":"1"}]'::jsonb) $$, (select id from ids where name = 'inv_1')),
  '22023', null,
  'An issued invoice cannot be edited'
);

select throws_ok(
  format($$ select public.discard_invoice_draft(%L) $$, (select id from ids where name = 'inv_1')),
  '22023', null,
  'An issued invoice cannot be discarded'
);

select throws_ok(
  format($$ select public.issue_invoice(%L) $$, (select id from ids where name = 'inv_1')),
  '22023', null,
  'An invoice cannot be issued twice'
);

-- Later changes must not affect the issued invoice
update public.business_settings set business_name = 'Renamed Couture', logo_path = (select id from ids where name = 'biz_a')::text || '/logo-2.png';
update public.customers set full_name = 'Renamed Customer', phone = '09000000000' where id = (select id from ids where name = 'cust_a');
select public.update_order((select id from ids where name = 'order_a'), null, public.lagos_today(), null, null,
  '[{"category":"Shirt","quantity":1,"unit_price":"1"}]'::jsonb);

select results_eq(
  format($$ select business_snapshot ->> 'name', business_snapshot ->> 'logo_path', customer_snapshot ->> 'name', total_amount
            from public.invoices where id = %L $$, (select id from ids where name = 'inv_1')),
  format($$ values ('Ade Couture'::text, %L::text, 'Adebayo O'::text, 100000::numeric) $$,
    (select id from ids where name = 'biz_a')::text || '/logo-1.png'),
  'Renaming the business, changing the logo, editing the customer or the order does not change the issued invoice'
);

select results_eq(
  format($$ select count(*)::int, sum(line_total) from public.invoice_items where invoice_id = %L $$, (select id from ids where name = 'inv_1')),
  $$ values (2, 100000::numeric) $$,
  'Issued invoice items are unchanged after the order is edited'
);

-- -----------------------------------------------------------------------------
-- Payments and receipts: ₦40,000 transfer, ₦30,000 cash, then the final ₦30,000
-- -----------------------------------------------------------------------------
select lives_ok(
  format($$ insert into ids select 'pay_1', (public.record_payment(%L, '40000', 'bank_transfer', now() - interval '1 day', 'TRF-123', 'Deposit') ->> 'payment_id')::uuid $$,
    (select id from ids where name = 'inv_1')),
  'Record a ₦40,000 bank transfer deposit'
);

select results_eq(
  format($$ select payment_number, amount, method::text from public.payments where id = %L $$, (select id from ids where name = 'pay_1')),
  format($$ values (%L::text, 40000::numeric, 'bank_transfer'::text) $$, 'PAY-' || extract(year from public.lagos_today())::int || '-0001'),
  'Payment stored as its own record with PAY-YYYY-0001'
);

select results_eq(
  format($$ select receipt_number, amount, invoice_total, total_paid_to_date, balance_after, invoice_number
            from public.receipts where payment_id = %L $$, (select id from ids where name = 'pay_1')),
  format($$ values (%L::text, 40000::numeric, 100000::numeric, 40000::numeric, 60000::numeric, %L::text) $$,
    'RCT-' || extract(year from public.lagos_today())::int || '-0001',
    'INV-' || extract(year from public.lagos_today())::int || '-0001'),
  'Exactly one receipt RCT-YYYY-0001 created with paid-to-date ₦40,000 and balance ₦60,000'
);

select results_eq(
  format($$ select business_snapshot ->> 'name', business_snapshot ->> 'logo_path', customer_snapshot ->> 'name' from public.receipts where payment_id = %L $$,
    (select id from ids where name = 'pay_1')),
  format($$ values ('Renamed Couture'::text, %L::text, 'Adebayo O'::text) $$, (select id from ids where name = 'biz_a')::text || '/logo-2.png'),
  'Receipt snapshots the business at payment time and the customer as invoiced'
);

select results_eq(
  format($$ select amount_paid, balance_due, payment_status from public.invoices_with_balance where id = %L $$, (select id from ids where name = 'inv_1')),
  $$ values (40000::numeric, 60000::numeric, 'partially_paid'::text) $$,
  'After ₦40,000: paid ₦40,000, balance ₦60,000, Partially Paid'
);

select lives_ok(
  format($$ insert into ids select 'pay_2', (public.record_payment(%L, '30000.00', 'cash', now(), null, null) ->> 'payment_id')::uuid $$,
    (select id from ids where name = 'inv_1')),
  'Record a second payment of ₦30,000 cash'
);

select results_eq(
  format($$ select amount_paid, balance_due, payment_status from public.invoices_with_balance where id = %L $$, (select id from ids where name = 'inv_1')),
  $$ values (70000::numeric, 30000::numeric, 'partially_paid'::text) $$,
  'After ₦70,000: balance ₦30,000'
);

select results_eq(
  format($$ select count(*)::int from public.receipts r join public.payments p on p.id = r.payment_id where p.invoice_id = %L $$,
    (select id from ids where name = 'inv_1')),
  $$ values (2) $$,
  'Two payments, two receipts'
);

select throws_ok(
  format($$ select public.record_payment(%L, '30000.01', 'cash', now(), null, null) $$, (select id from ids where name = 'inv_1')),
  '22023', null,
  'Overpayment (₦30,000.01 against ₦30,000) is rejected'
);

select throws_ok(
  format($$ select public.record_payment(%L, '0', 'cash', now(), null, null) $$, (select id from ids where name = 'inv_1')),
  '22023', null,
  'Zero payments are rejected'
);

select throws_ok(
  format($$ select public.record_payment(%L, '-5', 'cash', now(), null, null) $$, (select id from ids where name = 'inv_1')),
  '22023', null,
  'Negative payments are rejected'
);

select throws_ok(
  format($$ select public.record_payment(%L, '100.001', 'cash', now(), null, null) $$, (select id from ids where name = 'inv_1')),
  '22023', null,
  'Payments with more than 2 decimals are rejected'
);

select throws_ok(
  format($$ select public.record_payment(%L, '100', 'cash', now() + interval '1 day', null, null) $$, (select id from ids where name = 'inv_1')),
  '22023', null,
  'Future payment dates are rejected'
);

-- Idempotent submit
select lives_ok(
  format($$ insert into ids select 'pay_idem', (public.record_payment(%L, '1000', 'pos', now(), 'POS-1', null, '77777777-0000-0000-0000-000000000001') ->> 'payment_id')::uuid $$,
    (select id from ids where name = 'inv_1')),
  'Record a ₦1,000 POS payment with a request id'
);

select is(
  (public.record_payment((select id from ids where name = 'inv_1'), '1000', 'pos', now(), 'POS-1', null,
    '77777777-0000-0000-0000-000000000001') ->> 'payment_id')::uuid,
  (select id from ids where name = 'pay_idem'),
  'Submitting the same payment twice returns the first payment'
);

select results_eq(
  format($$ select count(*)::int, (select count(*)::int from public.receipts) from public.payments where invoice_id = %L $$,
    (select id from ids where name = 'inv_1')),
  $$ values (3, 3) $$,
  'No duplicate payment or receipt was created'
);

-- -----------------------------------------------------------------------------
-- Reversal
-- -----------------------------------------------------------------------------
select throws_ok(
  format($$ select public.reverse_payment(%L, '') $$, (select id from ids where name = 'pay_idem')),
  '22023', null,
  'A reversal needs a reason'
);

select lives_ok(
  format($$ select public.reverse_payment(%L, 'Card payment declined by bank') $$, (select id from ids where name = 'pay_idem')),
  'Owner can reverse a payment with a reason'
);

select results_eq(
  format($$ select amount_paid, balance_due from public.invoices_with_balance where id = %L $$, (select id from ids where name = 'inv_1')),
  $$ values (70000::numeric, 30000::numeric) $$,
  'Reversal restores the balance (₦30,000 due again)'
);

select results_eq(
  format($$ select is_reversed, reversal_reason from public.payments_with_status where id = %L $$, (select id from ids where name = 'pay_idem')),
  $$ values (true, 'Card payment declined by bank'::text) $$,
  'Reversed payment is kept and marked as reversed'
);

select results_eq(
  format($$ select count(*)::int from public.receipts where payment_id = %L $$, (select id from ids where name = 'pay_idem')),
  $$ values (1) $$,
  'The reversed payment''s receipt is kept'
);

select throws_ok(
  format($$ select public.reverse_payment(%L, 'again') $$, (select id from ids where name = 'pay_idem')),
  '22023', null,
  'A payment cannot be reversed twice'
);

-- Final payment
select lives_ok(
  format($$ insert into ids select 'pay_3', (public.record_payment(%L, '30000', 'cash', now(), null, 'Final') ->> 'payment_id')::uuid $$,
    (select id from ids where name = 'inv_1')),
  'Record the final ₦30,000'
);

select results_eq(
  format($$ select amount_paid, balance_due, payment_status from public.invoices_with_balance where id = %L $$, (select id from ids where name = 'inv_1')),
  $$ values (100000::numeric, 0::numeric, 'paid'::text) $$,
  'Invoice is Paid with a zero balance'
);

select results_eq(
  format($$ select balance_after, total_paid_to_date from public.receipts where payment_id = %L $$, (select id from ids where name = 'pay_3')),
  $$ values (0::numeric, 100000::numeric) $$,
  'Final receipt shows ₦100,000 paid to date and ₦0 balance'
);

select throws_ok(
  format($$ select public.record_payment(%L, '1', 'cash', now(), null, null) $$, (select id from ids where name = 'inv_1')),
  '22023', null,
  'A paid invoice accepts no further payments'
);

select results_eq(
  format($$ select total_invoiced, total_paid, balance_due from public.customer_balances where customer_id = %L $$,
    (select id from ids where name = 'cust_a')),
  $$ values (100000::numeric, 100000::numeric, 0::numeric) $$,
  'Customer balance view: invoiced ₦100,000, paid ₦100,000, nothing outstanding'
);

-- -----------------------------------------------------------------------------
-- Immutability (owner role, then database owner)
-- -----------------------------------------------------------------------------
select throws_ok(
  format($$ update public.payments set amount = 1 where id = %L $$, (select id from ids where name = 'pay_1')),
  '42501', null,
  'Users cannot edit payments'
);
select throws_ok(
  format($$ delete from public.receipts where payment_id = %L $$, (select id from ids where name = 'pay_1')),
  '42501', null,
  'Users cannot delete receipts'
);
select throws_ok(
  format($$ update public.invoices set total_amount = 1 where id = %L $$, (select id from ids where name = 'inv_1')),
  '42501', null,
  'Users cannot edit invoices directly'
);
select throws_ok(
  $$ insert into public.payments (business_id, invoice_id, customer_id, payment_number, payment_year, payment_seq, amount, method, paid_at, created_by)
     values (public.current_business_id(), gen_random_uuid(), gen_random_uuid(), 'PAY-2026-9999', 2026, 9999, 1, 'cash', now(), gen_random_uuid()) $$,
  '42501', null,
  'Payments can only be created through record_payment()'
);

reset role;
select throws_ok(
  format($$ update public.payments set amount = 1 where id = %L $$, (select id from ids where name = 'pay_1')),
  '42501', null,
  'Even the database owner cannot edit a payment'
);
select throws_ok(
  format($$ delete from public.payment_reversals where payment_id = %L $$, (select id from ids where name = 'pay_idem')),
  '42501', null,
  'Even the database owner cannot delete a reversal'
);
select throws_ok(
  format($$ update public.receipts set amount = 1 where payment_id = %L $$, (select id from ids where name = 'pay_1')),
  '42501', null,
  'Even the database owner cannot edit a receipt'
);
select throws_ok(
  format($$ update public.invoices set total_amount = 1, subtotal_amount = 1 where id = %L $$, (select id from ids where name = 'inv_1')),
  '42501', null,
  'Even the database owner cannot edit an issued invoice'
);
select throws_ok(
  format($$ delete from public.invoices where id = %L $$, (select id from ids where name = 'inv_1')),
  '42501', null,
  'Even the database owner cannot delete an issued invoice'
);
select throws_ok(
  format($$ update public.invoice_items set unit_price = 1 where invoice_id = %L $$, (select id from ids where name = 'inv_1')),
  '42501', null,
  'Even the database owner cannot edit items of an issued invoice'
);
select throws_ok($$ truncate public.payments cascade $$, '42501', null, 'Payments cannot be truncated');
select throws_ok($$ truncate public.receipts $$, '42501', null, 'Receipts cannot be truncated');
select throws_ok(
  format($$ insert into public.payments (business_id, invoice_id, customer_id, payment_number, payment_year, payment_seq, amount, method, paid_at, created_by)
            values (%L, %L, %L, 'PAY-2026-9999', 2026, 9999, 10.555, 'cash', now(), gen_random_uuid()) $$,
    (select id from ids where name = 'biz_a'), (select id from ids where name = 'inv_1'), (select id from ids where name = 'cust_a')),
  '23514', null,
  'A 3-decimal payment is rejected by the column itself (any write path)'
);
set local role authenticated;
select pg_temp.act_as('a3a3a3a3-0000-0000-0000-000000000001');

-- -----------------------------------------------------------------------------
-- Manual invoice, discount, void and replacement; order cancellation rule
-- -----------------------------------------------------------------------------
insert into ids values ('inv_2', public.create_invoice_draft(
  (select id from ids where name = 'cust_a2'), public.lagos_today(), null, '2500.50', 'Manual',
  '[{"description":"Alteration","quantity":"3","unit_price":"3333.33"},{"description":"Buttons","quantity":"1","unit_price":"0.01"}]'::jsonb));

select is(
  public.issue_invoice((select id from ids where name = 'inv_2')),
  'INV-' || extract(year from public.lagos_today())::int || '-0002',
  'Manual invoice gets the next number'
);

select results_eq(
  format($$ select subtotal_amount, discount_amount, total_amount from public.invoices where id = %L $$, (select id from ids where name = 'inv_2')),
  $$ values (10000.00::numeric, 2500.50::numeric, 7499.50::numeric) $$,
  'Exact totals: 3 × 3,333.33 + 0.01 = 10,000.00; minus 2,500.50 = 7,499.50'
);

insert into ids values ('inv_3', public.create_invoice_draft(
  (select id from ids where name = 'cust_a2'), public.lagos_today(), null, '200', null,
  '[{"description":"Small job","quantity":"1","unit_price":"100"}]'::jsonb));
select throws_ok(
  format($$ select public.issue_invoice(%L) $$, (select id from ids where name = 'inv_3')),
  '22023', null,
  'A discount larger than the subtotal is rejected'
);
select lives_ok(
  format($$ select public.discard_invoice_draft(%L) $$, (select id from ids where name = 'inv_3')),
  'A draft can be discarded'
);

select throws_ok(
  format($$ select public.create_invoice_draft(%L, public.lagos_today(), public.lagos_today() - 1, '0', null,
    '[{"description":"X","quantity":"1","unit_price":"1"}]'::jsonb) $$, (select id from ids where name = 'cust_a2')),
  '23514', null,
  'Due date cannot be before the issue date'
);

-- order with an active invoice cannot be cancelled
select throws_ok(
  format($$ select public.set_order_status(%L, 'cancelled') $$, (select id from ids where name = 'order_a')),
  '22023', null,
  'An order with an active invoice cannot be cancelled'
);

-- void rules
select throws_ok(
  format($$ select public.void_invoice(%L, 'Wrong prices') $$, (select id from ids where name = 'inv_1')),
  '22023', null,
  'An invoice with payments cannot be voided'
);

select public.record_payment((select id from ids where name = 'inv_2'), '1000', 'cash', now(), null, null, '77777777-0000-0000-0000-000000000002');
select public.reverse_payment(
  (select id from public.payments where client_request_id = '77777777-0000-0000-0000-000000000002'), 'Recorded on wrong invoice');

select lives_ok(
  format($$ select public.void_invoice(%L, 'Wrong prices') $$, (select id from ids where name = 'inv_2')),
  'An invoice whose payments were all reversed can be voided'
);

select results_eq(
  format($$ select status::text, payment_status, void_reason from public.invoices_with_balance where id = %L $$, (select id from ids where name = 'inv_2')),
  $$ values ('void'::text, 'void'::text, 'Wrong prices'::text) $$,
  'Voided invoice keeps its record and reason'
);

select throws_ok(
  format($$ select public.record_payment(%L, '1', 'cash', now(), null, null) $$, (select id from ids where name = 'inv_2')),
  '22023', null,
  'A voided invoice accepts no payments'
);

select lives_ok(
  format($$ insert into ids values ('inv_4', public.create_replacement_draft(%L)) $$, (select id from ids where name = 'inv_2')),
  'A replacement draft can be created from a voided invoice'
);

select results_eq(
  format($$ select replaces_invoice_id, status::text, (select count(*)::int from public.invoice_items where invoice_id = %L)
            from public.invoices where id = %L $$, (select id from ids where name = 'inv_4'), (select id from ids where name = 'inv_4')),
  format($$ values (%L::uuid, 'draft'::text, 2) $$, (select id from ids where name = 'inv_2')),
  'Replacement draft links to the voided invoice and copies its items'
);

-- -----------------------------------------------------------------------------
-- Cross-business isolation
-- -----------------------------------------------------------------------------
select throws_ok(
  format($$ select public.record_payment(%L, '100', 'cash', now(), null, null) $$, (select id from ids where name = 'inv_b')),
  'P0002', null,
  'Owner A cannot pay Owner B''s invoice'
);
select throws_ok(
  format($$ select public.void_invoice(%L, 'hack attempt') $$, (select id from ids where name = 'inv_b')),
  'P0002', null,
  'Owner A cannot void Owner B''s invoice'
);
select throws_ok(
  format($$ select public.create_invoice_draft(%L, null, null, '0', null, '[{"description":"X","quantity":"1","unit_price":"1"}]'::jsonb) $$,
    (select id from ids where name = 'cust_b')),
  'P0002', null,
  'Owner A cannot invoice Owner B''s customer'
);
select is_empty(
  format($$ select * from public.invoices_with_balance where id = %L $$, (select id from ids where name = 'inv_b')),
  'Owner A cannot see Owner B''s invoice'
);

select pg_temp.act_as('b3b3b3b3-0000-0000-0000-000000000002');
select is_empty($$ select * from public.payments $$, 'Owner B sees none of Owner A''s payments');
select is_empty($$ select * from public.receipts $$, 'Owner B sees none of Owner A''s receipts');
select throws_ok(
  format($$ select public.reverse_payment(%L, 'hack attempt') $$, (select id from ids where name = 'pay_1')),
  'P0002', null,
  'Owner B cannot reverse Owner A''s payment'
);
select is(
  public.issue_invoice(public.create_invoice_draft((select id from ids where name = 'cust_b'), null, null, '0', null,
    '[{"description":"Gown","quantity":"1","unit_price":"1"}]'::jsonb)),
  'INV-' || extract(year from public.lagos_today())::int || '-0002',
  'Invoice numbers are per business (Owner B''s second invoice is -0002)'
);

-- Signed-out visitors
reset role;
set local role anon;
set local request.jwt.claims to '{"role": "anon"}';
select throws_ok($$ select * from public.invoices $$, '42501', null, 'Signed-out visitors cannot read invoices');
select throws_ok($$ select * from public.payments_with_status $$, '42501', null, 'Signed-out visitors cannot read payments');
reset role;

select * from finish();
rollback;
