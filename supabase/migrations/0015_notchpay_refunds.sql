-- Audited Notch Pay refunds. Provider calls are initiated only by an authenticated
-- super-admin action; every financial state change is provider-verified server-side.
alter table public.payments
  add constraint payments_organization_id_id_unique unique (organization_id, id);

create table public.payment_refunds (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  payment_id uuid not null,
  provider text not null default 'notchpay' check (provider = 'notchpay'),
  provider_refund_id text unique,
  request_key uuid not null,
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null check (currency in ('XAF','EUR','USD')),
  status text not null default 'pending' check (status in ('pending','processing','succeeded','failed')),
  reason text not null check (length(reason) between 5 and 500),
  initiated_by uuid not null references auth.users(id),
  request_started_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (payment_id, request_key),
  foreign key (organization_id, payment_id) references public.payments(organization_id, id)
);
create index payment_refunds_payment_created_idx on public.payment_refunds(payment_id, created_at desc);
create trigger payment_refunds_set_updated_at before update on public.payment_refunds
  for each row execute function public.set_updated_at();

alter table public.payment_refunds enable row level security;
create policy payment_refunds_read_tenant on public.payment_refunds for select
  using (public.user_can_access_org(organization_id));
revoke all on public.payment_refunds from public, anon, authenticated;
grant select on public.payment_refunds to authenticated;

