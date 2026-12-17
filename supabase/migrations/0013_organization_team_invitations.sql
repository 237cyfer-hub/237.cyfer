-- Invite verified users into an organization without exposing team tables to clients.
create table public.organization_invites (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  email text not null check (email = lower(email) and length(email) between 3 and 254),
  role text not null default 'member' check (role = 'member'),
  token_hash text not null unique check (token_hash ~ '^[a-f0-9]{64}$'),
  invited_by uuid not null references auth.users(id),
  expires_at timestamptz not null default (now() + interval '7 days'),
  accepted_at timestamptz,
  accepted_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create unique index organization_invites_one_pending_email
  on public.organization_invites (organization_id, email) where accepted_at is null;
create index organization_invites_expiry on public.organization_invites (expires_at) where accepted_at is null;
alter table public.organization_invites enable row level security;
revoke all on public.organization_invites from public, anon, authenticated;
grant all on public.organization_invites to service_role;

create or replace function public.create_organization_invite(
  p_organization_id uuid, p_email text, p_token_hash text
)
returns table(invitation_id uuid, expires_at timestamptz)
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  actor uuid := auth.uid();
  email_value text := lower(btrim(coalesce(p_email, '')));
  organization_row public.organizations%rowtype;
  seat_limit integer;
  seat_usage integer;
begin
  if actor is null or p_organization_id is null or p_token_hash is null
    or p_token_hash !~ '^[a-f0-9]{64}$'
    or email_value !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]{2,63}$' then
    raise exception using errcode = '22023', message = 'Invalid invitation';
  end if;
  select * into organization_row from public.organizations where id = p_organization_id for update;
  if not found or organization_row.status <> 'active' or not public.user_can_manage_org(p_organization_id) then
    raise exception using errcode = '42501', message = 'Workspace administrator required';
  end if;
  if exists (
    select 1 from public.organization_members m join auth.users u on u.id = m.user_id
    where m.organization_id = p_organization_id and lower(u.email) = email_value
  ) then
    raise exception using errcode = '23505', message = 'User already belongs to this workspace';
  end if;
  if (select count(*) from public.audit_logs a where a.organization_id = p_organization_id
      and a.actor_id = actor and a.action = 'team.invited' and a.created_at > now() - interval '1 hour') >= 20 then
    raise exception using errcode = 'P0001', message = 'Invitation rate limit reached';
  end if;

  delete from public.organization_invites i where i.organization_id = p_organization_id
    and i.accepted_at is null and i.expires_at <= now();
  if exists (select 1 from public.organization_invites i where i.organization_id = p_organization_id
      and i.email = email_value and i.accepted_at is null and i.expires_at > now()) then
    raise exception using errcode = 'P0001', message = 'Invitation already pending';
  end if;
  select coalesce(max(case when p.limits ->> 'seats' ~ '^[1-9][0-9]{0,4}$' then (p.limits ->> 'seats')::integer end), 1)
    into seat_limit
    from public.subscriptions s join public.plans p on p.id = s.plan_id and p.product_id = s.product_id
    where s.organization_id = p_organization_id and s.status in ('active','trialing','past_due')
      and s.period_ends_at > now();
  select (select count(*) from public.organization_members m where m.organization_id = p_organization_id)
       + (select count(*) from public.organization_invites i where i.organization_id = p_organization_id
          and i.accepted_at is null and i.expires_at > now())
    into seat_usage;
  if seat_usage >= seat_limit then
    raise exception using errcode = 'P0001', message = 'Workspace seat limit reached';
  end if;

  insert into public.organization_invites (organization_id, email, role, token_hash, invited_by)
    values (p_organization_id, email_value, 'member', p_token_hash, actor)
    returning id, organization_invites.expires_at into invitation_id, expires_at;
  insert into public.audit_logs (organization_id, actor_id, action, target_type, target_id, metadata)
    values (p_organization_id, actor, 'team.invited', 'organization_invite', invitation_id::text,
      jsonb_build_object('role', 'member', 'expires_at', expires_at));
  return next;
end;
$$;

