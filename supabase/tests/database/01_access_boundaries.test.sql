-- =============================================================================
-- Access boundary tests for Milestone 1 (pgTAP)
-- Run locally with:  pnpm db:test   (= supabase test db)
-- Everything runs in a transaction and is rolled back.
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(30);

-- -----------------------------------------------------------------------------
-- Fixtures: two owners (A and B), each with their own business
-- -----------------------------------------------------------------------------
insert into auth.users (id, email, aud, role)
values
  ('11111111-1111-1111-1111-111111111111', 'owner-a@test.local', 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'owner-b@test.local', 'authenticated', 'authenticated');

select ok(
  (select count(*) = 2 from public.profiles
   where id in ('11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222')),
  'A profile is created automatically for each new auth user'
);

-- Bucket configuration (checked as the database owner)
select results_eq(
  $$ select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'business-assets' $$,
  $$ values (false, 2097152::bigint, array['image/png','image/jpeg','image/webp']::text[]) $$,
  'Bucket is private, limited to 2 MB and PNG/JPEG/WebP'
);

-- Helper to act as a given user inside this transaction
create or replace function pg_temp.act_as(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated, anon;

-- Owner A creates a business
set local role authenticated;
select pg_temp.act_as('11111111-1111-1111-1111-111111111111');
insert into ids values ('a', public.create_business('Atelier A'));
select ok((select id from ids where name = 'a') is not null, 'Owner A can create a business');

select throws_ok(
  $$ select public.create_business('Second business') $$,
  '23505', null,
  'Owner A cannot create a second business'
);

select throws_ok(
  $$ select public.create_business('   ') $$,
  '22023', null,
  'A blank business name is rejected'
);

-- Owner B creates a business
select pg_temp.act_as('22222222-2222-2222-2222-222222222222');
insert into ids values ('b', public.create_business('Atelier B'));
select ok((select id from ids where name = 'b') is not null, 'Owner B can create a business');

-- -----------------------------------------------------------------------------
-- Owner A: own data is accessible
-- -----------------------------------------------------------------------------
select pg_temp.act_as('11111111-1111-1111-1111-111111111111');

select is(public.current_business_id(), (select id from ids where name = 'a'),
  'current_business_id() returns Owner A''s business');

select results_eq(
  $$ select business_name from public.business_settings $$,
  $$ values ('Atelier A'::text) $$,
  'Owner A sees only their own business settings'
);

select results_eq(
  $$ select count(*)::int from public.profiles $$,
  $$ values (1) $$,
  'Owner A sees only their own profile'
);

select lives_ok(
  $$ update public.business_settings set phone = '08012345678' where id = (select id from ids where name = 'a') $$,
  'Owner A can update their own business settings'
);

select results_eq(
  $$ select phone from public.business_settings $$,
  $$ values ('08012345678'::text) $$,
  'Owner A''s update was saved'
);

-- -----------------------------------------------------------------------------
-- Owner A: Owner B's data is NOT accessible (changing the ID does not help)
-- -----------------------------------------------------------------------------
select is_empty(
  $$ select * from public.business_settings where id = (select id from ids where name = 'b') $$,
  'Owner A cannot read Owner B''s business settings by ID'
);

select is_empty(
  $$ select * from public.profiles where id = '22222222-2222-2222-2222-222222222222' $$,
  'Owner A cannot read Owner B''s profile by ID'
);

select is_empty(
  $$ update public.business_settings set business_name = 'Hacked'
     where id = (select id from ids where name = 'b') returning id $$,
  'Owner A cannot update Owner B''s business settings'
);

select is_empty(
  $$ update public.profiles set full_name = 'Hacked'
     where id = '22222222-2222-2222-2222-222222222222' returning id $$,
  'Owner A cannot update Owner B''s profile'
);

select throws_ok(
  $$ update public.profiles set business_id = (select id from ids where name = 'b')
     where id = '11111111-1111-1111-1111-111111111111' $$,
  '42501', null,
  'Owner A cannot move their profile into Owner B''s business'
);

select throws_ok(
  $$ insert into public.business_settings (business_name) values ('Rogue') $$,
  '42501', null,
  'Owners cannot insert business settings directly (only via create_business)'
);

select throws_ok(
  $$ delete from public.business_settings where id = (select id from ids where name = 'a') $$,
  '42501', null,
  'Owners cannot delete business settings'
);

select throws_ok(
  $$ update public.business_settings set id = gen_random_uuid() where id = (select id from ids where name = 'a') $$,
  '42501', null,
  'Owners cannot change a business id'
);

select throws_ok(
  $$ update public.business_settings set logo_path = (select id from ids where name = 'b')::text || '/logo.png'
     where id = (select id from ids where name = 'a') $$,
  '23514', null,
  'A logo path must point inside the business''s own folder'
);

-- -----------------------------------------------------------------------------
-- Storage: business-assets bucket
-- -----------------------------------------------------------------------------
select lives_ok(
  format($$ insert into storage.objects (bucket_id, name) values ('business-assets', %L) $$,
    (select id from ids where name = 'a')::text || '/logo-a.png'),
  'Owner A can upload into their own folder'
);

select throws_ok(
  format($$ insert into storage.objects (bucket_id, name) values ('business-assets', %L) $$,
    (select id from ids where name = 'b')::text || '/evil.png'),
  '42501', null,
  'Owner A cannot upload into Owner B''s folder'
);

select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values ('business-assets', 'no-folder.png') $$,
  '42501', null,
  'Owner A cannot upload outside any business folder'
);

-- Owner B uploads a file of their own
select pg_temp.act_as('22222222-2222-2222-2222-222222222222');
select lives_ok(
  format($$ insert into storage.objects (bucket_id, name) values ('business-assets', %L) $$,
    (select id from ids where name = 'b')::text || '/logo-b.png'),
  'Owner B can upload into their own folder'
);

-- Back to Owner A
select pg_temp.act_as('11111111-1111-1111-1111-111111111111');

select results_eq(
  $$ select count(*)::int from storage.objects where bucket_id = 'business-assets' $$,
  $$ values (1) $$,
  'Owner A sees only files in their own folder'
);

select is_empty(
  $$ delete from storage.objects where bucket_id = 'business-assets'
     and name like (select id from ids where name = 'b')::text || '/%' returning name $$,
  'Owner A cannot delete Owner B''s files'
);

select is_empty(
  $$ update storage.objects set name = (select id from ids where name = 'a')::text || '/stolen.png'
     where bucket_id = 'business-assets'
     and name like (select id from ids where name = 'b')::text || '/%' returning name $$,
  'Owner A cannot move Owner B''s files'
);

-- -----------------------------------------------------------------------------
-- Signed-out visitors (anon) can see nothing
-- -----------------------------------------------------------------------------
reset role;
set local role anon;
set local request.jwt.claims to '{"role": "anon"}';

select throws_ok(
  $$ select * from public.business_settings $$,
  '42501', null,
  'Signed-out visitors cannot read business settings'
);

select throws_ok(
  $$ select * from public.profiles $$,
  '42501', null,
  'Signed-out visitors cannot read profiles'
);

select is_empty(
  $$ select * from storage.objects where bucket_id = 'business-assets' $$,
  'Signed-out visitors cannot list business files'
);

reset role;
select * from finish();
rollback;
