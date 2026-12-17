-- Queue one transactional reminder per paid-through period and keep delivery retryable.
alter table public.notification_jobs add column if not exists claimed_at timestamptz;

create unique index if not exists notification_jobs_subscription_renewal_once
  on public.notification_jobs ((payload ->> 'subscription_id'), (payload ->> 'period_ends_at'))
  where job_type = 'subscription_renewal';

create or replace function public.enqueue_subscription_renewal_reminders(p_days_ahead integer default 7, p_limit integer default 500)
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare queued_count integer;
begin
  if p_days_ahead is null or p_days_ahead < 1 or p_days_ahead > 30
    or p_limit is null or p_limit < 1 or p_limit > 5000 then
    raise exception using errcode = '22023', message = 'Invalid renewal reminder batch';
  end if;

  insert into public.notification_jobs (organization_id, job_type, recipient, payload, scheduled_at)
  select o.id, 'subscription_renewal', u.email,
    jsonb_build_object(
      'subscription_id', s.id,
      'period_ends_at', s.period_ends_at,
      'organization_name', o.name,
      'product_name', pr.name,
      'plan_tier', pl.tier,
      'cadence', pl.cadence,
      'locale', coalesce(profile.locale, 'en')
    ), now()
  from public.subscriptions s
  join public.organizations o on o.id = s.organization_id and o.status = 'active'
  join auth.users u on u.id = o.created_by and u.email is not null and u.email_confirmed_at is not null
  left join public.profiles profile on profile.id = o.created_by
  join public.products pr on pr.id = s.product_id
  join public.plans pl on pl.id = s.plan_id and pl.product_id = s.product_id
  where s.status in ('active', 'trialing', 'past_due')
    and s.cancel_at_period_end = false
    and s.period_ends_at > now()
    and s.period_ends_at <= now() + make_interval(days => p_days_ahead)
  order by s.period_ends_at
  limit p_limit
  on conflict do nothing;

  get diagnostics queued_count = row_count;
  return queued_count;
end;
$$;

create or replace function public.claim_subscription_renewal_reminders(p_limit integer default 20)
returns table(job_id uuid, recipient text, payload jsonb)
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  if p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception using errcode = '22023', message = 'Invalid reminder claim limit';
  end if;

  update public.notification_jobs n set status = 'cancelled', claimed_at = null
  where n.job_type = 'subscription_renewal' and n.status in ('queued', 'sending')
    and not exists (
      select 1 from public.subscriptions s
      where s.id = (n.payload ->> 'subscription_id')::uuid
        and s.period_ends_at = (n.payload ->> 'period_ends_at')::timestamptz
        and s.period_ends_at > now()
        and s.status in ('active', 'trialing', 'past_due')
        and s.cancel_at_period_end = false
    );

  return query
  with due as (
    select n.id from public.notification_jobs n
    where n.job_type = 'subscription_renewal' and n.scheduled_at <= now()
      and n.attempts < 5
      and (n.status = 'queued' or (n.status = 'sending' and n.claimed_at < now() - interval '15 minutes'))
      and exists (
        select 1 from public.subscriptions s
        where s.id = (n.payload ->> 'subscription_id')::uuid
          and s.period_ends_at = (n.payload ->> 'period_ends_at')::timestamptz
          and s.period_ends_at > now()
          and s.status in ('active', 'trialing', 'past_due')
          and s.cancel_at_period_end = false
      )
    order by n.scheduled_at, n.created_at
    limit p_limit
    for update skip locked
  ), claimed as (
    update public.notification_jobs n set status = 'sending', claimed_at = now(), attempts = n.attempts + 1
    from due where n.id = due.id
    returning n.id, n.recipient, n.payload
  )
  select claimed.id, claimed.recipient, claimed.payload from claimed;
end;
$$;

create or replace function public.finish_subscription_renewal_reminder(p_job_id uuid, p_sent boolean)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare job_row public.notification_jobs%rowtype;
begin
  if p_job_id is null or p_sent is null then
    raise exception using errcode = '22023', message = 'Invalid reminder result';
  end if;
  select * into job_row from public.notification_jobs
    where id = p_job_id and job_type = 'subscription_renewal' for update;
  if not found or job_row.status <> 'sending' then return; end if;

  if p_sent then
    update public.notification_jobs set status = 'sent', sent_at = now(), claimed_at = null, last_error = null where id = p_job_id;
  elsif job_row.attempts >= 5 then
    update public.notification_jobs set status = 'failed', claimed_at = null, last_error = 'email_delivery_failed' where id = p_job_id;
  else
    update public.notification_jobs set status = 'queued', claimed_at = null,
      scheduled_at = now() + make_interval(mins => least(360, 5 * power(2, greatest(0, job_row.attempts - 1))::integer)),
      last_error = 'email_delivery_failed' where id = p_job_id;
  end if;
end;
$$;

revoke all on function public.enqueue_subscription_renewal_reminders(integer, integer) from public, anon, authenticated;
grant execute on function public.enqueue_subscription_renewal_reminders(integer, integer) to service_role;
revoke all on function public.claim_subscription_renewal_reminders(integer) from public, anon, authenticated;
grant execute on function public.claim_subscription_renewal_reminders(integer) to service_role;
revoke all on function public.finish_subscription_renewal_reminder(uuid, boolean) from public, anon, authenticated;
grant execute on function public.finish_subscription_renewal_reminder(uuid, boolean) to service_role;
