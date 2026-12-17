-- Customer support inbox and administrator responses.
alter table public.support_requests
  add column requester_email text,
  add column admin_response text,
  add column responded_at timestamptz,
  add column responded_by uuid references auth.users(id),
  add constraint support_requests_requester_email_length check (requester_email is null or length(requester_email) <= 254),
  add constraint support_requests_admin_response_length check (admin_response is null or length(admin_response) between 1 and 4000);

update public.support_requests request
set requester_email = account.email
from auth.users account
where account.id = request.created_by and request.requester_email is null;

create index support_requests_admin_queue_idx on public.support_requests(status, created_at desc);

-- Members may create/read tickets through the existing RLS policies. All changes
-- to an existing ticket remain controlled by this authenticated admin RPC.
revoke all on public.support_requests from anon, authenticated;
grant select on public.support_requests to authenticated;
create policy support_requests_read_admin on public.support_requests
  for select using (public.is_cyfer_admin());

create or replace function public.submit_support_request(
  p_organization_id uuid,
  p_subject text,
  p_message text
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  actor uuid := auth.uid();
  requester_email text;
  request_id uuid;
begin
  if actor is null or p_organization_id is null or not public.user_can_access_org(p_organization_id) then
    raise exception using errcode = '42501', message = 'Not authorized';
  end if;
  if p_subject is null or length(trim(p_subject)) not between 5 and 160
    or p_message is null or length(trim(p_message)) not between 20 and 4000 then
    raise exception using errcode = '22023', message = 'Invalid support request';
  end if;

  -- Serialize submissions per account so the daily limit cannot be raced.
  perform pg_advisory_xact_lock(hashtextextended(actor::text, 0));
  if (select count(*) from public.support_requests
      where created_by = actor and created_at > now() - interval '24 hours') >= 5 then
    raise exception using errcode = 'P0001', message = 'Support request limit reached';
  end if;

  select email into requester_email from auth.users where id = actor;
  insert into public.support_requests (organization_id, created_by, requester_email, subject, message)
    values (p_organization_id, actor, requester_email, trim(p_subject), trim(p_message))
    returning id into request_id;
  return request_id;
end;
$$;

revoke all on function public.submit_support_request(uuid, text, text) from public, anon;
grant execute on function public.submit_support_request(uuid, text, text) to authenticated;

create or replace function public.admin_respond_to_support_request(
  p_request_id uuid,
  p_status text,
  p_response text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  actor uuid := auth.uid();
  request_row public.support_requests%rowtype;
  clean_response text := nullif(trim(coalesce(p_response, '')), '');
begin
  if actor is null or not public.is_cyfer_admin() then
    raise exception using errcode = '42501', message = 'Not authorized';
  end if;
  if p_request_id is null or p_status is null or p_status not in ('open','in_progress','resolved','closed')
    or length(coalesce(p_response, '')) > 4000 then
    raise exception using errcode = '22023', message = 'Invalid support update';
  end if;

  select * into request_row from public.support_requests where id = p_request_id for update;
  if not found then raise exception using errcode = 'P0002', message = 'Support request not found'; end if;

  update public.support_requests set
    status = p_status,
    admin_response = coalesce(clean_response, admin_response),
    responded_at = case when clean_response is null then responded_at else now() end,
    responded_by = case when clean_response is null then responded_by else actor end,
    updated_at = now()
  where id = p_request_id
  returning * into request_row;

  insert into public.audit_logs (organization_id, actor_id, action, target_type, target_id, metadata)
    values (request_row.organization_id, actor, 'support_request.updated', 'support_request', request_row.id::text,
      jsonb_build_object('status', p_status, 'responded', clean_response is not null));

  return jsonb_build_object(
    'id', request_row.id,
    'requester_email', request_row.requester_email,
    'subject', request_row.subject,
    'admin_response', request_row.admin_response,
    'status', request_row.status,
    'responded_at', request_row.responded_at
  );
end;
$$;

revoke all on function public.admin_respond_to_support_request(uuid, text, text) from public, anon;
grant execute on function public.admin_respond_to_support_request(uuid, text, text) to authenticated;
