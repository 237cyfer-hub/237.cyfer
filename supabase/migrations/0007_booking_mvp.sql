-- CYFER Booking: public slot discovery and atomic reservation management.

alter table public.appointments
  add column if not exists request_key_hash text,
  add column if not exists manage_token_hash text,
  add column if not exists booking_slug text,
  add column if not exists customer_locale text not null default 'en' check (customer_locale in ('en','fr')),
  add column if not exists privacy_consented_at timestamptz,
  add column if not exists reminder_claimed_at timestamptz,
  add column if not exists reminder_sent_at timestamptz;
alter table public.appointments alter column public_token drop default;
alter table public.appointments alter column public_token drop not null;
update public.appointments set public_token = null where public_token is not null;
create unique index if not exists appointments_booking_request_key on public.appointments(organization_id, request_key_hash)
  where request_key_hash is not null;
create unique index if not exists appointments_manage_token_hash on public.appointments(manage_token_hash)
  where manage_token_hash is not null;
create index if not exists appointments_reminders_due on public.appointments(starts_at)
  where status = 'confirmed' and reminder_sent_at is null;

drop policy if exists booking_profiles_tenant_all on public.booking_profiles;
drop policy if exists services_tenant_all on public.services;
drop policy if exists availability_rules_tenant_all on public.availability_rules;
drop policy if exists appointments_tenant_all on public.appointments;
create policy booking_profiles_product_read on public.booking_profiles for select
  using (public.user_can_access_org(organization_id) and public.has_product_access(organization_id, 'booking'));
create policy services_product_read on public.services for select
  using (public.user_can_access_org(organization_id) and public.has_product_access(organization_id, 'booking'));
create policy availability_rules_product_read on public.availability_rules for select
  using (public.user_can_access_org(organization_id) and public.has_product_access(organization_id, 'booking'));
create policy appointments_product_read on public.appointments for select
  using (public.user_can_access_org(organization_id) and public.has_product_access(organization_id, 'booking'));

revoke all on public.booking_profiles, public.services, public.availability_rules, public.appointments from anon, authenticated;
grant select on public.booking_profiles, public.services, public.availability_rules to authenticated;
grant select (id, organization_id, service_id, customer_name, customer_email, customer_phone,
  starts_at, ends_at, status, customer_note, customer_locale, booking_slug, privacy_consented_at, reminder_sent_at, created_at, updated_at)
  on public.appointments to authenticated;