create or replace function public.create_notchpay_refund_intent(
  p_admin_id uuid,
  p_payment_id uuid,
  p_amount_minor bigint,
  p_reason text,
  p_request_key uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  payment_row public.payments%rowtype;
  refund_row public.payment_refunds%rowtype;
  in_flight bigint;
begin
  if p_admin_id is null or p_payment_id is null or p_amount_minor is null or p_amount_minor < 1 or p_request_key is null
    or p_reason is null or length(trim(p_reason)) < 5 or length(trim(p_reason)) > 500 then
    raise exception using errcode = '22023', message = 'Invalid refund request';
  end if;
  if not exists (select 1 from public.admin_users where user_id = p_admin_id) then
    raise exception using errcode = '42501', message = 'Super Administrator access is required';
  end if;

  select * into payment_row from public.payments where id = p_payment_id for update;
  if not found then raise exception using errcode = 'P0002', message = 'Payment not found'; end if;
  if payment_row.provider <> 'notchpay' or payment_row.currency <> 'XAF'
    or payment_row.status not in ('succeeded','partially_refunded') then
    raise exception using errcode = '22023', message = 'Payment is not eligible for a Notch Pay refund';
  end if;
  if payment_row.provider_transaction_id is null then
    raise exception using errcode = '22023', message = 'Verified provider payment ID is missing';
  end if;

  select * into refund_row from public.payment_refunds
    where payment_id = p_payment_id and request_key = p_request_key;
  if found then
    if refund_row.amount_minor <> p_amount_minor or refund_row.reason <> trim(p_reason) then
      raise exception using errcode = '22023', message = 'Refund request key was reused with different values';
    end if;
    return jsonb_build_object(
      'id', refund_row.id, 'payment_id', refund_row.payment_id, 'provider_payment_id', payment_row.provider_transaction_id,
      'provider_refund_id', refund_row.provider_refund_id, 'amount_minor', refund_row.amount_minor,
      'currency', refund_row.currency, 'status', refund_row.status, 'request_started_at', refund_row.request_started_at,
      'payment_amount_minor', payment_row.amount_minor, 'already_refunded_minor', payment_row.refund_amount_minor
    );
  end if;

  select coalesce(sum(amount_minor), 0) into in_flight from public.payment_refunds
    where payment_id = p_payment_id and status in ('pending','processing');
  if payment_row.refund_amount_minor + in_flight + p_amount_minor > payment_row.amount_minor then
    raise exception using errcode = '22023', message = 'Refund exceeds the remaining payment amount';
  end if;
  if in_flight > 0 then
    raise exception using errcode = '55000', message = 'A refund for this payment is already being processed';
  end if;

  insert into public.payment_refunds (
    organization_id, payment_id, request_key, amount_minor, currency, reason, initiated_by
  ) values (
    payment_row.organization_id, payment_row.id, p_request_key, p_amount_minor,
    payment_row.currency, trim(p_reason), p_admin_id
  ) returning * into refund_row;
  insert into public.audit_logs (organization_id, actor_id, action, target_type, target_id, metadata)
    values (payment_row.organization_id, p_admin_id, 'payment.refund_requested', 'payment_refund', refund_row.id::text,
      jsonb_build_object('payment_id', payment_row.id, 'amount_minor', refund_row.amount_minor, 'currency', refund_row.currency, 'reason', refund_row.reason));
  return jsonb_build_object(
    'id', refund_row.id, 'payment_id', refund_row.payment_id, 'provider_payment_id', payment_row.provider_transaction_id,
    'provider_refund_id', refund_row.provider_refund_id, 'amount_minor', refund_row.amount_minor,
    'currency', refund_row.currency, 'status', refund_row.status, 'request_started_at', refund_row.request_started_at,
    'payment_amount_minor', payment_row.amount_minor, 'already_refunded_minor', payment_row.refund_amount_minor
  );
end;
$$;

create or replace function public.claim_notchpay_refund_request(p_refund_id uuid)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare changed integer;
begin
  update public.payment_refunds set request_started_at = now()
    where id = p_refund_id and status = 'pending' and request_started_at is null;
  get diagnostics changed = row_count;
  return changed = 1;
end;
$$;

create or replace function public.attach_notchpay_refund_id(p_refund_id uuid, p_provider_refund_id text)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare changed integer;
begin
  if p_provider_refund_id is null or p_provider_refund_id !~ '^ref_[A-Za-z0-9_-]{4,190}$' then
    raise exception using errcode = '22023', message = 'Invalid provider refund ID';
  end if;
  update public.payment_refunds set provider_refund_id = p_provider_refund_id
    where id = p_refund_id and status in ('pending','processing')
      and (provider_refund_id is null or provider_refund_id = p_provider_refund_id);
  get diagnostics changed = row_count;
  if changed = 0 and not exists (select 1 from public.payment_refunds where id = p_refund_id and provider_refund_id = p_provider_refund_id) then
    raise exception using errcode = '22023', message = 'Refund intent could not be matched';
  end if;
  return true;
end;
$$;

create or replace function public.fail_notchpay_refund_intent(p_refund_id uuid, p_error_code text)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare refund_row public.payment_refunds%rowtype;
begin
  select * into refund_row from public.payment_refunds where id = p_refund_id for update;
  if not found then raise exception using errcode = 'P0002', message = 'Refund intent not found'; end if;
  if refund_row.provider_refund_id is not null or refund_row.status <> 'pending' then return false; end if;
  update public.payment_refunds set status = 'failed' where id = p_refund_id;
  insert into public.audit_logs (organization_id, actor_id, action, target_type, target_id, metadata)
    values (refund_row.organization_id, refund_row.initiated_by, 'payment.refund_request_failed', 'payment_refund', refund_row.id::text,
      jsonb_build_object('payment_id', refund_row.payment_id, 'provider_error_code', left(coalesce(p_error_code, 'provider_rejected'), 80)));
  return true;
end;
$$;

create or replace function public.apply_notchpay_verified_refund(
  p_provider_refund_id text,
  p_provider_payment_id text,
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
  refund_row public.payment_refunds%rowtype;
  payment_row public.payments%rowtype;
  next_refunded bigint;
  next_status text;
begin
  if p_provider_refund_id is null or p_provider_refund_id !~ '^ref_[A-Za-z0-9_-]{4,190}$'
    or p_provider_payment_id is null or p_amount_minor is null or p_amount_minor < 1
    or p_currency is null or p_currency <> 'XAF'
    or p_provider_status is null or p_provider_status not in ('pending','processing','complete','failed') then
    raise exception using errcode = '22023', message = 'Invalid verified refund data';
  end if;
  select * into refund_row from public.payment_refunds
    where provider = 'notchpay' and provider_refund_id = p_provider_refund_id for update;
  if not found then raise exception using errcode = 'P0002', message = 'Refund intent not found'; end if;
  select * into payment_row from public.payments where id = refund_row.payment_id for update;
  if refund_row.amount_minor <> p_amount_minor or refund_row.currency <> p_currency
    or payment_row.provider_transaction_id <> p_provider_payment_id then
    raise exception using errcode = '22023', message = 'Verified refund does not match the payment intent';
  end if;

  if refund_row.status = 'succeeded' then return false; end if;
  if refund_row.status = 'failed' and p_provider_status = 'failed' then return false; end if;
  if refund_row.status = 'failed' and p_provider_status <> 'failed' then
    raise exception using errcode = '22023', message = 'Refund status regressed after failure';
  end if;
  if refund_row.status = 'processing' and p_provider_status = 'pending' then return false; end if;
  next_status := case p_provider_status when 'complete' then 'succeeded' else p_provider_status end;
  update public.payment_refunds set status = next_status where id = refund_row.id;

  if next_status = 'succeeded' then
    select coalesce(sum(amount_minor), 0) into next_refunded from public.payment_refunds
      where payment_id = payment_row.id and status = 'succeeded';
    if next_refunded > payment_row.amount_minor then
      raise exception using errcode = '22023', message = 'Verified refunds exceed the payment amount';
    end if;
    update public.payments set refund_amount_minor = next_refunded,
      status = case when next_refunded = amount_minor then 'refunded' else 'partially_refunded' end,
      updated_at = now()
      where id = payment_row.id;
  end if;
  insert into public.audit_logs (organization_id, actor_id, action, target_type, target_id, metadata)
    values (refund_row.organization_id, null, 'payment.refund_' || next_status, 'payment_refund', refund_row.id::text,
      jsonb_build_object('payment_id', payment_row.id, 'provider_refund_id', p_provider_refund_id,
        'amount_minor', p_amount_minor, 'currency', p_currency, 'provider_status', p_provider_status));
  return true;
end;
$$;

revoke all on function public.create_notchpay_refund_intent(uuid, uuid, bigint, text, uuid) from public, anon, authenticated;
revoke all on function public.claim_notchpay_refund_request(uuid) from public, anon, authenticated;
revoke all on function public.attach_notchpay_refund_id(uuid, text) from public, anon, authenticated;
revoke all on function public.fail_notchpay_refund_intent(uuid, text) from public, anon, authenticated;
revoke all on function public.apply_notchpay_verified_refund(text, text, bigint, text, text) from public, anon, authenticated;
grant execute on function public.create_notchpay_refund_intent(uuid, uuid, bigint, text, uuid) to service_role;
grant execute on function public.claim_notchpay_refund_request(uuid) to service_role;
grant execute on function public.attach_notchpay_refund_id(uuid, text) to service_role;
grant execute on function public.fail_notchpay_refund_intent(uuid, text) to service_role;
grant execute on function public.apply_notchpay_verified_refund(text, text, bigint, text, text) to service_role;
