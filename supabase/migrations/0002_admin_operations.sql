-- Audited, server-authorized operations for the Super Administrator console.
-- These functions use the caller's Supabase JWT and never accept an actor ID from the client.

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
    'workspace_retention_90d_pct', (
      select case
        when count(*) filter (where created_at <= now() - interval '90 days') = 0 then null
        else round(100.0 * count(*) filter (where status = 'active' and created_at <= now() - interval '90 days') /
          count(*) filter (where created_at <= now() - interval '90 days'), 1)
      end
      from public.organizations
    )
  ) into result;

  return result;
end;
$$;

create or replace function public.admin_update_plan(
  p_plan_id uuid,
  p_amount_minor bigint,
  p_is_active boolean,
  p_limits jsonb
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  actor uuid := auth.uid();
  before_values jsonb;
  after_values jsonb;
begin
  if not public.is_cyfer_admin() then
    raise exception using errcode = '42501', message = 'Not authorized';
  end if;
  if p_plan_id is null or p_amount_minor is null or p_amount_minor < 0 or p_amount_minor > 1000000000000 or p_is_active is null then
    raise exception using errcode = '22023', message = 'Invalid plan values';
  end if;
  if p_limits is null or jsonb_typeof(p_limits) <> 'object' or not (p_limits ?& array['seats','projects','monthly_ai_tokens','monthly_workflow_runs']) then
    raise exception using errcode = '22023', message = 'Invalid plan limits';
  end if;
  if (p_limits - 'seats' - 'projects' - 'monthly_ai_tokens' - 'monthly_workflow_runs') <> '{}'::jsonb then
    raise exception using errcode = '22023', message = 'Unsupported plan limit';
  end if;
  if jsonb_typeof(p_limits->'seats') is distinct from 'number'
    or jsonb_typeof(p_limits->'projects') is distinct from 'number'
    or jsonb_typeof(p_limits->'monthly_ai_tokens') is distinct from 'number'
    or jsonb_typeof(p_limits->'monthly_workflow_runs') is distinct from 'number' then
    raise exception using errcode = '22023', message = 'Plan limits must be numbers';
  end if;
  if (p_limits->>'seats') !~ '^[0-9]+$' or (p_limits->>'projects') !~ '^[0-9]+$'
    or (p_limits->>'monthly_ai_tokens') !~ '^[0-9]+$' or (p_limits->>'monthly_workflow_runs') !~ '^[0-9]+$' then
    raise exception using errcode = '22023', message = 'Plan limits must be whole numbers';
  end if;
  if (p_limits->>'seats')::bigint not between 1 and 10000
    or (p_limits->>'projects')::bigint not between 1 and 100000
    or (p_limits->>'monthly_ai_tokens')::bigint not between 0 and 100000000000
    or (p_limits->>'monthly_workflow_runs')::bigint not between 0 and 100000000 then
    raise exception using errcode = '22023', message = 'Plan limits are outside allowed ranges';
  end if;

  select jsonb_build_object('amount_minor', amount_minor, 'is_active', is_active, 'limits', limits)
    into before_values from public.plans where id = p_plan_id for update;
  if not found then raise exception using errcode = 'P0002', message = 'Plan not found'; end if;

  update public.plans set amount_minor = p_amount_minor, is_active = p_is_active, limits = p_limits, updated_at = now()
  where id = p_plan_id;

  select jsonb_build_object('amount_minor', amount_minor, 'is_active', is_active, 'limits', limits)
    into after_values from public.plans where id = p_plan_id;
  insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
  values (actor, 'plan.updated', 'plan', p_plan_id::text, jsonb_build_object('before', before_values, 'after', after_values));
end;
$$;

create or replace function public.admin_set_organization_status(p_organization_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  actor uuid := auth.uid();
  old_status text;
begin
  if not public.is_cyfer_admin() then
    raise exception using errcode = '42501', message = 'Not authorized';
  end if;
  if p_organization_id is null or p_status is null or p_status not in ('active','suspended') then
    raise exception using errcode = '22023', message = 'Invalid organization status';
  end if;
  select status into old_status from public.organizations where id = p_organization_id for update;
  if not found then raise exception using errcode = 'P0002', message = 'Organization not found'; end if;
  update public.organizations set status = p_status, updated_at = now() where id = p_organization_id;
  insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
  values (actor, 'organization.status_updated', 'organization', p_organization_id::text,
    jsonb_build_object('before', old_status, 'after', p_status));
end;
$$;

revoke all on function public.admin_dashboard_summary() from public, anon;
revoke all on function public.admin_update_plan(uuid, bigint, boolean, jsonb) from public, anon;
revoke all on function public.admin_set_organization_status(uuid, text) from public, anon;
grant execute on function public.admin_dashboard_summary() to authenticated;
grant execute on function public.admin_update_plan(uuid, bigint, boolean, jsonb) to authenticated;
grant execute on function public.admin_set_organization_status(uuid, text) to authenticated;
