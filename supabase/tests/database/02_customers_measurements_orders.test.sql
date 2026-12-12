-- =============================================================================
-- Milestone 2 tests (pgTAP): customers, measurements, orders
-- Run locally with:  pnpm db:test   (= supabase test db)
-- Everything runs in a transaction and is rolled back.
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(67);

-- -----------------------------------------------------------------------------
-- Fixtures: owners A and B, each with a business
-- -----------------------------------------------------------------------------
insert into auth.users (id, email, aud, role)
values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'm2-owner-a@test.local', 'authenticated', 'authenticated'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'm2-owner-b@test.local', 'authenticated', 'authenticated');

create or replace function pg_temp.act_as(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated, anon;

set local role authenticated;

select pg_temp.act_as('bbbbbbbb-0000-0000-0000-000000000002');
insert into ids values ('biz_b', public.create_business('Shop B'));
insert into public.customers (full_name, gender, phone) values ('Bola B', 'female', '08030000000');
insert into ids select 'cust_b', id from public.customers where full_name = 'Bola B';

select pg_temp.act_as('aaaaaaaa-0000-0000-0000-000000000001');
insert into ids values ('biz_a', public.create_business('Shop A'));

-- -----------------------------------------------------------------------------
-- Measurement fields
-- -----------------------------------------------------------------------------
select results_eq(
  $$ select count(*)::int from public.measurement_templates where is_default and archived_at is null $$,
  $$ values (14) $$,
  'A new business gets the 14 default garment measurement fields'
);

select lives_ok(
  $$ insert into public.measurement_templates (name, sort_order) values ('Agbada length', 130) $$,
  'Owner can add a custom measurement field'
);
insert into ids select 'tpl_custom', id from public.measurement_templates where name = 'Agbada length';
insert into ids select 'tpl_chest', id from public.measurement_templates where name = 'Chest';
insert into ids select 'tpl_waist', id from public.measurement_templates where name = 'Waist';

select throws_ok(
  $$ insert into public.measurement_templates (name) values ('  agbada LENGTH ') $$,
  '23505', null,
  'Two active fields cannot share a name'
);

select throws_ok(
  $$ delete from public.measurement_templates where name = 'Knee' $$,
  '42501', null,
  'Measurement fields cannot be deleted'
);

-- -----------------------------------------------------------------------------
-- Customers
-- -----------------------------------------------------------------------------
select lives_ok(
  $$ insert into public.customers (full_name, gender, phone, email) values ('Ade Ade', 'male', '0801 234 5678', 'ade@example.ng') $$,
  'Owner can add a customer'
);
insert into ids select 'cust_a', id from public.customers where full_name = 'Ade Ade';
insert into public.customers (full_name, gender, phone) values ('Chi Chi', 'female', '08099999999');
insert into ids select 'cust_a2', id from public.customers where full_name = 'Chi Chi';

select is(
  (select business_id from public.customers where full_name = 'Ade Ade'),
  (select id from ids where name = 'biz_a'),
  'A new customer is assigned to the owner''s business automatically'
);

select is(
  (select phone_digits from public.customers where full_name = 'Ade Ade'),
  '08012345678',
  'Phone digits are stored for duplicate checks'
);

select lives_ok(
  $$ insert into public.customers (full_name, gender) values ('No Phone', 'female') $$,
  'Phone number is optional'
);

select throws_ok(
  $$ insert into public.customers (full_name, phone) values ('No Gender', '08022222222') $$,
  '23502', null,
  'Gender is required'
);

select throws_ok(
  $$ insert into public.customers (full_name, gender) values ('Bad Gender', 'other') $$,
  '23514', null,
  'Gender must be male or female'
);

select throws_ok(
  format($$ insert into public.customers (business_id, full_name, gender, phone) values (%L, 'Sneaky', 'male', '08011111111') $$,
    (select id from ids where name = 'biz_b')),
  '42501', null,
  'Owner cannot create a customer in another business'
);

select is_empty(
  format($$ select * from public.customers where id = %L $$, (select id from ids where name = 'cust_b')),
  'Owner A cannot read Owner B''s customer'
);

select is_empty(
  format($$ update public.customers set full_name = 'Hacked' where id = %L returning id $$,
    (select id from ids where name = 'cust_b')),
  'Owner A cannot update Owner B''s customer'
);

select throws_ok(
  format($$ delete from public.customers where id = %L $$, (select id from ids where name = 'cust_a')),
  '42501', null,
  'Customers cannot be deleted (archive instead)'
);

-- -----------------------------------------------------------------------------
-- Measurements: immutable history with name snapshots
-- -----------------------------------------------------------------------------
select lives_ok(
  format($$ insert into ids values ('prof_1', public.create_measurement_profile(%L, public.lagos_today() - 30, 'First fitting',
    jsonb_build_array(
      jsonb_build_object('template_id', %L, 'value', '102.5'),
      jsonb_build_object('template_id', %L, 'value', '150.0')))) $$,
    (select id from ids where name = 'cust_a'),
    (select id from ids where name = 'tpl_chest'),
    (select id from ids where name = 'tpl_custom')),
  'Owner can record a measurement set, including a custom field'
);

select results_eq(
  format($$ select field_name, unit, value from public.measurement_values where profile_id = %L order by sort_order $$,
    (select id from ids where name = 'prof_1')),
  $$ values ('Chest'::text, 'cm'::text, 102.5::numeric(6,1)), ('Agbada length', 'cm', 150.0) $$,
  'Values store the field name, unit and exact value'
);

update public.measurement_templates set name = 'Chest (full)' where id = (select id from ids where name = 'tpl_chest');
update public.measurement_templates set archived_at = now() where id = (select id from ids where name = 'tpl_custom');

select results_eq(
  format($$ select field_name from public.measurement_values where profile_id = %L order by sort_order $$,
    (select id from ids where name = 'prof_1')),
  $$ values ('Chest'::text), ('Agbada length') $$,
  'Renaming or hiding a field does not change stored history'
);

select throws_ok(
  format($$ select public.create_measurement_profile(%L, public.lagos_today(), null,
    jsonb_build_array(jsonb_build_object('template_id', %L, 'value', '10'))) $$,
    (select id from ids where name = 'cust_a'), (select id from ids where name = 'tpl_custom')),
  '22023', null,
  'A hidden field cannot be used for new measurements'
);

select throws_ok(
  format($$ select public.create_measurement_profile(%L, public.lagos_today() + 1, null,
    jsonb_build_array(jsonb_build_object('template_id', %L, 'value', '10'))) $$,
    (select id from ids where name = 'cust_a'), (select id from ids where name = 'tpl_chest')),
  '22023', null,
  'Measurement dates cannot be in the future'
);

select throws_ok(
  format($$ select public.create_measurement_profile(%L, public.lagos_today(), null,
    jsonb_build_array(jsonb_build_object('template_id', %L, 'value', '0'))) $$,
    (select id from ids where name = 'cust_a'), (select id from ids where name = 'tpl_chest')),
  '23514', null,
  'Zero or negative measurements are rejected'
);

select throws_ok(
  format($$ select public.create_measurement_profile(%L, public.lagos_today(), null, '[]'::jsonb) $$,
    (select id from ids where name = 'cust_a')),
  '22023', null,
  'A measurement set needs at least one value'
);

select throws_ok(
  format($$ select public.create_measurement_profile(%L, public.lagos_today(), null,
    jsonb_build_array(jsonb_build_object('template_id', %L, 'value', '10'))) $$,
    (select id from ids where name = 'cust_b'), (select id from ids where name = 'tpl_chest')),
  'P0002', null,
  'Owner A cannot measure Owner B''s customer'
);

select throws_ok(
  format($$ update public.measurement_values set value = 1 where profile_id = %L $$,
    (select id from ids where name = 'prof_1')),
  '42501', null,
  'Owners cannot edit stored measurement values'
);

select throws_ok(
  format($$ insert into public.measurement_profiles (business_id, customer_id, measured_on) values (%L, %L, current_date) $$,
    (select id from ids where name = 'biz_a'), (select id from ids where name = 'cust_a')),
  '42501', null,
  'Measurement sets can only be created through create_measurement_profile()'
);

-- Even the database owner cannot rewrite history.
reset role;
select throws_ok(
  format($$ update public.measurement_values set value = 1 where profile_id = %L $$,
    (select id from ids where name = 'prof_1')),
  '42501', null,
  'History is protected even from the database owner (UPDATE)'
);
select throws_ok(
  format($$ delete from public.measurement_profiles where id = %L $$, (select id from ids where name = 'prof_1')),
  '42501', null,
  'History is protected even from the database owner (DELETE)'
);
select throws_ok(
  $$ truncate public.measurement_values $$,
  '42501', null,
  'History is protected even from the database owner (TRUNCATE)'
);
select throws_ok(
  format($$ insert into public.measurement_values (business_id, profile_id, template_id, field_name, unit, sort_order, value)
            values (%L, %L, %L, 'Chest', 'cm', 10, 99.55) $$,
    (select id from ids where name = 'biz_a'), (select id from ids where name = 'prof_1'),
    (select id from ids where name = 'tpl_waist')),
  '23514', null,
  'A measurement with 2 decimals is rejected by the column itself, not rounded'
);
set local role authenticated;
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-000000000001');

select throws_ok(
  format($$ select public.create_measurement_profile(%L, public.lagos_today(), null,
    jsonb_build_array(jsonb_build_object('template_id', %L, 'value', '102.55'))) $$,
    (select id from ids where name = 'cust_a'), (select id from ids where name = 'tpl_chest')),
  '22023', null,
  'Measurements with more than one decimal place are rejected, not rounded'
);

select throws_ok(
  format($$ select public.create_measurement_profile(%L, public.lagos_today(), null,
    jsonb_build_array(jsonb_build_object('template_id', %L, 'value', '10'),
                      jsonb_build_object('template_id', %L, 'value', '11'))) $$,
    (select id from ids where name = 'cust_a'), (select id from ids where name = 'tpl_chest'),
    (select id from ids where name = 'tpl_chest')),
  '22023', null,
  'The same field cannot appear twice in one measurement set'
);

-- A second customer of A has their own profile (used for a mismatch test)
insert into ids values ('prof_other', public.create_measurement_profile(
  (select id from ids where name = 'cust_a2'), public.lagos_today(), null,
  jsonb_build_array(jsonb_build_object('template_id', (select id from ids where name = 'tpl_waist'), 'value', '80'))));

-- -----------------------------------------------------------------------------
-- Orders: numbering, totals, profile references
-- -----------------------------------------------------------------------------
select lives_ok(
  format($$ insert into ids values ('order_1', public.create_order(%L, %L, public.lagos_today(), public.lagos_today() + 14, 'Wedding',
    '[{"category":"Agbada","description":"Cream lace","quantity":2,"unit_price":"15000.50"},
      {"category":"Cap","quantity":1,"unit_price":"45000"}]'::jsonb)) $$,
    (select id from ids where name = 'cust_a'), (select id from ids where name = 'prof_1')),
  'Owner can create an order with several items'
);

select is(
  (select order_number from public.orders where id = (select id from ids where name = 'order_1')),
  'ORD-' || extract(year from public.lagos_today())::int || '-0001',
  'The first order of the year is ORD-YYYY-0001'
);

insert into ids values ('order_2', public.create_order(
  (select id from ids where name = 'cust_a'), null, public.lagos_today(), null, null,
  '[{"category":"Shirt","quantity":3,"unit_price":"0.10"}]'::jsonb));

select is(
  (select order_number from public.orders where id = (select id from ids where name = 'order_2')),
  'ORD-' || extract(year from public.lagos_today())::int || '-0002',
  'The next order gets the next number'
);

select results_eq(
  format($$ select total_amount, item_count from public.orders_with_totals where id = %L $$,
    (select id from ids where name = 'order_1')),
  $$ values (75001.00::numeric(16,2), 2) $$,
  'Order total is exact: 2 x 15,000.50 + 1 x 45,000 = 75,001.00'
);

select results_eq(
  format($$ select total_amount from public.orders_with_totals where id = %L $$,
    (select id from ids where name = 'order_2')),
  $$ values (0.30::numeric(16,2)) $$,
  'No floating-point drift: 3 x 0.10 = 0.30 exactly'
);

select throws_ok(
  format($$ select public.create_order(%L, %L, public.lagos_today(), null, null,
    '[{"category":"Shirt","quantity":1,"unit_price":"100"}]'::jsonb) $$,
    (select id from ids where name = 'cust_a'), (select id from ids where name = 'prof_other')),
  '22023', null,
  'An order cannot use another customer''s measurements'
);

select throws_ok(
  format($$ select public.create_measurement_profile(%L, public.lagos_today(), null,
    jsonb_build_array(jsonb_build_object('template_id', %L, 'value', '81')), %L) $$,
    (select id from ids where name = 'cust_a'), (select id from ids where name = 'tpl_waist'),
    (select id from ids where name = 'prof_other')),
  '22023', null,
  'A new measurement set cannot be based on another customer''s set'
);

select throws_ok(
  format($$ select public.create_order(%L, null, public.lagos_today(), null, null,
    '[{"category":"Shirt","quantity":1,"unit_price":"100.999"}]'::jsonb) $$,
    (select id from ids where name = 'cust_a')),
  '22023', null,
  'Prices with more than 2 decimal places are rejected, not rounded'
);

select throws_ok(
  format($$ select public.create_order(%L, null, public.lagos_today(), null, null,
    '[{"category":"Shirt","quantity":1,"unit_price":"100"}]'::jsonb) $$,
    (select id from ids where name = 'cust_b')),
  'P0002', null,
  'Owner A cannot create an order for Owner B''s customer'
);

-- Idempotent submit: the same request id returns the same order
insert into ids values ('order_idem', public.create_order(
  (select id from ids where name = 'cust_a2'), null, public.lagos_today(), null, null,
  '[{"category":"Kaftan","quantity":1,"unit_price":"20000"}]'::jsonb,
  '99999999-0000-0000-0000-000000000001'));

select is(
  public.create_order(
    (select id from ids where name = 'cust_a2'), null, public.lagos_today(), null, null,
    '[{"category":"Kaftan","quantity":1,"unit_price":"20000"}]'::jsonb,
    '99999999-0000-0000-0000-000000000001'),
  (select id from ids where name = 'order_idem'),
  'Submitting the same order twice returns the first order (no duplicate)'
);

select results_eq(
  format($$ select count(*)::int from public.orders where customer_id = %L $$,
    (select id from ids where name = 'cust_a2')),
  $$ values (1) $$,
  'Only one order exists after a repeated submit'
);

select is(
  (select order_number from public.orders where id = (select id from ids where name = 'order_idem')),
  'ORD-' || extract(year from public.lagos_today())::int || '-0003',
  'A repeated submit does not use up an order number'
);

-- Editing an open order replaces its items atomically and recalculates the total
select lives_ok(
  format($$ select public.update_order(%L, null, public.lagos_today(), public.lagos_today() + 7, 'Changed',
    '[{"category":"Kaftan","quantity":2,"unit_price":"12500.25"},{"category":"Cap","quantity":1,"unit_price":"5000"}]'::jsonb) $$,
    (select id from ids where name = 'order_idem')),
  'Owner can edit an open order and its items'
);

select results_eq(
  format($$ select total_amount, item_count from public.orders_with_totals where id = %L $$,
    (select id from ids where name = 'order_idem')),
  $$ values (30000.50::numeric(16,2), 2) $$,
  'Edited order total is recalculated exactly: 2 x 12,500.25 + 5,000 = 30,000.50'
);

select throws_ok(
  format($$ select public.update_order(%L, %L, public.lagos_today(), null, null,
    '[{"category":"Kaftan","quantity":1,"unit_price":"1"}]'::jsonb) $$,
    (select id from ids where name = 'order_idem'), (select id from ids where name = 'prof_1')),
  '22023', null,
  'Editing cannot attach another customer''s measurements'
);

select throws_ok(
  format($$ select public.create_order(%L, null, public.lagos_today(), public.lagos_today() - 1, null,
    '[{"category":"Shirt","quantity":1,"unit_price":"100"}]'::jsonb) $$,
    (select id from ids where name = 'cust_a')),
  '23514', null,
  'Delivery date cannot be before the order date'
);

select throws_ok(
  format($$ select public.create_order(%L, null, public.lagos_today(), null, null,
    '[{"category":"Shirt","quantity":0,"unit_price":"100"}]'::jsonb) $$,
    (select id from ids where name = 'cust_a')),
  '23514', null,
  'Item quantity must be at least 1'
);

select throws_ok(
  format($$ insert into public.orders (business_id, order_number, order_year, order_seq, customer_id, order_date)
            values (%L, 'ORD-2026-9999', 2026, 9999, %L, current_date) $$,
    (select id from ids where name = 'biz_a'), (select id from ids where name = 'cust_a')),
  '42501', null,
  'Orders can only be created through create_order()'
);

-- A newer measurement set does not change the order's measurement reference
insert into ids values ('prof_2', public.create_measurement_profile(
  (select id from ids where name = 'cust_a'), public.lagos_today(), 'Second fitting',
  jsonb_build_array(jsonb_build_object('template_id', (select id from ids where name = 'tpl_chest'), 'value', '104'))));

select is(
  (select measurement_profile_id from public.orders where id = (select id from ids where name = 'order_1')),
  (select id from ids where name = 'prof_1'),
  'Recording new measurements keeps the order on its original measurement set'
);

-- -----------------------------------------------------------------------------
-- Status workflow
-- -----------------------------------------------------------------------------
select throws_ok(
  format($$ select public.set_order_status(%L, 'delivered') $$, (select id from ids where name = 'order_1')),
  '22023', null,
  'Pending orders cannot jump straight to Delivered'
);

select lives_ok(
  format($$ select public.set_order_status(%L, 'in_progress');
            select public.set_order_status(%L, 'pending');
            select public.set_order_status(%L, 'in_progress');
            select public.set_order_status(%L, 'completed');
            select public.set_order_status(%L, 'delivered') $$,
    (select id from ids where name = 'order_1'), (select id from ids where name = 'order_1'),
    (select id from ids where name = 'order_1'), (select id from ids where name = 'order_1'),
    (select id from ids where name = 'order_1')),
  'Status moves forward, can step back once, and reaches Delivered'
);

select ok(
  (select delivered_at is not null and completed_at is not null from public.orders
   where id = (select id from ids where name = 'order_1')),
  'Completed and delivered times are recorded'
);

select throws_ok(
  format($$ select public.set_order_status(%L, 'in_progress') $$, (select id from ids where name = 'order_1')),
  '22023', null,
  'Delivered is final'
);

select throws_ok(
  format($$ select public.update_order(%L, null, public.lagos_today(), null, null,
    '[{"category":"Shirt","quantity":1,"unit_price":"1"}]'::jsonb) $$,
    (select id from ids where name = 'order_1')),
  '22023', null,
  'Delivered orders cannot be edited'
);

-- -----------------------------------------------------------------------------
-- Archiving keeps history and is reversible
-- -----------------------------------------------------------------------------
update public.customers set archived_at = now() where id = (select id from ids where name = 'cust_a');

select throws_ok(
  format($$ select public.create_order(%L, null, public.lagos_today(), null, null,
    '[{"category":"Shirt","quantity":1,"unit_price":"1"}]'::jsonb) $$,
    (select id from ids where name = 'cust_a')),
  'P0002', null,
  'Archived customers cannot get new orders'
);

select results_eq(
  format($$ select count(*)::int from public.orders where customer_id = %L $$, (select id from ids where name = 'cust_a')),
  $$ values (2) $$,
  'Archiving a customer keeps their orders'
);

select lives_ok(
  format($$ update public.customers set archived_at = null where id = %L $$, (select id from ids where name = 'cust_a')),
  'Archiving is reversible'
);

-- -----------------------------------------------------------------------------
-- Owner B cannot reach Owner A's orders
-- -----------------------------------------------------------------------------
select pg_temp.act_as('bbbbbbbb-0000-0000-0000-000000000002');

select is_empty($$ select * from public.orders_with_totals $$, 'Owner B sees none of Owner A''s orders');
select is_empty($$ select * from public.order_items $$, 'Owner B sees none of Owner A''s order items');
select is_empty($$ select * from public.measurement_values $$, 'Owner B sees none of Owner A''s measurements');

select throws_ok(
  format($$ select public.set_order_status(%L, 'cancelled') $$, (select id from ids where name = 'order_2')),
  'P0002', null,
  'Owner B cannot change the status of Owner A''s order'
);

select throws_ok(
  $$ select * from public.document_counters $$,
  '42501', null,
  'Nobody can read or edit the order number counters directly'
);

-- -----------------------------------------------------------------------------
-- Numbering restarts each year (counter is per business, kind and year)
-- -----------------------------------------------------------------------------
reset role;
select is(
  public.next_document_number((select id from ids where name = 'biz_a'), 'order', 2099),
  1,
  'A new year starts again at 1'
);

select is(
  public.format_order_number(2026, 12345),
  'ORD-2026-12345',
  'Order numbers past 9,999 are not truncated'
);

select throws_ok(
  format($$ insert into public.order_items (business_id, order_id, position, category, quantity, unit_price)
            values (%L, %L, 99, 'Direct', 1, 10.555) $$,
    (select id from ids where name = 'biz_a'), (select id from ids where name = 'order_2')),
  '23514', null,
  'A price with 3 decimals is rejected by the column itself (any write path), not rounded'
);

select is_empty(
  $$ select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('lagos_today', 'require_business_id', 'seed_default_measurement_templates',
         'handle_new_business', 'prevent_history_change', 'next_document_number', 'format_order_number',
         'is_valid_order_transition', 'orders_status_guard', 'assert_profile_for_customer',
         'replace_order_items', 'create_measurement_profile', 'create_order', 'update_order', 'set_order_status')
       and has_function_privilege('anon', p.oid, 'execute') $$,
  'Signed-out visitors cannot execute any Milestone 2 function'
);

select results_eq(
  $$ select data_type::text from information_schema.columns
     where table_schema = 'public' and table_name = 'orders'
       and column_name in ('order_date', 'expected_delivery_date') order by column_name $$,
  $$ values ('date'::text), ('date') $$,
  'Order and delivery dates are stored as date-only values'
);

select * from finish();
rollback;
