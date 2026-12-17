-- Prevent repeated checkout clicks or parallel tabs from opening a second charge
-- while an XAF payment for the same organization/product is still pending.
create index if not exists payments_notchpay_pending_org_idx
  on public.payments (organization_id, created_at desc)
  where provider = 'notchpay' and status = 'pending';

create or replace function public.create_notchpay_payment_intent(
  p_organization_id uuid,
  p_plan_id uuid,
  p_reference text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  plan_row public.plans%rowtype;
  organization_row public.organizations%rowtype;
  existing_payment public.payments%rowtype;
  existing_subscription public.subscriptions%rowtype;
  current_subscription public.subscriptions%rowtype;
  subscription_id uuid;
begin
  if p_organization_id is null or p_plan_id is null
    or p_reference is null or p_reference !~ '^cyfer_[0-9a-f-]{36}$' then
    raise exception using errcode = '22023', message = 'Invalid payment intent';
  end if;

  -- This organization row lock serializes checkout-intent creation for all products.
  select * into organization_row from public.organizations
    where id = p_organization_id and status = 'active' for update;
  if not found then raise exception using errcode = 'P0002', message = 'Active organization not found'; end if;

  select plans.* into plan_row
    from public.plans
    join public.products on products.id = plans.product_id
    where plans.id = p_plan_id and plans.is_active and products.enabled
      and plans.currency = 'XAF' and plans.amount_minor > 0
    for share of plans;
  if not found then raise exception using errcode = 'P0002', message = 'Active XAF plan not found'; end if;

  select payments.* into existing_payment
    from public.payments
    join public.subscriptions on subscriptions.id = payments.subscription_id
    where payments.organization_id = p_organization_id
      and subscriptions.product_id = plan_row.product_id
      and subscriptions.status = 'pending'
      and payments.provider = 'notchpay'
      and payments.status = 'pending'
    order by payments.created_at desc
    limit 1
    for update of payments, subscriptions;

  if found then
    select * into existing_subscription from public.subscriptions
      where id = existing_payment.subscription_id;
    if not found then raise exception using errcode = 'P0002', message = 'Pending subscription not found'; end if;

    if existing_subscription.plan_id = p_plan_id and existing_payment.checkout_url is not null then
      return jsonb_build_object(
        'reference', existing_payment.provider_reference,
        'subscription_id', existing_subscription.id,
        'amount_minor', existing_payment.amount_minor,
        'currency', existing_payment.currency,
        'product_id', existing_subscription.product_id,
        'cadence', plan_row.cadence,
        'checkout_url', existing_payment.checkout_url
      );
    end if;

    return jsonb_build_object(
      'reference', existing_payment.provider_reference,
      'checkout_pending', true,
      'product_id', existing_subscription.product_id
    );
  end if;

  select * into current_subscription from public.subscriptions
    where organization_id = p_organization_id
      and product_id = plan_row.product_id
      and status in ('active','trialing','past_due')
      and (period_ends_at is null or period_ends_at > now())
    order by created_at desc limit 1 for update;
  if found and current_subscription.plan_id <> p_plan_id then
    return jsonb_build_object(
      'plan_change_blocked', true,
      'available_at', current_subscription.period_ends_at,
      'product_id', current_subscription.product_id
    );
  end if;

  insert into public.subscriptions (
    organization_id, product_id, plan_id, status, currency, amount_minor
  ) values (
    p_organization_id, plan_row.product_id, plan_row.id, 'pending', plan_row.currency, plan_row.amount_minor
  ) returning id into subscription_id;

  insert into public.payments (
    organization_id, subscription_id, provider, provider_reference, status, amount_minor, currency,
    metadata
  ) values (
    p_organization_id, subscription_id, 'notchpay', p_reference, 'pending', plan_row.amount_minor, plan_row.currency,
    jsonb_build_object('plan_id', plan_row.id, 'product_id', plan_row.product_id, 'cadence', plan_row.cadence)
  );

  return jsonb_build_object(
    'reference', p_reference,
    'subscription_id', subscription_id,
    'amount_minor', plan_row.amount_minor,
    'currency', plan_row.currency,
    'product_id', plan_row.product_id,
    'cadence', plan_row.cadence
  );
end;
$$;

revoke all on function public.create_notchpay_payment_intent(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.create_notchpay_payment_intent(uuid, uuid, text) to service_role;
