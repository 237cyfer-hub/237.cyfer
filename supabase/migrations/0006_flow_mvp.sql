-- CYFER Flow: tenant-scoped workflow builder, run quotas, schedules and lead capture.

alter table public.workflows
  add column if not exists public_key text not null default encode(gen_random_bytes(24), 'hex'),
  add column if not exists webhook_secret_hash text,
  add column if not exists next_run_at timestamptz,
  add column if not exists archived_at timestamptz,
  add column if not exists revision integer not null default 1 check (revision between 1 and 10000);
alter table public.workflow_steps add column if not exists revision integer not null default 1 check (revision between 1 and 10000);
alter table public.workflow_steps drop constraint if exists workflow_steps_workflow_id_position_key;
create unique index if not exists workflow_steps_revision_position on public.workflow_steps(workflow_id, revision, position);

create unique index if not exists workflows_public_key on public.workflows(public_key);
create index if not exists workflows_due_schedule on public.workflows(next_run_at)
  where enabled and trigger_type = 'schedule' and archived_at is null;

create table if not exists public.workflow_contacts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  workflow_id uuid not null,
  run_id uuid not null,
  name text not null check (length(name) between 1 and 160),
  email text,
  phone text,
  company text,
  consented_at timestamptz not null,
  source_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  foreign key (organization_id, workflow_id) references public.workflows(organization_id, id) on delete cascade,
  foreign key (organization_id, run_id) references public.workflow_runs(organization_id, id) on delete cascade,
  unique (workflow_id, run_id)
);
create index if not exists workflow_contacts_org_created on public.workflow_contacts(organization_id, created_at desc);
alter table public.workflow_contacts enable row level security;

drop policy if exists workflows_tenant_all on public.workflows;
create policy workflows_product_read on public.workflows for select
  using (archived_at is null and public.user_can_access_org(organization_id) and public.has_product_access(organization_id, 'flow'));
create policy workflows_product_archived_read on public.workflows for select
  using (archived_at is not null and public.user_can_access_org(organization_id) and public.has_product_access(organization_id, 'flow'));

drop policy if exists workflow_steps_tenant_all on public.workflow_steps;
create policy workflow_steps_product_read on public.workflow_steps for select
  using (public.user_can_access_org(organization_id) and public.has_product_access(organization_id, 'flow'));
drop policy if exists workflow_runs_tenant_all on public.workflow_runs;
create policy workflow_runs_product_read on public.workflow_runs for select
  using (public.user_can_access_org(organization_id) and public.has_product_access(organization_id, 'flow'));
drop policy if exists workflow_run_steps_tenant_all on public.workflow_run_steps;
create policy workflow_run_steps_product_read on public.workflow_run_steps for select
  using (public.user_can_access_org(organization_id) and public.has_product_access(organization_id, 'flow'));
create policy workflow_contacts_product_read on public.workflow_contacts for select
  using (public.user_can_access_org(organization_id) and public.has_product_access(organization_id, 'flow'));

revoke all on public.workflows, public.workflow_steps, public.workflow_runs, public.workflow_run_steps, public.workflow_contacts from anon, authenticated;
grant select (id, organization_id, name, description, enabled, trigger_type, trigger_config, public_key, next_run_at, archived_at, revision, created_by, created_at, updated_at)
  on public.workflows to authenticated;
grant select on public.workflow_steps, public.workflow_runs, public.workflow_run_steps, public.workflow_contacts to authenticated;

create or replace function public.save_flow_workflow(
  p_organization_id uuid,
  p_workflow_id uuid,
  p_name text,
  p_description text,
  p_trigger_type text,
  p_trigger_config jsonb,
  p_webhook_secret_hash text,
  p_enabled boolean,
  p_steps jsonb
)
returns table(workflow_id uuid, public_key text)
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_plan_limits jsonb;
  v_project_limit bigint;
  v_workflow public.workflows%rowtype;
  v_step jsonb;
  v_step_type text;
  v_config jsonb;
  v_position integer := 0;
  v_minutes integer;
