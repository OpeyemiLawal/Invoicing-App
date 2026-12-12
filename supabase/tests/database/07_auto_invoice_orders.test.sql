-- =============================================================================
-- Every order gets a draft invoice automatically (pgTAP)
-- Run with:  pnpm db:test   (= supabase test db)
-- Everything runs in a transaction and is rolled back.
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(29);

insert into auth.users (id, email, aud, role)
values
  ('a7a7a7a7-0000-0000-0000-000000000001', 'm7-owner-a@test.local', 'authenticated', 'authenticated'),
  ('b7b7b7b7-0000-0000-0000-000000000002', 'm7-owner-b@test.local', 'authenticated', 'authenticated');

create or replace function pg_temp.act_as(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated, anon;
create or replace function pg_temp.id(p_name text) returns uuid language sql as $$
  select id from ids where name = p_name;
$$;
create or replace function pg_temp.invoices_of(p_order uuid) returns bigint language sql as $$
  select count(*) from public.invoices where order_id = p_order;
$$;

set local role authenticated;

-- Owner B: one order (for isolation checks)
select pg_temp.act_as('b7b7b7b7-0000-0000-0000-000000000002');
select public.create_business('Shop B');
insert into public.customers (full_name, gender) values ('Bisi B', 'female');
insert into ids values ('order_b', public.create_order(
  (select id from public.customers where full_name = 'Bisi B'), null, public.lagos_today(), null, null,
  '[{"category":"Gown","quantity":1,"unit_price":"50000"}]'::jsonb));
insert into ids select 'inv_b', id from public.invoices where order_id = pg_temp.id('order_b');

-- Owner A
select pg_temp.act_as('a7a7a7a7-0000-0000-0000-000000000001');
select public.create_business('Ade Couture');
insert into public.customers (full_name, gender) values ('Adebayo O', 'male');
insert into ids select 'cust', id from public.customers where full_name = 'Adebayo O';

-- -----------------------------------------------------------------------------
-- Creating an order
-- -----------------------------------------------------------------------------
insert into ids values ('order', public.create_order(
  pg_temp.id('cust'), null, public.lagos_today(), null, null,
  '[{"category":"Agbada","description":"Cream lace","quantity":2,"unit_price":"35000.50"},
    {"category":"Cap","quantity":1,"unit_price":"30000"}]'::jsonb,
  '77777777-7777-4777-8777-000000000001'));
insert into ids select 'inv', id from public.invoices where order_id = pg_temp.id('order');

select is(pg_temp.invoices_of(pg_temp.id('order')), 1::bigint, 'A new order gets exactly one invoice');
select results_eq(
  format($$ select status::text, invoice_number, customer_id, notes from public.invoices where id = %L $$, pg_temp.id('inv')),
  format($$ values ('draft'::text, null::text, %L::uuid, 'For order ' || %L) $$,
    pg_temp.id('cust'), (select order_number from public.orders where id = pg_temp.id('order'))),
  'It is a draft (no number yet) for the same customer, noting the order'
);
select results_eq(
  format($$ select description, quantity, unit_price from public.invoice_items where invoice_id = %L order by position $$, pg_temp.id('inv')),
  $$ values ('Agbada – Cream lace'::text, 2, 35000.50::numeric), ('Cap', 1, 30000) $$,
  'The draft copies the order items with exact prices'
);
select is(
  (select sum(quantity * unit_price) from public.invoice_items where invoice_id = pg_temp.id('inv')),
  (select total_amount from public.orders_with_totals where id = pg_temp.id('order')),
  'The draft lines add up to the order total'
);

-- Same request again (double click / retry)
select is(
  public.create_order(pg_temp.id('cust'), null, public.lagos_today(), null, null,
    '[{"category":"Agbada","quantity":1,"unit_price":"1"}]'::jsonb, '77777777-7777-4777-8777-000000000001'),
  pg_temp.id('order'),
  'A repeated submit returns the same order'
);
select is(pg_temp.invoices_of(pg_temp.id('order')), 1::bigint, '... and creates no second invoice');
select is((select count(*) from public.orders where customer_id = pg_temp.id('cust')), 1::bigint, '... and no second order');

-- A failed order saves nothing
create temporary table before_counts on commit drop as
  select (select count(*) from public.orders) as orders, (select count(*) from public.invoices) as invoices;
grant all on before_counts to authenticated;
select throws_ok(
  format($$ select public.create_order(%L, null, public.lagos_today(), null, null,
    '[{"category":"Agbada","quantity":1,"unit_price":"10.555"}]'::jsonb) $$, pg_temp.id('cust')),
  '22023', null,
  'An order with an invalid price is refused'
);
select results_eq(
  $$ select (select count(*) from public.orders), (select count(*) from public.invoices) $$,
  $$ select orders, invoices from before_counts $$,
  '... and leaves neither an order nor an invoice behind'
);

select throws_ok(
  format($$ select public.create_invoice_from_order(%L) $$, pg_temp.id('order')),
  '23505', null,
  'The "Create invoice" route refuses a second invoice for the order'
);

-- -----------------------------------------------------------------------------
-- Editing the order refreshes the draft's items only
-- -----------------------------------------------------------------------------
select public.update_invoice_draft(pg_temp.id('inv'), public.lagos_today(), public.lagos_today() + 7, '500', 'Wedding order',
  '[{"description":"Edited by hand","quantity":"1","unit_price":"1"}]'::jsonb);

