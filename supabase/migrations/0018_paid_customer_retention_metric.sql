-- Define retention by verified paid-customer cohorts and currently usable entitlements.
create or replace function public.admin_paid_customer_retention_90d()
returns numeric
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  retention_pct numeric;
begin
  if public.is_cyfer_admin() is not true then
    raise exception using errcode = '42501', message = 'Not authorized';
  end if;

  with paid_cohort as (
    select distinct organization_id
    from public.payments
    where status in ('succeeded', 'partially_refunded')
      and amount_minor > refund_amount_minor
      and verified_at <= now() - interval '90 days'
  ), retained as (
    select cohort.organization_id
    from paid_cohort cohort
    join public.organizations o on o.id = cohort.organization_id and o.status = 'active'
    where exists (
      select 1
      from public.subscriptions s
      join public.products p on p.id = s.product_id and p.enabled
      where s.organization_id = cohort.organization_id
        and s.status in ('active', 'trialing')
        and (s.period_ends_at is null or s.period_ends_at > now())
    )
  )
  select case
    when count(cohort.organization_id) = 0 then null
    else round(100.0 * count(retained.organization_id) / count(cohort.organization_id), 1)
  end
  into retention_pct
  from paid_cohort cohort
  left join retained using (organization_id);

  return retention_pct;
end;
$$;

revoke all on function public.admin_paid_customer_retention_90d() from public, anon;
grant execute on function public.admin_paid_customer_retention_90d() to authenticated;

create or replace function public.admin_dashboard_summary()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  result jsonb;
begin
  if not public.is_cyfer_admin() then
    raise exception using errcode = '42501', message = 'Not authorized';
  end if;

  select jsonb_build_object(
    'registrations_total', (select count(*) from public.profiles),
    'organizations_total', (select count(*) from public.organizations),
    'active_subscriptions', (select count(*) from public.subscriptions where status in ('active','trialing') and (period_ends_at is null or period_ends_at > now())),
    'expired_subscriptions', (select count(*) from public.subscriptions where status = 'expired' or (status in ('active','trialing') and period_ends_at <= now())),
    'failed_payments', (select count(*) from public.payments where status = 'failed'),
    'open_support_requests', (select count(*) from public.support_requests where status in ('open','in_progress')),
    'new_leads', (select count(*) from public.leads where status = 'new'),
    'revenue_by_currency', coalesce((
      select jsonb_object_agg(currency, amount_minor)
      from (
        select currency, sum(amount_minor - refund_amount_minor) as amount_minor
        from public.payments
        where status in ('succeeded','partially_refunded')
        group by currency
      ) revenue
    ), '{}'::jsonb),
    'registrations_by_month', coalesce((
      select jsonb_agg(jsonb_build_object(
        'month', to_char(m.month_start, 'YYYY-MM'),
        'count', (select count(*) from public.profiles p where p.created_at >= m.month_start and p.created_at < m.month_start + interval '1 month')
      ) order by m.month_start)
      from generate_series(date_trunc('month', now()) - interval '5 months', date_trunc('month', now()), interval '1 month') as m(month_start)
    ), '[]'::jsonb),
    'monthly_revenue', coalesce((
      select jsonb_agg(jsonb_build_object('month', to_char(month_start, 'YYYY-MM'), 'currency', currency, 'amount_minor', amount_minor) order by month_start, currency)
      from (
        select date_trunc('month', created_at) as month_start, currency, sum(amount_minor - refund_amount_minor) as amount_minor
        from public.payments
        where status in ('succeeded','partially_refunded')
          and created_at >= date_trunc('month', now()) - interval '5 months'
        group by 1, 2
      ) revenue
    ), '[]'::jsonb),
    'subscriptions_by_product', coalesce((
      select jsonb_agg(jsonb_build_object('product_id', ranked.id, 'name', ranked.name, 'active', ranked.active) order by ranked.active desc, ranked.name)
      from (
        select p.id, p.name, count(s.id) as active
        from public.products p
        left join public.subscriptions s on s.product_id = p.id and s.status in ('active','trialing') and (s.period_ends_at is null or s.period_ends_at > now())
        group by p.id, p.name
      ) ranked
    ), '[]'::jsonb),
    'ai_usage_month', jsonb_build_object(
      'tokens', coalesce((select sum(coalesce(input_tokens,0) + coalesce(output_tokens,0)) from public.usage_events where occurred_at >= date_trunc('month', now()) and provider is not null), 0),
      'estimated_cost_usd', coalesce((select sum(estimated_cost_usd) from public.usage_events where occurred_at >= date_trunc('month', now()) and provider is not null), 0)
    ),
    'paid_customer_retention_90d_pct', public.admin_paid_customer_retention_90d()
  ) into result;

  return result;
end;
$$;

revoke all on function public.admin_dashboard_summary() from public, anon;
grant execute on function public.admin_dashboard_summary() to authenticated;