begin
  if p_organization_id is null or auth.uid() is null
    or not public.user_can_manage_org(p_organization_id)
    or not public.has_product_access(p_organization_id, 'flow') then
    raise exception using errcode = '42501', message = 'Flow administrator access is required';
  end if;
  if p_name is null or length(btrim(p_name)) not between 2 and 80
    or p_description is null or length(p_description) > 500
    or p_trigger_type not in ('form_submission','webhook','schedule','manual')
    or p_trigger_config is null or jsonb_typeof(p_trigger_config) is distinct from 'object'
    or p_enabled is null or jsonb_typeof(p_steps) is distinct from 'array'
    or jsonb_array_length(p_steps) < 1 or jsonb_array_length(p_steps) > 6 then
    raise exception using errcode = '22023', message = 'Invalid workflow definition';
  end if;
  if p_trigger_type = 'form_submission' then
    if jsonb_typeof(p_trigger_config->'allowed_domains') is distinct from 'array'
      or jsonb_array_length(p_trigger_config->'allowed_domains') < 1
      or jsonb_array_length(p_trigger_config->'allowed_domains') > 20
      or exists (select 1 from jsonb_array_elements_text(p_trigger_config->'allowed_domains') d
        where d !~ '^(\*\.)?([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$') then
      raise exception using errcode = '22023', message = 'Invalid Flow form domain allowlist';
    end if;
  elsif p_trigger_type = 'schedule' then
    if coalesce(p_trigger_config->>'every_minutes','') !~ '^[0-9]{1,5}$' then
      raise exception using errcode = '22023', message = 'Invalid Flow schedule interval';
    end if;
    v_minutes := (p_trigger_config->>'every_minutes')::integer;
    if v_minutes not between 5 and 10080 then
      raise exception using errcode = '22023', message = 'Flow schedules must be between 5 minutes and 7 days';
    end if;
  elsif p_trigger_type = 'webhook' then
    if p_webhook_secret_hash is null or p_webhook_secret_hash !~ '^[a-f0-9]{64}$' then
      raise exception using errcode = '22023', message = 'A valid webhook secret is required';
    end if;
  end if;

  for v_step in select value from jsonb_array_elements(p_steps) as step(value) loop
    if jsonb_typeof(v_step) is distinct from 'object'
      or v_step->>'type' not in ('condition','email','webhook','create_lead','delay')
      or jsonb_typeof(v_step->'config') is distinct from 'object' then
      raise exception using errcode = '22023', message = 'Invalid Flow step';
    end if;
    v_step_type := v_step->>'type';
    v_config := v_step->'config';
    if v_step_type = 'condition' and (coalesce(v_config->>'path','') !~ '^[A-Za-z][A-Za-z0-9_.-]{0,79}$'
      or coalesce(v_config->>'operator','') not in ('equals','contains','exists')
      or length(coalesce(v_config->>'value','')) > 200) then
      raise exception using errcode = '22023', message = 'Invalid Flow condition';
    elsif v_step_type = 'email' and (coalesce(v_config->>'to','') !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,63}$'
      or length(coalesce(v_config->>'subject','')) not between 1 and 160
      or length(coalesce(v_config->>'body','')) not between 1 and 3000) then
      raise exception using errcode = '22023', message = 'Invalid Flow email action';
    elsif v_step_type = 'webhook' and (coalesce(v_config->>'url','') !~ '^https://[^[:space:]@]+$'
      or length(v_config->>'url') > 2048) then
      raise exception using errcode = '22023', message = 'Invalid Flow webhook action';
    elsif v_step_type = 'delay' and (coalesce(v_config->>'seconds','') !~ '^[1-5]$') then
      raise exception using errcode = '22023', message = 'Flow delay must be between 1 and 5 seconds';
    end if;
    v_position := v_position + 1;
  end loop;

  if p_workflow_id is null then
    select pl.limits into v_plan_limits
      from public.subscriptions s join public.plans pl on pl.id = s.plan_id
      where s.organization_id = p_organization_id and s.product_id = 'flow'
        and s.status in ('trialing','active') and (s.period_ends_at is null or s.period_ends_at > now())
      order by s.created_at desc limit 1;
    if not found or jsonb_typeof(v_plan_limits->'projects') is distinct from 'number' then
      raise exception using errcode = '42501', message = 'An active Flow subscription is required';
    end if;
    v_project_limit := (v_plan_limits->>'projects')::bigint;
    perform pg_advisory_xact_lock(hashtext(p_organization_id::text), hashtext('flow-projects'));
    if (select count(*) from public.workflows w where w.organization_id = p_organization_id and w.archived_at is null) >= v_project_limit then
      raise exception using errcode = 'P0001', message = 'Flow workflow limit reached';
    end if;
    insert into public.workflows (organization_id, name, description, enabled, trigger_type, trigger_config, webhook_secret_hash, next_run_at, created_by)
      values (p_organization_id, btrim(p_name), btrim(p_description), p_enabled, p_trigger_type, p_trigger_config,
        case when p_trigger_type = 'webhook' then p_webhook_secret_hash else null end,
        case when p_trigger_type = 'schedule' and p_enabled then now() + make_interval(mins => v_minutes) else null end,
        auth.uid()) returning * into v_workflow;
    insert into public.audit_logs (organization_id, actor_id, action, target_type, target_id, metadata)
      values (p_organization_id, auth.uid(), 'flow.workflow_created', 'workflow', v_workflow.id::text,
        jsonb_build_object('trigger_type', p_trigger_type, 'step_count', jsonb_array_length(p_steps)));
  else
    select * into v_workflow from public.workflows w
      where w.id = p_workflow_id and w.organization_id = p_organization_id and w.archived_at is null for update;
    if not found then raise exception using errcode = 'P0002', message = 'Workflow not found'; end if;
    if v_workflow.trigger_type <> p_trigger_type then
      raise exception using errcode = '22023', message = 'Workflow trigger type cannot be changed after creation';
    end if;
    update public.workflows set name = btrim(p_name), description = btrim(p_description), enabled = p_enabled, revision = revision + 1,
      trigger_config = p_trigger_config,
      next_run_at = case when p_trigger_type = 'schedule' and p_enabled then now() + make_interval(mins => v_minutes) else null end
      where id = p_workflow_id returning * into v_workflow;
    insert into public.audit_logs (organization_id, actor_id, action, target_type, target_id, metadata)
      values (p_organization_id, auth.uid(), 'flow.workflow_updated', 'workflow', v_workflow.id::text,
        jsonb_build_object('trigger_type', p_trigger_type, 'step_count', jsonb_array_length(p_steps)));
  end if;

  v_position := 0;
  for v_step in select value from jsonb_array_elements(p_steps) as step(value) loop
    insert into public.workflow_steps (organization_id, workflow_id, revision, position, step_type, config)
      values (p_organization_id, v_workflow.id, v_workflow.revision, v_position, v_step->>'type', v_step->'config');
    v_position := v_position + 1;
  end loop;
  return query select v_workflow.id, v_workflow.public_key;
