-- Retain rate-limit digests only long enough for every supported window to expire.
-- A bounded service-role cleanup runs from the protected daily subscription job.
create or replace function public.purge_expired_public_request_limits(p_limit integer default 5000)
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  removed integer;
begin
  if p_limit is null or p_limit < 1 or p_limit > 50000 then
    raise exception using errcode = '22023', message = 'Invalid cleanup batch size';
  end if;

  with expired as (
    select key_digest, bucket_started_at
    from public.public_request_limits
    where bucket_started_at < clock_timestamp() - interval '48 hours'
    order by bucket_started_at
    limit p_limit
    for update skip locked
  )
  delete from public.public_request_limits as limits
  using expired
  where limits.key_digest = expired.key_digest
    and limits.bucket_started_at = expired.bucket_started_at;

  get diagnostics removed = row_count;
  return removed;
end;
$$;

revoke all on function public.purge_expired_public_request_limits(integer) from public, anon, authenticated;
grant execute on function public.purge_expired_public_request_limits(integer) to service_role;
