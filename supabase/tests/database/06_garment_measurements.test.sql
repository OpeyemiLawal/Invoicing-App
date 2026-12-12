-- =============================================================================
-- Garment-based measurements (pgTAP): garments, styles, style-specific values,
-- order item styles, isolation between businesses, immutable history.
-- Run with:  pnpm db:test   (= supabase test db)
-- Everything runs in a transaction and is rolled back.
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(43);

insert into auth.users (id, email, aud, role)
values
  ('a6a6a6a6-0000-0000-0000-000000000001', 'g-owner-a@test.local', 'authenticated', 'authenticated'),
  ('b6b6b6b6-0000-0000-0000-000000000002', 'g-owner-b@test.local', 'authenticated', 'authenticated');

create or replace function pg_temp.act_as(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated, anon;

set local role authenticated;

-- Owner B (for isolation checks)
select pg_temp.act_as('b6b6b6b6-0000-0000-0000-000000000002');
insert into ids values ('biz_b', public.create_business('Shop B'));
insert into ids select 'b_bootcut', s.id from public.measurement_styles s where s.name = 'Bootcut';
insert into ids select 'b_trousers', g.id from public.measurement_garments g where g.name = 'Trousers';

-- Owner A
select pg_temp.act_as('a6a6a6a6-0000-0000-0000-000000000001');
insert into ids values ('biz_a', public.create_business('Body Amor'));

-- -----------------------------------------------------------------------------
-- Default layout
-- -----------------------------------------------------------------------------
select results_eq(
  $$ select name from public.measurement_garments order by sort_order $$,
  $$ values ('Shirt / top'), ('Trousers') $$,
  'A new business gets the Shirt / top and Trousers garments');
select results_eq(
  $$ select g.name || ': ' || string_agg(s.name, ', ' order by s.sort_order)
     from public.measurement_styles s join public.measurement_garments g on g.id = s.garment_id
     group by g.name, g.sort_order order by g.sort_order $$,
  $$ values ('Shirt / top: Long sleeve, Short sleeve, 3/4 sleeve'), ('Trousers: Suit, Bootcut, Baggy, Straight') $$,
  'Default styles per garment');
select results_eq(
  $$ select name from public.measurement_templates where varies_by_style order by sort_order $$,
  $$ values ('Sleeve length'), ('Round sleeve'), ('Trouser length'), ('Bottom') $$,
  'Sleeve and trouser lengths vary by style');
select is((select count(*)::int from public.measurement_templates where garment_id is null), 0,
  'Every default field belongs to a garment');
select is((select count(*)::int from public.measurement_garments), 2, 'Owner A sees only their own garments');

insert into ids select 'shirt', id from public.measurement_garments where name = 'Shirt / top';
insert into ids select 'trousers', id from public.measurement_garments where name = 'Trousers';
insert into ids select 'long', id from public.measurement_styles where name = 'Long sleeve';
insert into ids select 'short', id from public.measurement_styles where name = 'Short sleeve';
insert into ids select 'bootcut', id from public.measurement_styles where name = 'Bootcut';
insert into ids select 'suit', id from public.measurement_styles where name = 'Suit';
insert into ids select 'chest', id from public.measurement_templates where name = 'Chest';
insert into ids select 'sleeve', id from public.measurement_templates where name = 'Sleeve length';
insert into ids select 'tlength', id from public.measurement_templates where name = 'Trouser length';
insert into ids select 'waist', id from public.measurement_templates where name = 'Waist';

create or replace function pg_temp.id(p text) returns uuid language sql as $$ select id from ids where name = p $$;
create or replace function pg_temp.v(p_template text, p_value text, p_style text default null) returns jsonb language sql as $$
  select jsonb_strip_nulls(jsonb_build_object('template_id', pg_temp.id(p_template), 'style_id', pg_temp.id(p_style), 'value', p_value))
$$;

insert into public.customers (full_name, gender) values ('Ada Obi', 'female');
insert into ids select 'cust', id from public.customers where full_name = 'Ada Obi';

-- -----------------------------------------------------------------------------
-- Saving style-specific measurements
-- -----------------------------------------------------------------------------
select lives_ok(
  format($$ insert into ids values ('set1', public.create_measurement_profile(%L, public.lagos_today(), null, %L::jsonb)) $$,
    pg_temp.id('cust'),
    jsonb_build_array(pg_temp.v('chest', '102.5'), pg_temp.v('sleeve', '64', 'long'), pg_temp.v('sleeve', '24', 'short'),
                      pg_temp.v('waist', '86'), pg_temp.v('tlength', '106', 'bootcut'), pg_temp.v('tlength', '104', 'suit'))),
  'A set can hold one value per style for the same field');

select results_eq(
  $$ select field_name, coalesce(style_name, '-'), garment_name, value::text from public.measurement_values
     where profile_id = (select id from ids where name = 'set1') order by sort_order, style_sort nulls first $$,
  $$ values ('Chest', '-', 'Shirt / top', '102.5'), ('Sleeve length', 'Long sleeve', 'Shirt / top', '64'),
            ('Sleeve length', 'Short sleeve', 'Shirt / top', '24'), ('Waist', '-', 'Trousers', '86'),
            ('Trouser length', 'Suit', 'Trousers', '104'), ('Trouser length', 'Bootcut', 'Trousers', '106') $$,
  'Values keep the garment and style names as they were when measured');

create or replace function pg_temp.try_set(p_values jsonb) returns text language sql as $$
  select format($q$ select public.create_measurement_profile(%L, public.lagos_today(), null, %L::jsonb) $q$,
                (select id from ids where name = 'cust'), p_values)
$$;

select throws_ok(pg_temp.try_set(jsonb_build_array(pg_temp.v('sleeve', '64'))), '22023', null,
  'A field that varies by style needs a style');
select throws_ok(pg_temp.try_set(jsonb_build_array(pg_temp.v('chest', '100', 'long'))), '22023', null,
  'A field that does not vary by style cannot take a style');
select throws_ok(pg_temp.try_set(jsonb_build_array(pg_temp.v('sleeve', '64', 'bootcut'))), '22023', null,
  'A style from another garment is refused (no bootcut sleeve)');
select throws_ok(pg_temp.try_set(jsonb_build_array(pg_temp.v('sleeve', '64', 'long'), pg_temp.v('sleeve', '65', 'long'))), '22023', null,
  'The same field and style cannot appear twice');
select throws_ok(pg_temp.try_set(jsonb_build_array(pg_temp.v('chest', '1.25'))), '22023', null,
  'Measurements still allow at most one decimal place');
select throws_ok(pg_temp.try_set(jsonb_build_array(pg_temp.v('chest', '0'))), '23514', null,
  'Zero is still rejected');
select throws_ok(pg_temp.try_set(jsonb_build_array(jsonb_build_object('template_id', 'nope', 'value', '10'))), '22023', null,
  'A malformed field id is refused');

-- Another business's style
select throws_ok(
  pg_temp.try_set(jsonb_build_array(jsonb_build_object('template_id', pg_temp.id('tlength'), 'style_id', pg_temp.id('b_bootcut'), 'value', '100'))),
  '22023', null, 'Another business''s style is refused');

-- -----------------------------------------------------------------------------
-- Managing garments, styles and fields
-- -----------------------------------------------------------------------------
select lives_ok(
  $$ insert into public.measurement_garments (name, sort_order) values ('Agbada', 30) $$,
  'Owner can add a garment');
insert into ids select 'agbada', id from public.measurement_garments where name = 'Agbada';
select lives_ok(
  format($$ insert into public.measurement_styles (garment_id, name, sort_order) values (%L, 'Short', 10), (%L, 'Long', 20) $$,
    pg_temp.id('agbada'), pg_temp.id('agbada')),
  'Owner can add styles to it');
select lives_ok(
  format($$ insert into public.measurement_templates (garment_id, name, sort_order, varies_by_style) values (%L, 'Agbada length', 300, true) $$,
    pg_temp.id('agbada')),
  'Owner can add a field that varies by style');
select lives_ok(
  format($$ insert into public.measurement_templates (garment_id, name, sort_order) values (%L, 'Chest', 310) $$, pg_temp.id('agbada')),
  'The same field name can exist in another garment');
select throws_ok(
  format($$ insert into public.measurement_templates (garment_id, name) values (%L, ' chest ') $$, pg_temp.id('shirt')),
  '23505', null, 'Field names are unique within a garment');
select throws_ok(
  format($$ insert into public.measurement_styles (garment_id, name) values (%L, 'long SLEEVE') $$, pg_temp.id('shirt')),
  '23505', null, 'Style names are unique within a garment');
select lives_ok(
  format($$ insert into public.measurement_styles (garment_id, name) values (%L, 'Slim') $$, pg_temp.id('trousers')),
  'The same style name can be used in another garment''s list');
select throws_ok(
  $$ insert into public.measurement_templates (name, varies_by_style) values ('Floating', true) $$,
  '23514', null, 'A field that varies by style must belong to a garment');
select throws_ok(
  format($$ insert into public.measurement_styles (garment_id, name) values (%L, 'Sneaky') $$, pg_temp.id('b_trousers')),
  '23503', null, 'Owner A cannot add a style to owner B''s garment');

-- Changing what a field means is not allowed (would rewrite history's meaning)
select throws_ok(
  format($$ update public.measurement_templates set varies_by_style = false where id = %L $$, pg_temp.id('sleeve')),
  '42501', null, 'Owners cannot change whether a field varies by style');
reset role;
select throws_ok(
  format($$ update public.measurement_templates set garment_id = %L where id = %L $$, pg_temp.id('trousers'), pg_temp.id('chest')),
  '22023', null, 'Even admins cannot move a field to another garment');
set local role authenticated;

-- Renaming and hiding never touch history
update public.measurement_styles set name = 'Full sleeve' where id = pg_temp.id('long');
select is(
  (select style_name from public.measurement_values where profile_id = pg_temp.id('set1') and style_id = pg_temp.id('long')),
  'Long sleeve', 'Renaming a style does not change recorded values');
update public.measurement_styles set archived_at = now() where id = pg_temp.id('short');
select throws_ok(pg_temp.try_set(jsonb_build_array(pg_temp.v('sleeve', '25', 'short'))), '22023', null,
  'A hidden style cannot be used for new measurements');
select is(
  (select count(*)::int from public.measurement_values where profile_id = pg_temp.id('set1')), 6,
  'Hiding a style keeps past values');
update public.measurement_garments set archived_at = now() where id = pg_temp.id('agbada');
select throws_ok(
  pg_temp.try_set(jsonb_build_array(jsonb_build_object('template_id',
    (select id from public.measurement_templates where name = 'Chest' and garment_id = pg_temp.id('agbada')), 'value', '100'))),
  '22023', null, 'Fields of a hidden garment cannot be used for new measurements');

select throws_ok(
  format($$ update public.measurement_values set value = 1 where profile_id = %L $$, pg_temp.id('set1')),
  '42501', null, 'Recorded values still cannot be edited');

-- -----------------------------------------------------------------------------
-- Order items with a style
-- -----------------------------------------------------------------------------
select lives_ok(
  format($$ insert into ids values ('order', public.create_order(%L, %L, public.lagos_today(), null, null, %L::jsonb)) $$,
    pg_temp.id('cust'), pg_temp.id('set1'),
    jsonb_build_array(
      jsonb_build_object('category', 'Trousers', 'description', 'Navy wool', 'quantity', 2, 'unit_price', '25000', 'style_id', pg_temp.id('bootcut')),
      jsonb_build_object('category', 'Shirt', 'quantity', 1, 'unit_price', '15000'))),
  'An order item can name a style');
select results_eq(
  format($$ select category, coalesce(garment_name, '-'), coalesce(style_name, '-') from public.order_items where order_id = %L order by position $$, pg_temp.id('order')),
  $$ values ('Trousers', 'Trousers', 'Bootcut'), ('Shirt', '-', '-') $$,
  'Order items keep the style and garment names');
select throws_ok(
  format($$ select public.create_order(%L, null, public.lagos_today(), null, null, %L::jsonb) $$,
    pg_temp.id('cust'),
    jsonb_build_array(jsonb_build_object('category', 'Trousers', 'quantity', 1, 'unit_price', '1', 'style_id', pg_temp.id('b_bootcut')))),
  '22023', null, 'Another business''s style cannot be used on an order');
select throws_ok(
  format($$ select public.create_order(%L, null, public.lagos_today(), null, null, %L::jsonb) $$,
    pg_temp.id('cust'),
    jsonb_build_array(jsonb_build_object('category', 'Trousers', 'quantity', 1, 'unit_price', '1', 'style_id', 'not-a-uuid'))),
  '22023', null, 'A malformed style id is refused');
select lives_ok(
  format($$ select public.update_order(%L, %L, public.lagos_today(), null, null, %L::jsonb) $$,
    pg_temp.id('order'), pg_temp.id('set1'),
    jsonb_build_array(jsonb_build_object('category', 'Trousers', 'quantity', 2, 'unit_price', '25000', 'style_id', pg_temp.id('short')))),
  'An order can keep a style that has since been hidden');
select lives_ok(
  format($$ select public.update_order(%L, %L, public.lagos_today(), null, null, %L::jsonb) $$,
    pg_temp.id('order'), pg_temp.id('set1'),
    jsonb_build_array(
      jsonb_build_object('category', 'Trousers', 'description', 'Navy wool', 'quantity', 2, 'unit_price', '25000', 'style_id', pg_temp.id('bootcut')),
      jsonb_build_object('category', 'Shirt', 'quantity', 1, 'unit_price', '15000'))),
  'Editing an order keeps styles');

-- The order's automatic draft invoice mentions the style, and followed the edit above
insert into ids select 'inv', i.id from public.invoices i where i.order_id = pg_temp.id('order') and i.status = 'draft';
select results_eq(
  format($$ select description from public.invoice_items where invoice_id = %L order by position $$, pg_temp.id('inv')),
  $$ values ('Trousers (Bootcut) – Navy wool'), ('Shirt') $$,
  'Invoice lines from an order include the style');

-- -----------------------------------------------------------------------------
-- Isolation
-- -----------------------------------------------------------------------------
select pg_temp.act_as('b6b6b6b6-0000-0000-0000-000000000002');
select is((select count(*)::int from public.measurement_garments), 2, 'Owner B sees only their own 2 garments');
select is((select count(*)::int from public.measurement_styles where name in ('Slim', 'Short', 'Long')), 0,
  'Owner B cannot see owner A''s styles');
select is((select count(*)::int from public.order_items), 0, 'Owner B cannot see owner A''s order items');
update public.measurement_styles set name = 'Hacked' where id = pg_temp.id('bootcut');
select pg_temp.act_as('a6a6a6a6-0000-0000-0000-000000000001');
select is((select name from public.measurement_styles where id = pg_temp.id('bootcut')), 'Bootcut',
  'Owner B cannot rename owner A''s styles');

set local role anon;
select throws_ok($$ select count(*) from public.measurement_garments $$, '42501', null,
  'Signed-out visitors cannot read garments');

select * from finish();
rollback;