create or replace function public.get_organization_team(p_organization_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  seat_limit integer;
  seat_usage integer;
  member_rows jsonb;
begin
  if p_organization_id is null or not public.user_can_manage_org(p_organization_id) then
    raise exception using errcode = '42501', message = 'Workspace administrator required';
  end if;
  select coalesce(max(case when p.limits ->> 'seats' ~ '^[1-9][0-9]{0,4}$' then (p.limits ->> 'seats')::integer end), 1)
    into seat_limit
    from public.subscriptions s join public.plans p on p.id = s.plan_id and p.product_id = s.product_id
    where s.organization_id = p_organization_id and s.status in ('active','trialing','past_due')
      and s.period_ends_at > now();
  select (select count(*) from public.organization_members m where m.organization_id = p_organization_id)
       + (select count(*) from public.organization_invites i where i.organization_id = p_organization_id
          and i.accepted_at is null and i.expires_at > now()) into seat_usage;
  select coalesce(jsonb_agg(team_rows.member_row order by team_rows.pending, team_rows.email), '[]'::jsonb) into member_rows
  from (
    select jsonb_build_object('user_id', m.user_id, 'invitation_id', null, 'email', u.email,
      'full_name', coalesce(profile.full_name, ''), 'role', m.role, 'created_at', m.created_at,
      'expires_at', null, 'pending', false) as member_row, false as pending, coalesce(u.email, '') as email
      from public.organization_members m join auth.users u on u.id = m.user_id
      left join public.profiles profile on profile.id = m.user_id
      where m.organization_id = p_organization_id
    union all
    select jsonb_build_object('user_id', null, 'invitation_id', i.id, 'email', i.email,
      'full_name', '', 'role', i.role, 'created_at', i.created_at,
      'expires_at', i.expires_at, 'pending', true), true, i.email
      from public.organization_invites i
      where i.organization_id = p_organization_id and i.accepted_at is null and i.expires_at > now()
  ) team_rows;
  return jsonb_build_object('seat_limit', seat_limit, 'seat_usage', seat_usage, 'members', member_rows);
end;
$$;

create or replace function public.accept_organization_invite(p_token_hash text)
returns table(organization_id uuid, organization_slug text, locale text)
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  actor uuid := auth.uid();
  actor_email text;
  invite_row public.organization_invites%rowtype;
  organization_row public.organizations%rowtype;
  invite_organization_id uuid;
  seat_limit integer;
  seat_usage integer;
begin
  if actor is null or p_token_hash is null or p_token_hash !~ '^[a-f0-9]{64}$' then
    raise exception using errcode = '22023', message = 'Invalid invitation';
  end if;
  select lower(email) into actor_email from auth.users where id = actor and email_confirmed_at is not null;
  if actor_email is null then raise exception using errcode = '42501', message = 'Confirmed account required'; end if;
  select organization_invites.organization_id into invite_organization_id from public.organization_invites
    where token_hash = p_token_hash and accepted_at is null and expires_at > now();
  if not found then raise exception using errcode = 'P0002', message = 'Invitation expired or unavailable'; end if;
  select * into organization_row from public.organizations where id = invite_organization_id for update;
  if not found or organization_row.status <> 'active' then raise exception using errcode = 'P0002', message = 'Workspace unavailable'; end if;
  select * into invite_row from public.organization_invites
    where token_hash = p_token_hash and accepted_at is null and expires_at > now() for update;
  if not found then raise exception using errcode = 'P0002', message = 'Invitation expired or unavailable'; end if;
  if invite_row.email <> actor_email then raise exception using errcode = '42501', message = 'Invitation email does not match'; end if;

  if not exists (select 1 from public.organization_members m where m.organization_id = invite_row.organization_id and m.user_id = actor) then
    select coalesce(max(case when p.limits ->> 'seats' ~ '^[1-9][0-9]{0,4}$' then (p.limits ->> 'seats')::integer end), 1)
      into seat_limit
      from public.subscriptions s join public.plans p on p.id = s.plan_id and p.product_id = s.product_id
      where s.organization_id = invite_row.organization_id and s.status in ('active','trialing','past_due')
        and s.period_ends_at > now();
    select (select count(*) from public.organization_members m where m.organization_id = invite_row.organization_id)
         + (select count(*) from public.organization_invites i where i.organization_id = invite_row.organization_id
            and i.accepted_at is null and i.expires_at > now()) into seat_usage;
    if seat_usage > seat_limit then raise exception using errcode = 'P0001', message = 'Workspace seat limit reached'; end if;
    insert into public.organization_members (organization_id, user_id, role, invited_by)
      values (invite_row.organization_id, actor, 'member', invite_row.invited_by);
  end if;
  update public.organization_invites set accepted_at = now(), accepted_by = actor where id = invite_row.id;
  insert into public.audit_logs (organization_id, actor_id, action, target_type, target_id, metadata)
    values (invite_row.organization_id, actor, 'team.invite_accepted', 'organization_invite', invite_row.id::text,
      jsonb_build_object('role', 'member'));
  return query select organization_row.id, organization_row.slug,
    coalesce((select profile.locale from public.profiles profile where profile.id = actor), 'en');
end;
$$;

create or replace function public.remove_organization_member(p_organization_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare actor uuid := auth.uid(); member_role text; organization_row public.organizations%rowtype;
begin
  if actor is null or p_organization_id is null or p_user_id is null or actor = p_user_id then
    raise exception using errcode = '42501', message = 'Workspace administrator required';
  end if;
  select * into organization_row from public.organizations where id = p_organization_id for update;
  if not found or organization_row.status <> 'active' or not public.user_can_manage_org(p_organization_id) then
    raise exception using errcode = '42501', message = 'Workspace administrator required';
  end if;
  select role into member_role from public.organization_members
    where organization_id = p_organization_id and user_id = p_user_id for update;
  if not found or member_role = 'owner'
    or (member_role = 'admin' and not exists (
      select 1 from public.organization_members m where m.organization_id = p_organization_id
        and m.user_id = actor and m.role = 'owner'
    )) then
    raise exception using errcode = '42501', message = 'Member cannot be removed';
  end if;
  delete from public.organization_members where organization_id = p_organization_id and user_id = p_user_id;
  insert into public.audit_logs (organization_id, actor_id, action, target_type, target_id, metadata)
    values (p_organization_id, actor, 'team.member_removed', 'organization_member', p_user_id::text,
      jsonb_build_object('role', member_role));
end;
$$;

create or replace function public.revoke_organization_invite(p_organization_id uuid, p_invitation_id uuid)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare actor uuid := auth.uid(); invite_email text;
  organization_row public.organizations%rowtype;
begin
  if actor is null or p_organization_id is null or p_invitation_id is null then
    raise exception using errcode = '42501', message = 'Workspace administrator required';
  end if;
  select * into organization_row from public.organizations where id = p_organization_id for update;
  if not found or organization_row.status <> 'active' or not public.user_can_manage_org(p_organization_id) then
    raise exception using errcode = '42501', message = 'Workspace administrator required';
  end if;
  delete from public.organization_invites where id = p_invitation_id and organization_id = p_organization_id
    and accepted_at is null returning email into invite_email;
  if invite_email is null then return false; end if;
  insert into public.audit_logs (organization_id, actor_id, action, target_type, target_id, metadata)
    values (p_organization_id, actor, 'team.invite_revoked', 'organization_invite', p_invitation_id::text,
      '{}'::jsonb);
  return true;
end;
$$;

revoke all on function public.create_organization_invite(uuid,text,text) from public, anon;
grant execute on function public.create_organization_invite(uuid,text,text) to authenticated;
revoke all on function public.get_organization_team(uuid) from public, anon;
grant execute on function public.get_organization_team(uuid) to authenticated;
revoke all on function public.accept_organization_invite(text) from public, anon;
grant execute on function public.accept_organization_invite(text) to authenticated;
revoke all on function public.remove_organization_member(uuid,uuid) from public, anon;
grant execute on function public.remove_organization_member(uuid,uuid) to authenticated;
revoke all on function public.revoke_organization_invite(uuid,uuid) from public, anon;
grant execute on function public.revoke_organization_invite(uuid,uuid) to authenticated;
