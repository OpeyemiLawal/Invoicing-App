-- =============================================================================
-- Milestone 4: operational dashboard summary
--
-- Additive only. Adds one read-only function; changes no table, no existing
-- function and no data.
--
-- Security model:
--   * SECURITY INVOKER: the function runs with the caller's own privileges, so
--     the Row Level Security policies on every table and the security_invoker
--     views (orders_with_totals, invoices_with_balance) decide what it can see.
--   * It also filters on business_id = current_business_id() explicitly, as a
--     second guard, and refuses callers without a business.
--   * Only signed-in users (role authenticated) may execute it.
--
-- Money is returned as text so exact numeric values reach the app unchanged.
-- =============================================================================

create or replace function public.dashboard_summary()
returns table (
  today                    date,
  customers_active         integer,
  customers_archived       integer,
  orders_total             integer,
  orders_active            integer,
  orders_completed         integer,
  orders_delivered         integer,
  orders_cancelled         integer,
  deliveries_overdue       integer,
  deliveries_next_7_days   integer,
  invoices_draft           integer,
  invoices_open            integer,
  invoices_unpaid          integer,
  invoices_partially_paid  integer,
  invoices_overdue         integer,
  outstanding_total        text,
  overdue_total            text
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_business_id uuid := public.current_business_id();
  v_today       date := public.lagos_today();
begin
  if v_business_id is null then
    raise exception 'No business found for this account' using errcode = '42501';
  end if;

  return query
  with
  c as (
    select
      count(*) filter (where archived_at is null)::integer     as active,
      count(*) filter (where archived_at is not null)::integer as archived
    from public.customers
    where business_id = v_business_id
  ),
  o as (
    select
      count(*)::integer                                                    as total,
      count(*) filter (where status in ('pending', 'in_progress'))::integer as active,
      count(*) filter (where status = 'completed')::integer                 as completed,
      count(*) filter (where status = 'delivered')::integer                 as delivered,
      count(*) filter (where status = 'cancelled')::integer                 as cancelled,
      -- Deliveries still to be made (same rule as the Orders page filters)
      count(*) filter (
        where status in ('pending', 'in_progress', 'completed')
          and expected_delivery_date < v_today)::integer                    as overdue,
      count(*) filter (
        where status in ('pending', 'in_progress', 'completed')
          and expected_delivery_date between v_today and v_today + 7)::integer as next_7
    from public.orders
    where business_id = v_business_id
  ),
  i as (
    select
      count(*) filter (where status = 'draft')::integer                                   as draft,
      count(*) filter (where status = 'issued' and balance_due > 0)::integer              as open,
      count(*) filter (where payment_status = 'unpaid')::integer                          as unpaid,
      count(*) filter (where payment_status = 'partially_paid')::integer                  as partially_paid,
      count(*) filter (where payment_status = 'overdue')::integer                         as overdue,
      coalesce(sum(balance_due) filter (where status = 'issued' and balance_due > 0), 0)  as outstanding,
      coalesce(sum(balance_due) filter (where payment_status = 'overdue'), 0)             as overdue_amount
    from public.invoices_with_balance
    where business_id = v_business_id
  )
  select
    v_today,
    c.active, c.archived,
    o.total, o.active, o.completed, o.delivered, o.cancelled, o.overdue, o.next_7,
    i.draft, i.open, i.unpaid, i.partially_paid, i.overdue,
    i.outstanding::numeric(16, 2)::text,
    i.overdue_amount::numeric(16, 2)::text
  from c, o, i;
end;
$$;

comment on function public.dashboard_summary() is
  'Operational dashboard counts and outstanding balances for the caller''s own business. '
  'SECURITY INVOKER: RLS applies. Read-only.';

revoke all on function public.dashboard_summary() from public, anon;
grant execute on function public.dashboard_summary() to authenticated;

-- -----------------------------------------------------------------------------
-- Hardening found in the Milestone 4 security review (additive, no data change)
-- -----------------------------------------------------------------------------
-- set_updated_at() is a trigger function. It cannot be called directly, but it
-- was still executable by every role through Supabase's default privileges.
-- Triggers keep working without EXECUTE (it is only checked when a trigger is
-- created), as the other trigger functions in this schema already show.
revoke all on function public.set_updated_at() from public, anon, authenticated;