select lives_ok(
  format($$ select public.update_order(%L, null, public.lagos_today(), null, 'Rush',
    '[{"category":"Agbada","description":"Cream lace","quantity":3,"unit_price":"35000.50"},
      {"category":"Kaftan","quantity":1,"unit_price":"20000"}]'::jsonb) $$, pg_temp.id('order')),
  'Owner can edit the order'
);
select results_eq(
  format($$ select description, quantity, unit_price from public.invoice_items where invoice_id = %L order by position $$, pg_temp.id('inv')),
  $$ values ('Agbada – Cream lace'::text, 3, 35000.50::numeric), ('Kaftan', 1, 20000) $$,
  'The draft invoice now has the edited order items'
);
select results_eq(
  format($$ select discount_amount, due_date, notes from public.invoices where id = %L $$, pg_temp.id('inv')),
  $$ values (500::numeric, public.lagos_today() + 7, 'Wedding order'::text) $$,
  'The draft keeps its own discount, due date and notes'
);
select is(pg_temp.invoices_of(pg_temp.id('order')), 1::bigint, 'Editing creates no new invoice');

-- -----------------------------------------------------------------------------
-- Once issued, the invoice never follows the order
-- -----------------------------------------------------------------------------
select isnt(public.issue_invoice(pg_temp.id('inv')), null, 'The draft can be issued as usual');
select lives_ok(
  format($$ select public.update_order(%L, null, public.lagos_today(), null, null,
    '[{"category":"Agbada","quantity":1,"unit_price":"1"}]'::jsonb) $$, pg_temp.id('order')),
  'The order can still be edited while it is open'
);
select results_eq(
  format($$ select description, quantity, unit_price from public.invoice_items where invoice_id = %L order by position $$, pg_temp.id('inv')),
  $$ values ('Agbada – Cream lace'::text, 3, 35000.50::numeric), ('Kaftan', 1, 20000) $$,
  'The issued invoice keeps its items'
);
select results_eq(
  format($$ select status::text, total_amount from public.invoices where id = %L $$, pg_temp.id('inv')),
  $$ values ('issued'::text, 124501.50::numeric) $$,
  'The issued invoice keeps its status and total (125,001.50 - 500 discount)'
);
select throws_ok(
  format($$ select public.set_order_status(%L, 'cancelled') $$, pg_temp.id('order')),
  '22023', null,
  'An order with an issued invoice still cannot be cancelled'
);
select results_eq(
  format($$ select o.status::text, i.status::text from public.orders o join public.invoices i on i.order_id = o.id where o.id = %L $$, pg_temp.id('order')),
  $$ values ('pending'::text, 'issued'::text) $$,
  '... and nothing changed'
);

-- -----------------------------------------------------------------------------
-- Cancelling an order discards its draft
-- -----------------------------------------------------------------------------
insert into ids values ('order2', public.create_order(pg_temp.id('cust'), null, public.lagos_today(), null, null,
  '[{"category":"Shirt","quantity":1,"unit_price":"8000"}]'::jsonb));
select is(pg_temp.invoices_of(pg_temp.id('order2')), 1::bigint, 'Second order has its draft');
select lives_ok(
  format($$ select public.set_order_status(%L, 'cancelled') $$, pg_temp.id('order2')),
  'An order with only a draft invoice can be cancelled'
);
select is(pg_temp.invoices_of(pg_temp.id('order2')), 0::bigint, '... and its draft invoice is discarded');

-- A refused status change discards nothing
insert into ids values ('order3', public.create_order(pg_temp.id('cust'), null, public.lagos_today(), null, null,
  '[{"category":"Shirt","quantity":1,"unit_price":"8000"}]'::jsonb));
select public.set_order_status(pg_temp.id('order3'), 'in_progress');
select public.set_order_status(pg_temp.id('order3'), 'completed');
select public.set_order_status(pg_temp.id('order3'), 'delivered');
select throws_ok(
  format($$ select public.set_order_status(%L, 'cancelled') $$, pg_temp.id('order3')),
  '22023', null,
  'A delivered order cannot be cancelled'
);
select is(pg_temp.invoices_of(pg_temp.id('order3')), 1::bigint, '... and keeps its draft invoice');

-- -----------------------------------------------------------------------------
-- A discarded draft is not recreated by edits; "Create invoice" still works
-- -----------------------------------------------------------------------------
insert into ids values ('order4', public.create_order(pg_temp.id('cust'), null, public.lagos_today(), null, null,
  '[{"category":"Senator","quantity":1,"unit_price":"15000"}]'::jsonb));
select public.discard_invoice_draft((select id from public.invoices where order_id = pg_temp.id('order4')));
select public.update_order(pg_temp.id('order4'), null, public.lagos_today(), null, null,
  '[{"category":"Senator","quantity":2,"unit_price":"15000"}]'::jsonb);
select is(pg_temp.invoices_of(pg_temp.id('order4')), 0::bigint, 'Editing an order whose draft was discarded creates none');
select lives_ok(
  format($$ select public.create_invoice_from_order(%L) $$, pg_temp.id('order4')),
  '"Create invoice" makes one for an order without an invoice'
);

-- -----------------------------------------------------------------------------
-- Isolation and permissions
-- -----------------------------------------------------------------------------
select is((select count(*) from public.invoices where id = pg_temp.id('inv_b')), 0::bigint,
  'Another business''s automatic invoice is invisible');
select throws_ok(
  format($$ select public.create_order_invoice_draft(current_business_id(), %L) $$, pg_temp.id('order')),
  '42501', null,
  'The internal draft helper cannot be called directly'
);

select * from finish();
rollback;
