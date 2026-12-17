-- Supabase Data API table grants are opt-in on new projects. Keep the grants
-- explicit and let RLS decide which rows each client role can reach.

grant usage on schema public to anon, authenticated, service_role;

-- Keep future objects private until their owning migration grants the access
-- the application actually needs. This also tightens projects created before
-- Supabase changed its public-schema defaults.
alter default privileges for role postgres in schema public
  revoke all privileges on tables from public, anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke all privileges on sequences from public, anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke execute on functions from public, anon, authenticated, service_role;

revoke all privileges on all tables in schema public from public, anon, authenticated, service_role;
revoke all privileges on all sequences in schema public from public, anon, authenticated, service_role;

grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;

do $$
declare
  relation_name text;
begin
  for relation_name in
    select c.relname
    from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('r', 'p')
      and c.relrowsecurity
  loop
    execute format('grant select on table public.%I to authenticated', relation_name);
  end loop;
end;
$$;

-- The anonymous API surface is limited to public product and active plan rows.
grant select on table public.products, public.plans to anon;

-- Direct authenticated writes used by server actions. All remain subject to
-- the matching table policies; other mutations use manager-checked RPCs.
grant insert on table public.organizations to authenticated;
grant update on table public.profiles to authenticated;
grant insert, update on table public.assistants to authenticated;
grant insert on table public.business_customers, public.catalog_items to authenticated;
