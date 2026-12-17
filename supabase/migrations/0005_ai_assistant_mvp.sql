-- CYFER AI Assistant product access, private document storage, and bounded AI usage.

alter table public.assistants
  add column if not exists allowed_domains text[] not null default '{}';

alter table public.assistant_documents
  drop constraint if exists assistant_documents_status_check;
alter table public.assistant_documents
  add constraint assistant_documents_status_check check (status in ('pending','processing','ready','failed'));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'assistant-knowledge',
  'assistant-knowledge',
  false,
  20971520,
  array['application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document','text/plain']
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists assistant_knowledge_signed_upload on storage.objects;
create policy assistant_knowledge_signed_upload on storage.objects for insert to authenticated
  with check (
    objects.bucket_id = 'assistant-knowledge'
    and objects.name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|docx|txt)$'
    and exists (
      select 1 from public.assistants a
      where a.organization_id::text = split_part(objects.name, '/', 1)
        and a.id::text = split_part(objects.name, '/', 2)
        and public.user_can_manage_org(a.organization_id)
        and public.has_product_access(a.organization_id, 'assistant')
    )
  );

drop policy assistants_tenant_all on public.assistants;
create policy assistants_product_read on public.assistants for select
  using (public.user_can_access_org(organization_id) and public.has_product_access(organization_id, 'assistant'));
create policy assistants_product_insert on public.assistants for insert
  with check (public.user_can_manage_org(organization_id) and public.has_product_access(organization_id, 'assistant'));
create policy assistants_product_update on public.assistants for update
  using (public.user_can_manage_org(organization_id) and public.has_product_access(organization_id, 'assistant'))
  with check (public.user_can_manage_org(organization_id) and public.has_product_access(organization_id, 'assistant'));
create policy assistants_product_delete on public.assistants for delete
  using (public.user_can_manage_org(organization_id) and public.has_product_access(organization_id, 'assistant'));

drop policy assistant_documents_tenant_all on public.assistant_documents;
create policy assistant_documents_product_read on public.assistant_documents for select
  using (public.user_can_access_org(organization_id) and public.has_product_access(organization_id, 'assistant'));
drop policy conversations_tenant_all on public.conversations;
create policy conversations_product_read on public.conversations for select
  using (public.user_can_access_org(organization_id) and public.has_product_access(organization_id, 'assistant'));
drop policy conversation_messages_tenant_all on public.conversation_messages;
create policy conversation_messages_product_read on public.conversation_messages for select
  using (public.user_can_access_org(organization_id) and public.has_product_access(organization_id, 'assistant'));

revoke insert, update, delete on public.assistant_documents, public.conversations, public.conversation_messages from anon, authenticated;
grant select on public.assistant_documents, public.conversations, public.conversation_messages to authenticated;

create or replace function public.audit_assistant_settings()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  organization_id uuid;
  assistant_id uuid;
  actor_id uuid;
  action_name text;
  metadata jsonb;
begin
  organization_id := case when tg_op = 'DELETE' then old.organization_id else new.organization_id end;
  assistant_id := case when tg_op = 'DELETE' then old.id else new.id end;
  actor_id := auth.uid();
  action_name := case tg_op when 'INSERT' then 'assistant.created' when 'UPDATE' then 'assistant.settings_updated' else 'assistant.deleted' end;
  metadata := case when tg_op = 'DELETE' then jsonb_build_object('status', old.status)
    else jsonb_build_object('status', new.status, 'allowed_domain_count', cardinality(new.allowed_domains), 'capture_leads', new.capture_leads) end;
  insert into public.audit_logs (organization_id, actor_id, action, target_type, target_id, metadata)
    values (organization_id, actor_id, action_name, 'assistant', assistant_id::text, metadata);
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
drop trigger if exists assistants_audit_settings on public.assistants;
create trigger assistants_audit_settings after insert or update or delete on public.assistants
  for each row execute function public.audit_assistant_settings();