create or replace function public.save_booking_profile(
  p_organization_id uuid, p_slug text, p_timezone text, p_currency text
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare v_id uuid;
begin
  if auth.uid() is null or not public.user_can_manage_org(p_organization_id)
    or not public.has_product_access(p_organization_id, 'booking') then
    raise exception using errcode = '42501', message = 'Booking administrator access is required';
  end if;
  if p_slug is null or p_slug !~ '^[a-z0-9]([a-z0-9-]{1,48}[a-z0-9])$'
    or p_timezone is null or not exists(select 1 from pg_catalog.pg_timezone_names where name = p_timezone)
    or p_currency is null or p_currency not in ('XAF','EUR','USD') then
    raise exception using errcode = '22023', message = 'Invalid Booking profile';
  end if;
  insert into public.booking_profiles(organization_id, public_slug, timezone, currency)
    values (p_organization_id, p_slug, p_timezone, p_currency)
    on conflict (organization_id) do update set public_slug = excluded.public_slug,
      timezone = excluded.timezone, currency = excluded.currency
    returning id into v_id;
  insert into public.audit_logs(organization_id, actor_id, action, target_type, target_id, metadata)
    values (p_organization_id, auth.uid(), 'booking.profile_updated', 'booking_profile', v_id::text,
      jsonb_build_object('slug', p_slug, 'timezone', p_timezone, 'currency', p_currency));
  return v_id;
end;
$$;

create or replace function public.save_booking_service(
  p_organization_id uuid, p_service_id uuid, p_name text, p_description text,
  p_duration_minutes integer, p_price_minor bigint, p_currency text, p_active boolean
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare v_id uuid;
begin
  if auth.uid() is null or not public.user_can_manage_org(p_organization_id)
    or not public.has_product_access(p_organization_id, 'booking') then
    raise exception using errcode = '42501', message = 'Booking administrator access is required';
  end if;
  if p_name is null or length(btrim(p_name)) not between 2 and 120 or length(coalesce(p_description,'')) > 500
    or p_duration_minutes not between 15 and 480 or p_duration_minutes % 15 <> 0
    or p_price_minor is null or p_price_minor not between 0 and 9000000000000
    or p_currency is null or p_currency not in ('XAF','EUR','USD') or p_active is null
    or not exists(select 1 from public.booking_profiles where organization_id = p_organization_id) then
    raise exception using errcode = '22023', message = 'Invalid Booking service';
  end if;
  if p_service_id is null then
    insert into public.services(organization_id, name, description, duration_minutes, price_minor, currency, active)
      values (p_organization_id, btrim(p_name), btrim(coalesce(p_description,'')), p_duration_minutes, p_price_minor, p_currency, p_active)
      returning id into v_id;
  else
    update public.services set name = btrim(p_name), description = btrim(coalesce(p_description,'')),
      duration_minutes = p_duration_minutes, price_minor = p_price_minor, currency = p_currency, active = p_active
      where id = p_service_id and organization_id = p_organization_id returning id into v_id;
    if v_id is null then raise exception using errcode = 'P0002', message = 'Booking service not found'; end if;
  end if;
  insert into public.audit_logs(organization_id, actor_id, action, target_type, target_id, metadata)
    values (p_organization_id, auth.uid(), 'booking.service_saved', 'service', v_id::text,
      jsonb_build_object('name', p_name, 'duration_minutes', p_duration_minutes, 'active', p_active));
  return v_id;
end;
$$;

create or replace function public.replace_booking_availability(p_organization_id uuid, p_rules jsonb)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare v_rule jsonb; v_weekday integer; v_start time; v_end time; v_seen integer[] := '{}';
begin
  if auth.uid() is null or not public.user_can_manage_org(p_organization_id)
    or not public.has_product_access(p_organization_id, 'booking') then
    raise exception using errcode = '42501', message = 'Booking administrator access is required';
  end if;
  if jsonb_typeof(p_rules) is distinct from 'array' or jsonb_array_length(p_rules) > 7
    or not exists(select 1 from public.booking_profiles where organization_id = p_organization_id) then
    raise exception using errcode = '22023', message = 'Invalid Booking availability';
  end if;
  delete from public.availability_rules where organization_id = p_organization_id;
  for v_rule in select value from jsonb_array_elements(p_rules) as entry(value) loop
    if jsonb_typeof(v_rule) is distinct from 'object'
      or coalesce(v_rule->>'weekday','') !~ '^[0-6]$'
      or coalesce(v_rule->>'starts_local','') !~ '^([01][0-9]|2[0-3]):(00|15|30|45)$'
      or coalesce(v_rule->>'ends_local','') !~ '^([01][0-9]|2[0-3]):(00|15|30|45)$' then
      raise exception using errcode = '22023', message = 'Invalid Booking availability rule';
    end if;
    v_weekday := (v_rule->>'weekday')::integer;
    v_start := (v_rule->>'starts_local')::time;
    v_end := (v_rule->>'ends_local')::time;
    if v_weekday = any(v_seen) or v_end <= v_start then
      raise exception using errcode = '22023', message = 'Availability weekdays must be unique and end after start';
    end if;
    v_seen := array_append(v_seen, v_weekday);
    insert into public.availability_rules(organization_id, service_id, weekday, starts_local, ends_local, active)
      values (p_organization_id, null, v_weekday, v_start, v_end, true);
  end loop;
  insert into public.audit_logs(organization_id, actor_id, action, target_type, metadata)
    values (p_organization_id, auth.uid(), 'booking.availability_replaced', 'availability',
      jsonb_build_object('active_weekdays', cardinality(v_seen)));
  return jsonb_build_object('active_weekdays', cardinality(v_seen));
end;
$$;

create or replace function public.set_booking_appointment_status(p_organization_id uuid, p_appointment_id uuid, p_status text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare v_row public.appointments%rowtype;
begin
  if auth.uid() is null or not public.user_can_manage_org(p_organization_id)
    or not public.has_product_access(p_organization_id, 'booking')
    or p_status is null or p_status not in ('confirmed','cancelled','completed','no_show') then
    raise exception using errcode = '42501', message = 'Booking administrator access is required';
  end if;
  update public.appointments set status = p_status
    where id = p_appointment_id and organization_id = p_organization_id and status in ('pending','confirmed')
    returning * into v_row;
  if not found then raise exception using errcode = 'P0002', message = 'Appointment not found or already closed'; end if;
  insert into public.audit_logs(organization_id, actor_id, action, target_type, target_id, metadata)
    values (p_organization_id, auth.uid(), 'booking.appointment_status_changed', 'appointment', v_row.id::text,
      jsonb_build_object('status', p_status));
  return jsonb_build_object('appointment_id', v_row.id, 'status', v_row.status);
end;
$$;

create or replace function public.booking_slot_is_valid(
  p_organization_id uuid, p_service_id uuid, p_starts_at timestamptz, p_exclude_appointment uuid default null
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, pg_temp
as $$
  select exists (
    select 1 from public.booking_profiles bp
    join public.services s on s.organization_id = bp.organization_id and s.id = p_service_id and s.active
    join public.availability_rules r on r.organization_id = bp.organization_id and r.active
      and (r.service_id is null or r.service_id = s.id)
      and r.weekday = extract(dow from (p_starts_at at time zone bp.timezone))::integer
    where bp.organization_id = p_organization_id
      and p_starts_at >= now() + interval '30 minutes'
      and p_starts_at <= now() + interval '90 days'
      and (p_starts_at at time zone bp.timezone)::date between coalesce(r.effective_from, (now() at time zone bp.timezone)::date)
        and coalesce(r.effective_until, (now() at time zone bp.timezone)::date + 90)
      and extract(second from (p_starts_at at time zone bp.timezone)) = 0
      and ((p_starts_at at time zone bp.timezone)::timestamp - ((p_starts_at at time zone bp.timezone)::date + r.starts_local)) >= interval '0 minutes'
      and ((p_starts_at at time zone bp.timezone)::timestamp - ((p_starts_at at time zone bp.timezone)::date + r.starts_local))
        + make_interval(mins => s.duration_minutes) <= (r.ends_local - r.starts_local)
      and mod(extract(epoch from ((p_starts_at at time zone bp.timezone)::timestamp -
        ((p_starts_at at time zone bp.timezone)::date + r.starts_local)))::bigint / 60, 15) = 0
      and not exists (select 1 from public.appointments a where a.organization_id = bp.organization_id
        and a.status in ('pending','confirmed') and a.id is distinct from p_exclude_appointment
        and a.starts_at < p_starts_at + make_interval(mins => s.duration_minutes) and a.ends_at > p_starts_at)
  );
$$;

create or replace function public.get_booking_slots(p_slug text, p_service_id uuid, p_date date)
returns table(starts_at timestamptz, ends_at timestamptz)
language sql
stable
security definer
set search_path = pg_catalog, public, pg_temp
as $$
  select distinct slot.local_start at time zone bp.timezone,
    (slot.local_start + make_interval(mins => s.duration_minutes)) at time zone bp.timezone
  from public.booking_profiles bp
  join public.organizations o on o.id = bp.organization_id and o.status = 'active'
  join public.products p on p.id = 'booking' and p.enabled
  join public.services s on s.organization_id = bp.organization_id and s.id = p_service_id and s.active
  join public.availability_rules r on r.organization_id = bp.organization_id and r.active
    and (r.service_id is null or r.service_id = s.id)
    and r.weekday = extract(dow from p_date)::integer
    and p_date between coalesce(r.effective_from, p_date) and coalesce(r.effective_until, p_date)
  join public.subscriptions sub on sub.organization_id = o.id and sub.product_id = 'booking'
    and sub.status in ('trialing','active') and (sub.period_ends_at is null or sub.period_ends_at > now())
  cross join lateral generate_series(
    p_date::timestamp + r.starts_local,
    p_date::timestamp + r.ends_local - make_interval(mins => s.duration_minutes),
    interval '15 minutes'
  ) as slot(local_start)
  where bp.public_slug = p_slug
    and p_date between (now() at time zone bp.timezone)::date and (now() at time zone bp.timezone)::date + 90
    and slot.local_start at time zone bp.timezone >= now() + interval '30 minutes'
    and not exists(select 1 from public.appointments a where a.organization_id = bp.organization_id
      and a.status in ('pending','confirmed')
      and a.starts_at < (slot.local_start + make_interval(mins => s.duration_minutes)) at time zone bp.timezone
      and a.ends_at > slot.local_start at time zone bp.timezone)
  order by 1;
$$;

create or replace function public.create_public_booking(
  p_slug text, p_service_id uuid, p_starts_at timestamptz, p_name text, p_email text,
  p_phone text, p_note text, p_locale text, p_consent boolean, p_manage_token_hash text, p_request_key_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare v_profile public.booking_profiles%rowtype; v_service public.services%rowtype; v_org public.organizations%rowtype;
  v_existing public.appointments%rowtype; v_id uuid; v_ends_at timestamptz;
begin
  if p_slug is null or p_starts_at is null or p_name is null or length(btrim(p_name)) not between 2 and 160
    or p_email is null or length(p_email) > 254 or p_email !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,63}$'
    or length(coalesce(p_phone,'')) > 50 or length(coalesce(p_note,'')) > 1000
    or p_locale is null or p_locale not in ('en','fr') or p_consent is distinct from true
    or p_manage_token_hash is null or p_manage_token_hash !~ '^[a-f0-9]{64}$'
    or p_request_key_hash is null or p_request_key_hash !~ '^[a-f0-9]{64}$' then
    raise exception using errcode = '22023', message = 'Invalid public Booking request';
  end if;
  select * into v_profile from public.booking_profiles where public_slug = p_slug;
  select * into v_org from public.organizations o where o.id = v_profile.organization_id and o.status = 'active';
  select * into v_service from public.services s where s.id = p_service_id and s.organization_id = v_profile.organization_id and s.active;
  if not found or v_profile.id is null or v_org.id is null or v_service.id is null or not exists (
    select 1 from public.products p where p.id = 'booking' and p.enabled
  ) or not exists(select 1 from public.subscriptions s where s.organization_id = v_profile.organization_id
    and s.product_id = 'booking' and s.status in ('trialing','active') and (s.period_ends_at is null or s.period_ends_at > now())) then
    raise exception using errcode = '42501', message = 'Booking page is unavailable';
  end if;
  perform pg_advisory_xact_lock(hashtext(v_profile.organization_id::text), hashtext((p_starts_at at time zone v_profile.timezone)::date::text));
  select * into v_existing from public.appointments a where a.organization_id = v_profile.organization_id and a.request_key_hash = p_request_key_hash;
  if found then
    if v_existing.service_id <> p_service_id or v_existing.starts_at <> p_starts_at then
      raise exception using errcode = '22023', message = 'Idempotency key was already used for another booking';
    end if;
    return jsonb_build_object('appointment_id', v_existing.id, 'starts_at', v_existing.starts_at, 'ends_at', v_existing.ends_at,
      'booking_slug', v_existing.booking_slug, 'created', false);
  end if;
  if not public.booking_slot_is_valid(v_profile.organization_id, p_service_id, p_starts_at) then
    raise exception using errcode = 'P0001', message = 'That booking time is no longer available';
  end if;
  v_ends_at := p_starts_at + make_interval(mins => v_service.duration_minutes);
  insert into public.appointments(organization_id, service_id, customer_name, customer_email, customer_phone,
    starts_at, ends_at, status, customer_note, customer_locale, booking_slug, manage_token_hash, request_key_hash, privacy_consented_at)
    values (v_profile.organization_id, p_service_id, btrim(p_name), lower(btrim(p_email)), nullif(btrim(coalesce(p_phone,'')),''),
      p_starts_at, v_ends_at, 'confirmed', btrim(coalesce(p_note,'')), p_locale, p_slug, p_manage_token_hash, p_request_key_hash, now()) returning id into v_id;
  insert into public.audit_logs(organization_id, action, target_type, target_id, metadata)
    values (v_profile.organization_id, 'booking.appointment_created', 'appointment', v_id::text,
      jsonb_build_object('service_id', p_service_id, 'starts_at', p_starts_at));
  return jsonb_build_object('appointment_id', v_id, 'starts_at', p_starts_at, 'ends_at', v_ends_at, 'created', true,
    'organization_name', v_org.name, 'service_name', v_service.name, 'currency', v_service.currency,
    'timezone', v_profile.timezone, 'booking_slug', p_slug);
end;
$$;

create or replace function public.manage_public_booking(p_slug text, p_manage_token_hash text, p_action text, p_starts_at timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare v_row public.appointments%rowtype; v_profile public.booking_profiles%rowtype; v_service public.services%rowtype;
begin
  if p_slug is null or p_slug !~ '^[a-z0-9]([a-z0-9-]{1,48}[a-z0-9])$'
    or p_manage_token_hash is null or p_manage_token_hash !~ '^[a-f0-9]{64}$'
    or p_action is null or p_action not in ('cancel','reschedule') then
    raise exception using errcode = '22023', message = 'Invalid Booking management request';
  end if;
  select * into v_row from public.appointments where manage_token_hash = p_manage_token_hash for update;
  if not found or v_row.status <> 'confirmed' or v_row.starts_at <= now() then
    raise exception using errcode = 'P0002', message = 'Appointment cannot be changed';
  end if;
  if v_row.booking_slug is distinct from p_slug then
    raise exception using errcode = 'P0002', message = 'Appointment cannot be changed';
  end if;
  select * into v_profile from public.booking_profiles where organization_id = v_row.organization_id;
  select * into v_service from public.services where id = v_row.service_id and organization_id = v_row.organization_id;
  if p_action = 'cancel' then
    update public.appointments set status = 'cancelled' where id = v_row.id;
    return jsonb_build_object('appointment_id', v_row.id, 'status', 'cancelled', 'customer_email', v_row.customer_email,
      'customer_name', v_row.customer_name, 'customer_locale', v_row.customer_locale, 'starts_at', v_row.starts_at, 'ends_at', v_row.ends_at,
      'service_name', v_service.name, 'business_name', (select name from public.organizations where id = v_row.organization_id),
      'timezone', v_profile.timezone);
  end if;
  if p_starts_at is null then raise exception using errcode = '22023', message = 'A new start time is required'; end if;
  perform pg_advisory_xact_lock(hashtext(v_row.organization_id::text), hashtext((p_starts_at at time zone v_profile.timezone)::date::text));
  if not public.booking_slot_is_valid(v_row.organization_id, v_row.service_id, p_starts_at, v_row.id) then
    raise exception using errcode = 'P0001', message = 'That booking time is no longer available';
  end if;
  update public.appointments set starts_at = p_starts_at, ends_at = p_starts_at + make_interval(mins => v_service.duration_minutes),
    reminder_claimed_at = null, reminder_sent_at = null where id = v_row.id returning * into v_row;
  return jsonb_build_object('appointment_id', v_row.id, 'status', v_row.status, 'customer_email', v_row.customer_email,
    'customer_name', v_row.customer_name, 'customer_locale', v_row.customer_locale, 'starts_at', v_row.starts_at, 'ends_at', v_row.ends_at,
    'service_name', v_service.name, 'business_name', (select name from public.organizations where id = v_row.organization_id),
    'timezone', v_profile.timezone);
end;
$$;

create or replace function public.claim_booking_reminders(p_limit integer default 20)
returns table(appointment_id uuid, customer_email text, customer_name text, starts_at timestamptz,
  customer_locale text, timezone text, service_name text, business_name text)
language sql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
  with due as (
    select a.id from public.appointments a
    where a.status = 'confirmed' and a.reminder_sent_at is null
      and a.starts_at between now() + interval '23 hours 45 minutes' and now() + interval '24 hours 30 minutes'
      and (a.reminder_claimed_at is null or a.reminder_claimed_at < now() - interval '30 minutes')
    order by a.starts_at limit greatest(1, least(coalesce(p_limit,20),50)) for update skip locked
  ), claimed as (
    update public.appointments a set reminder_claimed_at = now() from due where a.id = due.id
    returning a.id, a.organization_id, a.service_id, a.customer_email, a.customer_name, a.starts_at, a.customer_locale
  )
  select c.id, c.customer_email, c.customer_name, c.starts_at, c.customer_locale, bp.timezone, s.name, o.name
    from claimed c join public.booking_profiles bp on bp.organization_id = c.organization_id
    join public.services s on s.id = c.service_id and s.organization_id = c.organization_id
    join public.organizations o on o.id = c.organization_id and o.status = 'active';
$$;

create or replace function public.finish_booking_reminder(p_appointment_id uuid, p_sent boolean)
returns void
language sql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
  update public.appointments set reminder_sent_at = case when p_sent then now() else null end,
    reminder_claimed_at = case when p_sent then reminder_claimed_at else null end
  where id = p_appointment_id and status = 'confirmed';
$$;

revoke all on function public.save_booking_profile(uuid,text,text,text) from public, anon;
grant execute on function public.save_booking_profile(uuid,text,text,text) to authenticated;
revoke all on function public.save_booking_service(uuid,uuid,text,text,integer,bigint,text,boolean) from public, anon;
grant execute on function public.save_booking_service(uuid,uuid,text,text,integer,bigint,text,boolean) to authenticated;
revoke all on function public.replace_booking_availability(uuid,jsonb) from public, anon;
grant execute on function public.replace_booking_availability(uuid,jsonb) to authenticated;
revoke all on function public.set_booking_appointment_status(uuid,uuid,text) from public, anon;
grant execute on function public.set_booking_appointment_status(uuid,uuid,text) to authenticated;
revoke all on function public.booking_slot_is_valid(uuid,uuid,timestamptz,uuid) from public, anon, authenticated;
revoke all on function public.get_booking_slots(text,uuid,date) from public, anon, authenticated;
grant execute on function public.get_booking_slots(text,uuid,date) to service_role;
revoke all on function public.create_public_booking(text,uuid,timestamptz,text,text,text,text,text,boolean,text,text) from public, anon, authenticated;
grant execute on function public.create_public_booking(text,uuid,timestamptz,text,text,text,text,text,boolean,text,text) to service_role;
revoke all on function public.manage_public_booking(text,text,text,timestamptz) from public, anon, authenticated;
grant execute on function public.manage_public_booking(text,text,text,timestamptz) to service_role;
revoke all on function public.claim_booking_reminders(integer) from public, anon, authenticated;
grant execute on function public.claim_booking_reminders(integer) to service_role;
revoke all on function public.finish_booking_reminder(uuid,boolean) from public, anon, authenticated;
grant execute on function public.finish_booking_reminder(uuid,boolean) to service_role;
