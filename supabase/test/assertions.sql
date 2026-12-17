-- Run after applying every migration to the disposable PostgreSQL database.
do $$
declare
  unprotected_tables text;
begin
  select string_agg(format('%I', c.relname), ', ' order by c.relname)
  into unprotected_tables
  from pg_catalog.pg_class c
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relkind in ('r', 'p')
    and not c.relrowsecurity;

  if unprotected_tables is not null then
    raise exception 'public tables without RLS: %', unprotected_tables;
  end if;

  if not has_schema_privilege('authenticated', 'public', 'USAGE')
    or not has_schema_privilege('anon', 'public', 'USAGE') then
    raise exception 'API roles are missing public schema usage';
  end if;

  if not has_table_privilege('authenticated', 'public.organizations', 'SELECT')
    or not has_table_privilege('authenticated', 'public.organizations', 'INSERT')
    or has_table_privilege('authenticated', 'public.organizations', 'UPDATE')
    or has_table_privilege('authenticated', 'public.organizations', 'DELETE') then
    raise exception 'authenticated organization grants are not least-privilege';
  end if;

  if not has_table_privilege('authenticated', 'public.assistants', 'SELECT')
    or not has_table_privilege('authenticated', 'public.assistants', 'INSERT')
    or not has_table_privilege('authenticated', 'public.assistants', 'UPDATE')
    or has_table_privilege('authenticated', 'public.assistants', 'DELETE') then
    raise exception 'authenticated assistant grants are not least-privilege';
  end if;

  if not has_table_privilege('authenticated', 'public.business_customers', 'SELECT')
    or not has_table_privilege('authenticated', 'public.business_customers', 'INSERT')
    or has_table_privilege('authenticated', 'public.business_customers', 'UPDATE')
    or has_table_privilege('authenticated', 'public.business_customers', 'DELETE') then
    raise exception 'Business Desk grants are not least-privilege';
  end if;

  if not has_table_privilege('anon', 'public.products', 'SELECT')
    or not has_table_privilege('anon', 'public.plans', 'SELECT')
    or has_table_privilege('anon', 'public.organizations', 'SELECT')
    or has_table_privilege('anon', 'public.leads', 'SELECT')
    or has_table_privilege('anon', 'public.assistants', 'SELECT') then
    raise exception 'anonymous API grants exceed the public catalog';
  end if;

  if not has_table_privilege('service_role', 'public.leads', 'INSERT')
    or not has_table_privilege('service_role', 'public.leads', 'UPDATE')
    or not has_table_privilege('service_role', 'public.leads', 'DELETE')
    or not has_table_privilege('service_role', 'public.payment_events', 'INSERT')
    or not has_table_privilege('service_role', 'public.payment_events', 'UPDATE')
    or not has_table_privilege('service_role', 'public.payment_events', 'DELETE') then
    raise exception 'service_role is missing server-side table access';
  end if;

end;
$$;

create table public.cyfer_ci_default_table_probe (id integer);
create sequence public.cyfer_ci_default_sequence_probe;
create function public.cyfer_ci_default_function_probe()
returns integer
language sql
as $$ select 1 $$;

