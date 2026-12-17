-- Customer cancellation is scheduled at the paid-through date; access remains until expiry.
create or replace function public.customer_set_subscription_cancel_at_period_end(
  p_subscription_id uuid,
  p_cancel boolean
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  subscription_row public.subscriptions%rowtype;
  actor uuid := auth.uid();
begin
  if actor is null or p_subscription_id is null or p_cancel is null then
    raise exception using errcode = '22023', message = 'Invalid subscription action';
  end if;

  select * into subscription_row from public.subscriptions
    where id = p_subscription_id for update;
  if not found then raise exception using errcode = 'P0002', message = 'Subscription not found'; end if;
  if not public.user_can_manage_org(subscription_row.organization_id) then
    raise exception using errcode = '42501', message = 'Workspace administrator required';
  end if;
  if subscription_row.status not in ('active','trialing','past_due')
    or subscription_row.period_ends_at is null
    or subscription_row.period_ends_at <= now() then
    raise exception using errcode = '22023', message = 'Subscription is not within a renewable period';
  end if;
  if exists (
    select 1 from public.payments p
      join public.subscriptions pending on pending.id = p.subscription_id
      where p.organization_id = subscription_row.organization_id
        and pending.product_id = subscription_row.product_id
        and p.provider = 'notchpay' and p.status = 'pending'
  ) then
    raise exception using errcode = 'P0001', message = 'Resolve the pending payment before changing renewal';
  end if;

  update public.subscriptions set
    cancel_at_period_end = p_cancel,
    cancelled_at = case when p_cancel then now() else null end,
    updated_at = now()
  where id = p_subscription_id;

  insert into public.audit_logs (organization_id, actor_id, action, target_type, target_id, metadata)
    values (subscription_row.organization_id, actor,
      case when p_cancel then 'subscription.renewal_cancelled' else 'subscription.renewal_resumed' end,
      'subscription', p_subscription_id::text,
      jsonb_build_object('period_ends_at', subscription_row.period_ends_at));
end;
$$;

create or replace function public.expire_due_subscriptions(p_limit integer default 500)
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  expired_count integer;
begin
  if p_limit is null or p_limit < 1 or p_limit > 5000 then
    raise exception using errcode = '22023', message = 'Invalid expiry batch size';
  end if;

  with due as (
    select id from public.subscriptions
      where status in ('active','trialing','past_due')
        and period_ends_at is not null and period_ends_at <= now()
      order by period_ends_at
      limit p_limit
      for update skip locked
  )
  update public.subscriptions s set
    status = 'expired',
    cancelled_at = case when s.cancel_at_period_end then coalesce(s.cancelled_at, now()) else s.cancelled_at end,
    updated_at = now()
  from due where s.id = due.id;

  get diagnostics expired_count = row_count;
  return expired_count;
end;
$$;

revoke all on function public.customer_set_subscription_cancel_at_period_end(uuid, boolean) from public, anon;
grant execute on function public.customer_set_subscription_cancel_at_period_end(uuid, boolean) to authenticated;
revoke all on function public.expire_due_subscriptions(integer) from public, anon, authenticated;
grant execute on function public.expire_due_subscriptions(integer) to service_role;