end;
$$;

create or replace function public.start_flow_run(
  p_workflow_id uuid,
  p_idempotency_key text,
  p_trigger_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_workflow public.workflows%rowtype;
  v_plan_limits jsonb;
  v_monthly_limit bigint;
  v_used_runs bigint;
  v_run_id uuid;
begin
  if p_workflow_id is null or p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9._:-]{8,128}$'
    or p_trigger_payload is null or jsonb_typeof(p_trigger_payload) is distinct from 'object'
    or octet_length(p_trigger_payload::text) > 8192 then
    raise exception using errcode = '22023', message = 'Invalid Flow run request';
  end if;
  select * into v_workflow from public.workflows w
    where w.id = p_workflow_id and w.enabled and w.archived_at is null;
  if not found then raise exception using errcode = 'P0002', message = 'Workflow is unavailable'; end if;
  perform pg_advisory_xact_lock(hashtext(v_workflow.organization_id::text), hashtext('flow-runs'));
  select wr.id into v_run_id from public.workflow_runs wr
    where wr.workflow_id = p_workflow_id and wr.idempotency_key = p_idempotency_key;
  if found then return jsonb_build_object('run_id', v_run_id, 'created', false); end if;

  select pl.limits into v_plan_limits
    from public.organizations o
    join public.subscriptions s on s.organization_id = o.id and s.product_id = 'flow'
      and s.status in ('trialing','active') and (s.period_ends_at is null or s.period_ends_at > now())
    join public.plans pl on pl.id = s.plan_id and pl.product_id = 'flow' and pl.is_active
    where o.id = v_workflow.organization_id and o.status = 'active'
    order by s.created_at desc limit 1;
  if not found or jsonb_typeof(v_plan_limits->'monthly_workflow_runs') is distinct from 'number' then
    raise exception using errcode = '42501', message = 'An active Flow subscription is required';
  end if;
  v_monthly_limit := (v_plan_limits->>'monthly_workflow_runs')::bigint;
  if v_monthly_limit < 1 then raise exception using errcode = 'P0001', message = 'Monthly Flow run limit reached'; end if;
  select coalesce(sum(ue.quantity), 0) into v_used_runs from public.usage_events ue
    where ue.organization_id = v_workflow.organization_id and ue.product_id = 'flow' and ue.event_type = 'flow.run'
      and ue.occurred_at >= date_trunc('month', now());
  if v_used_runs >= v_monthly_limit then raise exception using errcode = 'P0001', message = 'Monthly Flow run limit reached'; end if;

  insert into public.workflow_runs (organization_id, workflow_id, trigger_payload, status, idempotency_key)
    values (v_workflow.organization_id, p_workflow_id, p_trigger_payload, 'queued', p_idempotency_key)
    returning id into v_run_id;
  insert into public.usage_events (organization_id, product_id, event_type, quantity, idempotency_key, metadata)
    values (v_workflow.organization_id, 'flow', 'flow.run', 1, 'flowrun:' || v_run_id::text,
      jsonb_build_object('workflow_id', p_workflow_id, 'run_id', v_run_id));
  return jsonb_build_object('run_id', v_run_id, 'created', true);
