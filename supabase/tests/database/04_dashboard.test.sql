-- =============================================================================
-- Milestone 4 tests (pgTAP): dashboard_summary()
-- Run with:  pnpm db:test   (= supabase test db)
-- Everything runs in a transaction and is rolled back.
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(37);

insert into auth.users (id, email, aud, role)
values
  ('a4a4a4a4-0000-0000-0000-000000000001', 'm4-owner-a@test.local', 'authenticated', 'authenticated'),
  ('b4b4b4b4-0000-0000-0000-000000000002', 'm4-owner-b@test.local', 'authenticated', 'authenticated'),
  ('c4c4c4c4-0000-0000-0000-000000000003', 'm4-no-business@test.local', 'authenticated', 'authenticated');

create or replace function pg_temp.act_as(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated, anon;

-- -----------------------------------------------------------------------------
-- Function definition and privileges
-- -----------------------------------------------------------------------------
select is(
  (select prosecdef from pg_proc where oid = 'public.dashboard_summary()'::regprocedure),
  false, 'dashboard_summary is SECURITY INVOKER');
select is(
  (select provolatile::text from pg_proc where oid = 'public.dashboard_summary()'::regprocedure),
  's', 'dashboard_summary is STABLE (read-only)');
select ok(
  (select proconfig @> array['search_path=""'] from pg_proc where oid = 'public.dashboard_summary()'::regprocedure),
  'dashboard_summary pins an empty search_path');
select is(has_function_privilege('anon', 'public.dashboard_summary()', 'execute'), false,
  'anon cannot execute dashboard_summary');
select is(has_function_privilege('authenticated', 'public.dashboard_summary()', 'execute'), true,
  'authenticated can execute dashboard_summary');

set local role authenticated;

-- -----------------------------------------------------------------------------
-- A signed-in user without a business is refused
-- -----------------------------------------------------------------------------
select pg_temp.act_as('c4c4c4c4-0000-0000-0000-000000000003');
select throws_ok($$ select * from public.dashboard_summary() $$, '42501',
  null, 'a user without a business is refused');

-- -----------------------------------------------------------------------------
-- Owner B: a business with its own records (must never leak into A's numbers)
-- -----------------------------------------------------------------------------
select pg_temp.act_as('b4b4b4b4-0000-0000-0000-000000000002');
insert into ids values ('biz_b', public.create_business('Shop B'));
insert into public.customers (full_name, gender) values ('Bisi B', 'female');
insert into ids select 'cust_b', id from public.customers where full_name = 'Bisi B';
insert into ids values ('order_b', public.create_order(
  (select id from ids where name = 'cust_b'), null, public.lagos_today() - 5, public.lagos_today() - 1, null,
  '[{"category":"Gown","quantity":1,"unit_price":"99999"}]'::jsonb));
insert into ids values ('inv_b', public.create_invoice_draft(
  (select id from ids where name = 'cust_b'), public.lagos_today() - 5, public.lagos_today() - 1, '0', null,
  '[{"description":"Gown","quantity":"1","unit_price":"99999"}]'::jsonb));
select public.issue_invoice((select id from ids where name = 'inv_b'));

-- Snapshot of B's dashboard before A exists
create temporary table b_before on commit drop as select * from public.dashboard_summary();
grant all on b_before to authenticated;

-- -----------------------------------------------------------------------------
-- Owner A: a deliberate mix of records
-- -----------------------------------------------------------------------------
select pg_temp.act_as('a4a4a4a4-0000-0000-0000-000000000001');
insert into ids values ('biz_a', public.create_business('Ade Couture'));

select is((select customers_active from public.dashboard_summary()), 0, 'new business: 0 customers');
select is((select outstanding_total from public.dashboard_summary()), '0.00', 'new business: nothing outstanding');
select is((select orders_total from public.dashboard_summary()), 0, 'new business: 0 orders');

insert into public.customers (full_name, gender) values ('Ade One', 'male'), ('Ada Two', 'female'), ('Old Three', 'male');
insert into ids select 'c1', id from public.customers where full_name = 'Ade One';
insert into ids select 'c2', id from public.customers where full_name = 'Ada Two';
update public.customers set archived_at = now() where full_name = 'Old Three';

-- Orders: overdue delivery, due in 3 days, due in 7 days (edge), due in 8 days (outside),
-- no date, completed overdue, delivered, cancelled
insert into ids values ('o_overdue', public.create_order((select id from ids where name = 'c1'), null,
  public.lagos_today() - 10, public.lagos_today() - 2, null, '[{"category":"Agbada","quantity":1,"unit_price":"10000"}]'::jsonb));
insert into ids values ('o_3d', public.create_order((select id from ids where name = 'c1'), null,
  public.lagos_today(), public.lagos_today() + 3, null, '[{"category":"Kaftan","quantity":1,"unit_price":"10000"}]'::jsonb));
insert into ids values ('o_7d', public.create_order((select id from ids where name = 'c2'), null,
  public.lagos_today(), public.lagos_today() + 7, null, '[{"category":"Gown","quantity":1,"unit_price":"10000"}]'::jsonb));
insert into ids values ('o_8d', public.create_order((select id from ids where name = 'c2'), null,
  public.lagos_today(), public.lagos_today() + 8, null, '[{"category":"Skirt","quantity":1,"unit_price":"10000"}]'::jsonb));
insert into ids values ('o_nodate', public.create_order((select id from ids where name = 'c2'), null,
  public.lagos_today(), null, null, '[{"category":"Shirt","quantity":1,"unit_price":"10000"}]'::jsonb));
insert into ids values ('o_done_late', public.create_order((select id from ids where name = 'c1'), null,
  public.lagos_today() - 10, public.lagos_today() - 1, null, '[{"category":"Trouser","quantity":1,"unit_price":"10000"}]'::jsonb));
insert into ids values ('o_delivered', public.create_order((select id from ids where name = 'c1'), null,
  public.lagos_today() - 10, public.lagos_today() - 3, null, '[{"category":"Cap","quantity":1,"unit_price":"10000"}]'::jsonb));
insert into ids values ('o_cancelled', public.create_order((select id from ids where name = 'c2'), null,
  public.lagos_today(), public.lagos_today() + 1, null, '[{"category":"Wrapper","quantity":1,"unit_price":"10000"}]'::jsonb));

select public.set_order_status((select id from ids where name = 'o_3d'), 'in_progress');
select public.set_order_status((select id from ids where name = 'o_done_late'), 'in_progress');
select public.set_order_status((select id from ids where name = 'o_done_late'), 'completed');
select public.set_order_status((select id from ids where name = 'o_delivered'), 'in_progress');
select public.set_order_status((select id from ids where name = 'o_delivered'), 'completed');
select public.set_order_status((select id from ids where name = 'o_delivered'), 'delivered');
select public.set_order_status((select id from ids where name = 'o_cancelled'), 'cancelled');

-- Every order now gets a draft invoice automatically (20261212150000). This
-- test counts its own invoices below, so discard the orders' drafts first.
select public.discard_invoice_draft(i.id) from public.invoices i where i.status = 'draft' and i.order_id is not null;

-- Invoices:
--   draft (not outstanding), unpaid 50,000.10, partially paid 100,000 (40,000 paid),
--   overdue 25,000.55, paid 10,000, void 70,000, reversed-payment 20,000 (counts as unpaid)
create or replace function pg_temp.inv(p_name text, p_cust text, p_issue date, p_due date, p_price text, p_issue_it boolean)
returns void language plpgsql as $$
begin
  insert into ids values (p_name, public.create_invoice_draft(
    (select id from ids where name = p_cust), p_issue, p_due, '0', null,
    jsonb_build_array(jsonb_build_object('description', p_name, 'quantity', '1', 'unit_price', p_price))));
  if p_issue_it then
    perform public.issue_invoice((select id from ids where name = p_name));
  end if;
end $$;

select pg_temp.inv('i_draft',    'c1', public.lagos_today(),      null,                      '5000',     false);
select pg_temp.inv('i_unpaid',   'c1', public.lagos_today(),      public.lagos_today() + 14, '50000.10', true);
select pg_temp.inv('i_partial',  'c2', public.lagos_today(),      null,                      '100000',   true);
select pg_temp.inv('i_overdue',  'c2', public.lagos_today() - 20, public.lagos_today() - 1,  '25000.55', true);
select pg_temp.inv('i_paid',     'c1', public.lagos_today(),      null,                      '10000',    true);
select pg_temp.inv('i_void',     'c1', public.lagos_today(),      null,                      '70000',    true);
select pg_temp.inv('i_reversed', 'c2', public.lagos_today(),      null,                      '20000',    true);

select public.record_payment((select id from ids where name = 'i_partial'), '40000', 'bank_transfer', now(), 'TRF-1', null);
select public.record_payment((select id from ids where name = 'i_paid'), '10000', 'cash', now(), null, null);
insert into ids select 'p_rev', (public.record_payment((select id from ids where name = 'i_reversed'), '20000', 'pos', now(), 'POS-1', null) ->> 'payment_id')::uuid;
select public.reverse_payment((select id from ids where name = 'p_rev'), 'Card charge failed');
select public.void_invoice((select id from ids where name = 'i_void'), 'Raised in error');

create temporary table a_sum on commit drop as select * from public.dashboard_summary();
grant all on a_sum to authenticated;

-- -----------------------------------------------------------------------------
-- Owner A's values
-- -----------------------------------------------------------------------------
select is((select today from a_sum), public.lagos_today(), 'today is the Lagos date');
select is((select customers_active from a_sum), 2, 'active customers exclude archived');
select is((select customers_archived from a_sum), 1, 'archived customers counted separately');
select is((select orders_total from a_sum), 8, 'all orders counted');
select is((select orders_active from a_sum), 5, 'active = pending + in progress');
select is((select orders_completed from a_sum), 1, 'completed (ready, not yet delivered)');
select is((select orders_delivered from a_sum), 1, 'delivered');
select is((select orders_cancelled from a_sum), 1, 'cancelled');
select is((select deliveries_overdue from a_sum), 2,
  'overdue deliveries: past date and not delivered/cancelled (includes completed)');
select is((select deliveries_next_7_days from a_sum), 2,
  'next 7 days: today..today+7 inclusive; day 8, undated and cancelled excluded');
select is((select invoices_draft from a_sum), 1, 'drafts counted');
select is((select invoices_open from a_sum), 4, 'open = issued with a balance (unpaid, partial, overdue, reversed)');
select is((select invoices_unpaid from a_sum), 2, 'unpaid includes the invoice whose payment was reversed');
select is((select invoices_partially_paid from a_sum), 1, 'partially paid');
select is((select invoices_overdue from a_sum), 1, 'overdue');
select is((select outstanding_total from a_sum), '155000.65',
  'outstanding = 50,000.10 + 60,000 + 25,000.55 + 20,000 exactly (drafts, void and paid excluded)');
select is((select overdue_total from a_sum), '25000.55', 'overdue amount exact');

-- Matches the same view the invoice pages use
select is(
  (select outstanding_total from a_sum),
  (select coalesce(sum(balance_due), 0)::numeric(16, 2)::text
     from public.invoices_with_balance where status = 'issued' and balance_due > 0),
  'outstanding total equals the invoice list balances');
select is(
  (select orders_active + orders_completed + orders_delivered + orders_cancelled from a_sum),
  (select orders_total from a_sum), 'order status counts add up to the total');

-- -----------------------------------------------------------------------------
-- Cross-business isolation
-- -----------------------------------------------------------------------------
select pg_temp.act_as('b4b4b4b4-0000-0000-0000-000000000002');
select results_eq(
  $$ select * from public.dashboard_summary() $$,
  $$ select * from b_before $$,
  'owner B''s dashboard is unchanged by everything owner A created');
select is((select customers_active from public.dashboard_summary()), 1, 'owner B sees only their 1 customer');
select is((select outstanding_total from public.dashboard_summary()), '99999.00', 'owner B sees only their own balance');
select is((select deliveries_overdue from public.dashboard_summary()), 1, 'owner B sees only their own overdue delivery');

-- A's totals do not include B's ₦99,999 invoice or B's order
select pg_temp.act_as('a4a4a4a4-0000-0000-0000-000000000001');
select results_eq(
  $$ select * from public.dashboard_summary() $$,
  $$ select * from a_sum $$,
  'owner A''s dashboard is stable and excludes owner B');

-- Second guard: even as a role that bypasses RLS, the explicit business filter
-- keeps the numbers to the caller's own business
reset role;
select results_eq(
  $$ select * from public.dashboard_summary() $$,
  $$ select * from a_sum $$,
  'explicit business filter isolates owner A even when RLS is bypassed');
set local role authenticated;

-- -----------------------------------------------------------------------------
-- Anonymous callers are refused
-- -----------------------------------------------------------------------------
set local role anon;
select throws_ok($$ select * from public.dashboard_summary() $$, '42501',
  null, 'anon is refused (no execute privilege)');
set local role authenticated;

-- Calling the function changed nothing
select is((select count(*)::int from public.orders), 8, 'reading the dashboard did not change orders');
select is((select count(*)::int from public.payments), 3, 'reading the dashboard did not change payments');

select * from finish();
rollback;
