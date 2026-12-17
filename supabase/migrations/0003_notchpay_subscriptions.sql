-- Server-only payment intent and settlement RPCs for customer-initiated Notch Pay checkout.
-- The API route must re-fetch a payment from Notch Pay before calling the settlement RPC.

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
  subscription_id uuid;
begin
  if p_organization_id is null or p_plan_id is null
    or p_reference is null or p_reference !~ '^cyfer_[0-9a-f-]{36}$' then
    raise exception using errcode = '22023', message = 'Invalid payment intent';
  end if;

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

create or replace function public.attach_notchpay_checkout(
  p_reference text,
  p_provider_transaction_id text,
  p_checkout_url text
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  if p_reference is null or p_checkout_url is null or p_checkout_url !~ '^https://pay\.notchpay\.co/' then
    raise exception using errcode = '22023', message = 'Invalid checkout details';
  end if;
  update public.payments
    set provider_transaction_id = coalesce(p_provider_transaction_id, provider_transaction_id),
        checkout_url = p_checkout_url, updated_at = now()
    where provider = 'notchpay' and provider_reference = p_reference and status = 'pending';
  if not found then raise exception using errcode = 'P0002', message = 'Pending payment not found'; end if;
end;
$$;

create or replace function public.fail_notchpay_payment_intent(p_reference text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  pending_subscription_id uuid;
begin
  update public.payments set status = 'failed', updated_at = now()
    where provider = 'notchpay' and provider_reference = p_reference and status = 'pending'
    returning subscription_id into pending_subscription_id;
  if pending_subscription_id is not null then
    update public.subscriptions set status = 'cancelled', cancelled_at = now(), updated_at = now()
      where id = pending_subscription_id and status = 'pending';
  end if;
end;
$$;

create or replace function public.apply_notchpay_verified_payment(
  p_reference text,
  p_provider_transaction_id text,
  p_amount_minor bigint,
  p_currency text,
  p_provider_status text
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  payment_row public.payments%rowtype;
  pending_subscription public.subscriptions%rowtype;
  current_subscription public.subscriptions%rowtype;
  plan_row public.plans%rowtype;
  target_subscription_id uuid;
  base_time timestamptz;
  next_end timestamptz;
  next_status text;
begin
  if p_reference is null or p_amount_minor is null or p_amount_minor < 1
    or p_currency is null or p_provider_status is null
    or p_provider_status not in ('complete','failed','canceled','expired') then
    raise exception using errcode = '22023', message = 'Invalid verified payment data';
  end if;

  select * into payment_row from public.payments
    where provider = 'notchpay' and provider_reference = p_reference for update;
  if not found then raise exception using errcode = 'P0002', message = 'Payment not found'; end if;

  if p_provider_status = 'complete' then
    if payment_row.amount_minor <> p_amount_minor or payment_row.currency <> p_currency then
      raise exception using errcode = '22023', message = 'Verified payment amount or currency does not match';
    end if;
    if payment_row.provider_transaction_id is not null and p_provider_transaction_id is not null
      and payment_row.provider_transaction_id <> p_provider_transaction_id then
      raise exception using errcode = '22023', message = 'Provider transaction ID does not match';
    end if;
    if payment_row.status = 'succeeded' then return false; end if;

    select * into pending_subscription from public.subscriptions
      where id = payment_row.subscription_id for update;
    if not found then raise exception using errcode = 'P0002', message = 'Payment subscription not found'; end if;
    select * into plan_row from public.plans where id = pending_subscription.plan_id;
    if not found then raise exception using errcode = 'P0002', message = 'Payment plan not found'; end if;

    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(pending_subscription.organization_id::text || ':' || pending_subscription.product_id, 0)
    );

    select * into current_subscription from public.subscriptions
      where organization_id = pending_subscription.organization_id
        and product_id = pending_subscription.product_id
        and status in ('active','trialing','past_due')
        and id <> pending_subscription.id
      order by created_at desc limit 1 for update;

    if found then
      target_subscription_id := current_subscription.id;
      base_time := greatest(coalesce(current_subscription.period_ends_at, now()), now());
      next_end := case plan_row.cadence
        when 'monthly' then base_time + interval '1 month'
        when 'quarterly' then base_time + interval '3 months'
        when 'annual' then base_time + interval '1 year'
        else null
      end;
      update public.subscriptions set
        plan_id = pending_subscription.plan_id,
        status = 'active',
        currency = payment_row.currency,
        amount_minor = payment_row.amount_minor,
        period_started_at = coalesce(period_started_at, now()),
        period_ends_at = next_end,
        cancel_at_period_end = false,
        cancelled_at = null,
        updated_at = now()
      where id = target_subscription_id;
      update public.subscriptions set status = 'cancelled', cancelled_at = now(), updated_at = now()
        where id = pending_subscription.id and status = 'pending';
      update public.payments set subscription_id = target_subscription_id where id = payment_row.id;
    else
      target_subscription_id := pending_subscription.id;
      base_time := now();
      next_end := case plan_row.cadence
        when 'monthly' then base_time + interval '1 month'
        when 'quarterly' then base_time + interval '3 months'
        when 'annual' then base_time + interval '1 year'
        else null
      end;
      update public.subscriptions set
        status = 'active', period_started_at = now(), period_ends_at = next_end,
        cancel_at_period_end = false, cancelled_at = null, updated_at = now()
      where id = pending_subscription.id;
    end if;

    update public.payments set
      status = 'succeeded',
      provider_transaction_id = coalesce(p_provider_transaction_id, provider_transaction_id),
      verified_at = now(), updated_at = now()
    where id = payment_row.id;
    insert into public.audit_logs (organization_id, action, target_type, target_id, metadata)
      values (payment_row.organization_id, 'payment.subscription_activated', 'payment', payment_row.id::text,
        jsonb_build_object('subscription_id', target_subscription_id, 'provider', 'notchpay', 'amount_minor', p_amount_minor, 'currency', p_currency));
    return true;
  end if;

  if payment_row.status = 'succeeded' then return false; end if;
  next_status := case when p_provider_status = 'failed' then 'failed' else 'cancelled' end;
  if payment_row.status = next_status then return false; end if;
  update public.payments set
    status = next_status,
    provider_transaction_id = coalesce(p_provider_transaction_id, provider_transaction_id),
    updated_at = now()
  where id = payment_row.id;
  update public.subscriptions set status = 'cancelled', cancelled_at = now(), updated_at = now()
    where id = payment_row.subscription_id and status = 'pending';
  insert into public.audit_logs (organization_id, action, target_type, target_id, metadata)
    values (payment_row.organization_id, 'payment.not_completed', 'payment', payment_row.id::text,
      jsonb_build_object('provider', 'notchpay', 'provider_status', p_provider_status));
  return true;
end;
$$;

revoke all on function public.create_notchpay_payment_intent(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.attach_notchpay_checkout(text, text, text) from public, anon, authenticated;
revoke all on function public.fail_notchpay_payment_intent(text) from public, anon, authenticated;
revoke all on function public.apply_notchpay_verified_payment(text, text, bigint, text, text) from public, anon, authenticated;
grant execute on function public.create_notchpay_payment_intent(uuid, uuid, text) to service_role;
grant execute on function public.attach_notchpay_checkout(text, text, text) to service_role;
grant execute on function public.fail_notchpay_payment_intent(text) to service_role;
grant execute on function public.apply_notchpay_verified_payment(text, text, bigint, text, text) to service_role;