end;
$$;

create or replace function public.archive_flow_workflow(p_organization_id uuid, p_workflow_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  if auth.uid() is null or not public.user_can_manage_org(p_organization_id)
    or not public.has_product_access(p_organization_id, 'flow') then
    raise exception using errcode = '42501', message = 'Flow administrator access is required';
  end if;
  update public.workflows set enabled = false, archived_at = now(), next_run_at = null
    where id = p_workflow_id and organization_id = p_organization_id and archived_at is null;
  if not found then raise exception using errcode = 'P0002', message = 'Workflow not found'; end if;
  insert into public.audit_logs (organization_id, actor_id, action, target_type, target_id)
    values (p_organization_id, auth.uid(), 'flow.workflow_archived', 'workflow', p_workflow_id::text);
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.set_flow_workflow_enabled(p_organization_id uuid, p_workflow_id uuid, p_enabled boolean)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_workflow public.workflows%rowtype;
  v_minutes integer;
begin
  if auth.uid() is null or not public.user_can_manage_org(p_organization_id)
    or not public.has_product_access(p_organization_id, 'flow') or p_enabled is null then
    raise exception using errcode = '42501', message = 'Flow administrator access is required';
  end if;
  select * into v_workflow from public.workflows w
    where w.id = p_workflow_id and w.organization_id = p_organization_id and w.archived_at is null for update;
  if not found then raise exception using errcode = 'P0002', message = 'Workflow not found'; end if;
  if p_enabled and not exists (select 1 from public.workflow_steps s
    where s.workflow_id = p_workflow_id and s.organization_id = p_organization_id and s.revision = v_workflow.revision) then
    raise exception using errcode = '22023', message = 'Workflow needs at least one step before activation';
  end if;
  v_minutes := case when v_workflow.trigger_type = 'schedule' then (v_workflow.trigger_config->>'every_minutes')::integer else null end;
  update public.workflows set enabled = p_enabled,
    next_run_at = case when p_enabled and v_workflow.trigger_type = 'schedule' then now() + make_interval(mins => v_minutes) else null end
    where id = p_workflow_id and organization_id = p_organization_id;
  insert into public.audit_logs (organization_id, actor_id, action, target_type, target_id, metadata)
    values (p_organization_id, auth.uid(), case when p_enabled then 'flow.workflow_enabled' else 'flow.workflow_paused' end,
      'workflow', p_workflow_id::text, jsonb_build_object('enabled', p_enabled));
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.save_flow_workflow(uuid, uuid, text, text, text, jsonb, text, boolean, jsonb) from public, anon;
grant execute on function public.save_flow_workflow(uuid, uuid, text, text, text, jsonb, text, boolean, jsonb) to authenticated;
revoke all on function public.start_flow_run(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.start_flow_run(uuid, text, jsonb) to service_role;
revoke all on function public.archive_flow_workflow(uuid, uuid) from public, anon;
grant execute on function public.archive_flow_workflow(uuid, uuid) to authenticated;
revoke all on function public.set_flow_workflow_enabled(uuid, uuid, boolean) from public, anon;
grant execute on function public.set_flow_workflow_enabled(uuid, uuid, boolean) to authenticated;
