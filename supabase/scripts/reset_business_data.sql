-- =============================================================================
-- Body Amor: reset business data, KEEP user accounts
--
-- ⚠️  PERMANENT. Deleted records cannot be recovered. Take a backup first.
--
-- Deletes:  customers, measurements, orders, invoices, payments, reversals,
--           receipts, and document numbering (next numbers start at 0001).
-- Keeps:    every user account and login (auth.users) and their profiles.
--
-- Choose ONE setting below:
--   keep_business = true   (default) also keeps your business profile (name,
--                          logo, phone, footers) and your garments, styles and
--                          measurement fields.
--   keep_business = false  also deletes the business profile, garments, styles
--                          and measurement fields; the next sign-in asks for the business name
--                          again ("Name your workshop").
--
-- Run in: Supabase dashboard > SQL Editor > New query > paste > Run.
-- It runs as one transaction: if anything fails, nothing is deleted.
-- Needs the garment measurements migration (20261212120000) applied first.
-- =============================================================================

do $$
declare
  keep_business boolean := true;   -- ← change to false for a full reset

  financial_tables text[] := array[
    'receipts', 'payment_reversals', 'payments', 'invoice_items', 'invoices',
    'order_items', 'orders', 'measurement_values', 'measurement_profiles',
    'customers', 'document_counters'
  ];
  setup_tables text[] := array[
    'measurement_templates', 'measurement_styles', 'measurement_garments', 'business_settings', 'profiles'
  ];
  t text;
begin
  -- Issued financial records are protected by triggers that block deleting
  -- them. Switch those protections off for this transaction only.
  foreach t in array financial_tables || setup_tables loop
    execute format('alter table public.%I disable trigger user', t);
  end loop;

  execute 'truncate table '
    || (select string_agg(format('public.%I', x), ', ') from unnest(financial_tables) x);

  if not keep_business then
    -- Unlink users from the business first, then remove it
    update public.profiles set business_id = null where business_id is not null;
    delete from public.measurement_templates;
    delete from public.measurement_styles;
    delete from public.measurement_garments;
    delete from public.business_settings;
  end if;

  -- Switch every protection back on.
  foreach t in array financial_tables || setup_tables loop
    execute format('alter table public.%I enable trigger user', t);
  end loop;

  raise notice 'Reset complete. Users kept: %. Business profile kept: %.',
    (select count(*) from auth.users), keep_business;
end
$$;

-- Check: every business table should show 0 (business_settings, garments,
-- styles and measurement_templates keep their rows when keep_business = true).
select 'users (kept)' as "table", count(*) from auth.users
union all select 'profiles (kept)', count(*) from public.profiles
union all select 'business_settings', count(*) from public.business_settings
union all select 'measurement_garments', count(*) from public.measurement_garments
union all select 'measurement_styles', count(*) from public.measurement_styles
union all select 'measurement_templates', count(*) from public.measurement_templates
union all select 'customers', count(*) from public.customers
union all select 'measurement_profiles', count(*) from public.measurement_profiles
union all select 'orders', count(*) from public.orders
union all select 'invoices', count(*) from public.invoices
union all select 'payments', count(*) from public.payments
union all select 'receipts', count(*) from public.receipts
union all select 'document_counters', count(*) from public.document_counters;