create or replace function public.reserve_assistant_ai_usage(
  p_organization_id uuid,
  p_assistant_id uuid,
  p_reservation_id uuid,
  p_reserved_tokens integer,
  p_reserved_cost_usd numeric,
  p_monthly_budget_usd numeric
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  plan_limits jsonb;
  monthly_limit bigint;
  used_tokens bigint;
  used_cost numeric;
  event_id uuid;
begin
  if p_organization_id is null or p_assistant_id is null or p_reservation_id is null
    or p_reserved_tokens is null or p_reserved_tokens < 1 or p_reserved_tokens > 25000
    or p_reserved_cost_usd is null or p_reserved_cost_usd < 0
    or p_monthly_budget_usd is null or p_monthly_budget_usd <= 0 then
    raise exception using errcode = '22023', message = 'Invalid AI usage reservation';
  end if;

  perform pg_advisory_xact_lock(hashtext('cyfer-ai-monthly-cost-budget'));
  perform pg_advisory_xact_lock(hashtext(p_organization_id::text), hashtext('assistant'));

  select pl.limits into plan_limits
    from public.assistants a
    join public.organizations o on o.id = a.organization_id and o.status = 'active'
    join public.subscriptions s on s.organization_id = a.organization_id and s.product_id = 'assistant'
      and s.status in ('trialing','active') and (s.period_ends_at is null or s.period_ends_at > now())
    join public.plans pl on pl.id = s.plan_id and pl.product_id = s.product_id
    where a.id = p_assistant_id and a.organization_id = p_organization_id;
  if not found then
    raise exception using errcode = '42501', message = 'An active AI Assistant subscription is required';
  end if;
  if jsonb_typeof(plan_limits->'monthly_ai_tokens') is distinct from 'number' then
    raise exception using errcode = '22023', message = 'AI token limit is not configured';
  end if;
  monthly_limit := (plan_limits->>'monthly_ai_tokens')::bigint;
  if monthly_limit < 1 then
    raise exception using errcode = '22023', message = 'AI token limit is not configured';
  end if;

  select coalesce(sum(quantity), 0) into used_tokens
    from public.usage_events
    where organization_id = p_organization_id and product_id = 'assistant'
      and occurred_at >= date_trunc('month', now());
  if used_tokens + p_reserved_tokens > monthly_limit then
    raise exception using errcode = 'P0001', message = 'Monthly AI token limit reached';
  end if;
  select coalesce(sum(estimated_cost_usd), 0) into used_cost
    from public.usage_events
    where occurred_at >= date_trunc('month', now()) and estimated_cost_usd is not null;
  if used_cost + p_reserved_cost_usd > p_monthly_budget_usd then
    raise exception using errcode = 'P0001', message = 'Monthly AI cost budget reached';
  end if;

  insert into public.usage_events (
    organization_id, product_id, event_type, quantity, estimated_cost_usd, idempotency_key, metadata
  ) values (
    p_organization_id, 'assistant', 'assistant.generation_reserved', p_reserved_tokens, p_reserved_cost_usd,
    'assistant:' || p_reservation_id::text,
    jsonb_build_object('assistant_id', p_assistant_id, 'reservation_id', p_reservation_id)
  ) returning id into event_id;
  return event_id;
end;
$$;

create or replace function public.assistant_record_human_reply(
  p_organization_id uuid,
  p_conversation_id uuid,
  p_content text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  conversation_row public.conversations%rowtype;
begin
  if auth.uid() is null or not public.user_can_manage_org(p_organization_id)
    or not public.has_product_access(p_organization_id, 'assistant') then
    raise exception using errcode = '42501', message = 'AI Assistant administrator access is required';
  end if;
  if p_content is null or length(btrim(p_content)) < 1 or length(p_content) > 2000 then
    raise exception using errcode = '22023', message = 'Invalid human reply';
  end if;
  select * into conversation_row from public.conversations
    where id = p_conversation_id and organization_id = p_organization_id for update;
  if not found or conversation_row.status = 'closed' then
    raise exception using errcode = 'P0002', message = 'Conversation not found or closed';
  end if;
  insert into public.conversation_messages (organization_id, conversation_id, role, content)
    values (p_organization_id, p_conversation_id, 'human', btrim(p_content));
  update public.conversations set status = 'handed_off' where id = p_conversation_id and organization_id = p_organization_id;
  insert into public.audit_logs (organization_id, actor_id, action, target_type, target_id)
    values (p_organization_id, auth.uid(), 'assistant.human_reply_sent', 'conversation', p_conversation_id::text);
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.assistant_close_conversation(
  p_organization_id uuid,
  p_conversation_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  conversation_row public.conversations%rowtype;
begin
  if auth.uid() is null or not public.user_can_manage_org(p_organization_id)
    or not public.has_product_access(p_organization_id, 'assistant') then
    raise exception using errcode = '42501', message = 'AI Assistant administrator access is required';
  end if;
  select * into conversation_row from public.conversations
    where id = p_conversation_id and organization_id = p_organization_id for update;
  if not found then raise exception using errcode = 'P0002', message = 'Conversation not found'; end if;
  update public.conversations set status = 'closed', closed_at = now()
    where id = p_conversation_id and organization_id = p_organization_id;
  insert into public.audit_logs (organization_id, actor_id, action, target_type, target_id)
    values (p_organization_id, auth.uid(), 'assistant.conversation_closed', 'conversation', p_conversation_id::text);
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.reserve_assistant_ai_usage(uuid, uuid, uuid, integer, numeric, numeric) from public, anon, authenticated;
grant execute on function public.reserve_assistant_ai_usage(uuid, uuid, uuid, integer, numeric, numeric) to service_role;
revoke all on function public.assistant_record_human_reply(uuid, uuid, text) from public, anon;
revoke all on function public.assistant_close_conversation(uuid, uuid) from public, anon;
grant execute on function public.assistant_record_human_reply(uuid, uuid, text) to authenticated;
grant execute on function public.assistant_close_conversation(uuid, uuid) to authenticated;