do $$
begin
  if has_table_privilege('anon', 'public.cyfer_ci_default_table_probe', 'SELECT')
    or has_table_privilege('authenticated', 'public.cyfer_ci_default_table_probe', 'SELECT')
    or has_table_privilege('service_role', 'public.cyfer_ci_default_table_probe', 'SELECT')
    or has_sequence_privilege('anon', 'public.cyfer_ci_default_sequence_probe', 'USAGE')
    or has_sequence_privilege('authenticated', 'public.cyfer_ci_default_sequence_probe', 'USAGE')
    or has_sequence_privilege('service_role', 'public.cyfer_ci_default_sequence_probe', 'USAGE')
    or has_function_privilege('anon', 'public.cyfer_ci_default_function_probe()', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.cyfer_ci_default_function_probe()', 'EXECUTE')
    or has_function_privilege('service_role', 'public.cyfer_ci_default_function_probe()', 'EXECUTE') then
    raise exception 'future public objects inherit unexpected API privileges';
  end if;
end;
$$;

drop function public.cyfer_ci_default_function_probe();
drop sequence public.cyfer_ci_default_sequence_probe;
drop table public.cyfer_ci_default_table_probe;

begin;

insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('11111111-1111-4111-8111-111111111111', 'owner-a@example.test', now(), '{"full_name":"Owner A"}'),
  ('22222222-2222-4222-8222-222222222222', 'owner-b@example.test', now(), '{"full_name":"Owner B"}'),
  ('33333333-3333-4333-8333-333333333333', 'member-a@example.test', now(), '{"full_name":"Member A"}');

select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
insert into public.organizations (id, name, slug, created_by) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Tenant A', 'tenant-a', '11111111-1111-4111-8111-111111111111');

select set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);
insert into public.organizations (id, name, slug, created_by) values
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Tenant B', 'tenant-b', '22222222-2222-4222-8222-222222222222');

insert into public.organization_members (organization_id, user_id, role) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '33333333-3333-4333-8333-333333333333', 'member');

insert into public.plans (id, product_id, tier, cadence, currency, amount_minor, limits, is_active) values
  ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'business-desk', 'starter', 'monthly', 'XAF', 5000, '{}', true),
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'assistant', 'starter', 'monthly', 'XAF', 5000, '{}', true);
insert into public.subscriptions (organization_id, product_id, plan_id, status, currency, amount_minor, period_started_at, period_ends_at) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'business-desk', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'active', 'XAF', 5000, now(), now() + interval '1 month'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'assistant', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'active', 'XAF', 5000, now(), now() + interval '1 month');

insert into public.business_customers (organization_id, name) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Tenant A customer'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Tenant B customer');
insert into public.assistants (id, organization_id, name, created_by) values
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Tenant A assistant', '11111111-1111-4111-8111-111111111111');

set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);

do $$
declare
  visible_count integer;
  blocked boolean;
begin
  select count(*) into visible_count from public.organizations;
  if visible_count <> 1 or exists (select 1 from public.organizations where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb') then
    raise exception 'tenant A can see another organization';
  end if;

  select count(*) into visible_count from public.profiles;
  if visible_count <> 1 then
    raise exception 'profile policy does not isolate the authenticated user';
  end if;

  select count(*) into visible_count from public.business_customers;
  if visible_count <> 1 then
    raise exception 'Business Desk tenant or subscription policy did not return tenant A data';
  end if;

  insert into public.business_customers (organization_id, name)
  values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Owner-created customer');
  update public.assistants set name = 'Owner-updated assistant'
  where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  if not found then
    raise exception 'assistant owner update did not pass its grant and RLS policy';
  end if;

  insert into public.organizations (name, slug, created_by)
  values ('Tenant A second workspace', 'tenant-a-second', auth.uid());

  blocked := false;
  begin
    insert into public.business_customers (organization_id, name)
    values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'cross-tenant attempt');
  exception when insufficient_privilege then
    blocked := true;
  end;
  if not blocked then
    raise exception 'cross-tenant Business Desk write was accepted';
  end if;
end;
$$;

select set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);
do $$
declare
  visible_count integer;
begin
  select count(*) into visible_count from public.organizations;
  if visible_count <> 1 then
    raise exception 'tenant B can see another organization';
  end if;
  select count(*) into visible_count from public.business_customers;
  if visible_count <> 0 then
    raise exception 'Business Desk data was visible without an active subscription';
  end if;
end;
$$;

select set_config('request.jwt.claim.sub', '33333333-3333-4333-8333-333333333333', true);
do $$
declare
  blocked boolean := false;
begin
  begin
    insert into public.assistants (organization_id, name, created_by)
    values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Member attempt', auth.uid());
  exception when insufficient_privilege then
    blocked := true;
  end;
  if not blocked then
    raise exception 'team member bypassed the assistant manager policy';
  end if;
end;
$$;

rollback;
