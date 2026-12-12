-- =============================================================================
-- Milestone 4 tests (pgTAP): schema-wide security review
-- These guard every current AND future table, view and function, so a new
-- migration that forgets RLS or exposes a function fails the test suite.
-- Run with:  pnpm db:test   (= supabase test db)
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(12);

-- Tables ---------------------------------------------------------------------
select is_empty(
  $$ select c.relname from pg_class c
     where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
       and not c.relrowsecurity $$,
  'Row Level Security is enabled on every table in public');

select results_eq(
  $$ select c.relname::text from pg_class c
     where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
       and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname)
     order by 1 $$,
  $$ values ('document_counters') $$,
  'Only document_counters has no policies (reachable only through numbering functions)');

select is_empty(
  $$ select c.relname from pg_class c
     where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm')
       and (has_table_privilege('anon', c.oid, 'select') or has_table_privilege('anon', c.oid, 'insert')
         or has_table_privilege('anon', c.oid, 'update') or has_table_privilege('anon', c.oid, 'delete')) $$,
  'Signed-out visitors (anon) have no access to any table or view');

select is_empty(
  $$ select c.relname from pg_class c
     where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
       and (has_table_privilege('anon', c.oid, 'truncate')
         or has_table_privilege('authenticated', c.oid, 'truncate')) $$,
  'No client role can TRUNCATE any table');

select is_empty(
  $$ select c.relname || ':' || priv from pg_class c
     cross join unnest(array['insert', 'update', 'delete']) priv
     where c.oid in ('public.invoices'::regclass, 'public.invoice_items'::regclass, 'public.payments'::regclass,
                     'public.payment_reversals'::regclass, 'public.receipts'::regclass,
                     'public.document_counters'::regclass)
       and has_table_privilege('authenticated', c.oid, priv) $$,
  'Signed-in users cannot write financial tables directly (only through checked functions)');

-- Views ----------------------------------------------------------------------
select is_empty(
  $$ select c.relname from pg_class c
     where c.relnamespace = 'public'::regnamespace and c.relkind = 'v'
       and not coalesce(c.reloptions @> array['security_invoker=true'], false) $$,
  'Every view runs with the caller''s permissions (security_invoker), so RLS applies');

-- Functions ------------------------------------------------------------------
select is_empty(
  $$ select p.proname from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.prosecdef
       and not coalesce(p.proconfig @> array['search_path=""'], false) $$,
  'Every SECURITY DEFINER function pins an empty search_path');

select is_empty(
  $$ select p.proname from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and has_function_privilege('anon', p.oid, 'execute') $$,
  'Signed-out visitors (anon) cannot execute any function');

select results_eq(
  $$ select p.proname::text from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and has_function_privilege('authenticated', p.oid, 'execute')
     order by 1 $$,
  $$ values ('create_business'), ('create_invoice_draft'), ('create_invoice_from_order'),
            ('create_measurement_profile'), ('create_order'), ('create_replacement_draft'),
            ('current_business_id'), ('dashboard_summary'), ('discard_invoice_draft'),
            ('format_document_number'), ('format_order_number'), ('is_valid_order_transition'),
            ('issue_invoice'), ('lagos_today'), ('record_payment'), ('reverse_payment'),
            ('set_order_status'), ('update_invoice_draft'), ('update_order'), ('void_invoice') $$,
  'Signed-in users can execute exactly the expected functions (internal helpers stay private)');

select is_empty(
  $$ select p.proname from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.prosecdef
       and p.prorettype = 'trigger'::regtype
       and has_function_privilege('authenticated', p.oid, 'execute') $$,
  'Trigger functions cannot be called directly');

-- Storage --------------------------------------------------------------------
select is(
  (select public from storage.buckets where id = 'business-assets'),
  false, 'The logo bucket is private (files only through short-lived signed links)');

select is_empty(
  $$ select policyname from pg_policies
     where schemaname = 'storage' and tablename = 'objects'
       and ('anon' = any(roles) or 'public' = any(roles))
       and qual is not null and qual like '%business-assets%' $$,
  'No storage policy on business-assets applies to signed-out visitors');

select * from finish();
rollback;
