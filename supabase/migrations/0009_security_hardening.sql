-- Harden existing SECURITY DEFINER helpers against writable-schema object shadowing.
revoke create on schema public from public, anon, authenticated;

alter function public.set_updated_at() set search_path = pg_catalog, public, pg_temp;
alter function public.is_cyfer_admin() set search_path = pg_catalog, public, pg_temp;
alter function public.user_can_access_org(uuid) set search_path = pg_catalog, public, pg_temp;
alter function public.user_can_manage_org(uuid) set search_path = pg_catalog, public, pg_temp;
alter function public.add_organization_owner() set search_path = pg_catalog, public, pg_temp;
alter function public.consume_public_request_limit(text, integer, integer) set search_path = pg_catalog, public, pg_temp;
alter function public.handle_new_auth_user() set search_path = pg_catalog, public, pg_temp;

revoke all on function public.is_cyfer_admin() from public;
revoke all on function public.user_can_access_org(uuid) from public;
revoke all on function public.user_can_manage_org(uuid) from public;
grant execute on function public.is_cyfer_admin() to anon, authenticated;
grant execute on function public.user_can_access_org(uuid) to anon, authenticated;
grant execute on function public.user_can_manage_org(uuid) to anon, authenticated;

revoke all on function public.add_organization_owner() from public, anon, authenticated;
revoke all on function public.handle_new_auth_user() from public, anon, authenticated;
revoke all on function public.consume_public_request_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_public_request_limit(text, integer, integer) to service_role;
