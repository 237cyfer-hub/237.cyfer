-- CYFER Marketing AI: tenant-scoped brand voice, generated drafts and a human-managed calendar.
create table if not exists public.marketing_brand_profiles (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  brand_name text not null check (length(brand_name) between 2 and 120),
  voice text not null check (length(voice) between 10 and 1200),
  audience text not null check (length(audience) between 2 and 500),
  offer text not null default '' check (length(offer) <= 500),
  call_to_action text not null default '' check (length(call_to_action) <= 200),
  default_language text not null default 'en' check (default_language in ('en','fr')),
  updated_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.marketing_drafts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  created_by uuid references auth.users(id),
  content_type text not null check (content_type in ('social_post','ad_copy','product_description','marketing_email','campaign_ideas','hashtags')),
  language text not null check (language in ('en','fr')),
  channel text not null check (channel in ('facebook','instagram','linkedin','email','website','other')),
  title text not null check (length(title) between 2 and 120),
  brief text not null check (length(brief) between 10 and 1800),
  content text not null check (length(content) between 1 and 12000),
  provider text not null check (provider in ('anthropic','openai')),
  model text not null check (length(model) between 1 and 160),
  input_tokens integer not null check (input_tokens >= 0),
  output_tokens integer not null check (output_tokens >= 0),
  estimated_cost_usd numeric(12,6) not null check (estimated_cost_usd >= 0),
  created_at timestamptz not null default now(),
  unique (organization_id,id)
);
create index if not exists marketing_drafts_recent on public.marketing_drafts(organization_id,created_at desc);

create table if not exists public.marketing_calendar_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  draft_id uuid,
  title text not null check (length(title) between 2 and 120),
  channel text not null check (channel in ('facebook','instagram','linkedin','email','website','other')),
  scheduled_at timestamptz not null,
  status text not null default 'scheduled' check (status in ('scheduled','done','cancelled')),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id,id),
  foreign key (organization_id,draft_id) references public.marketing_drafts(organization_id,id) on delete set null (draft_id)
);
create index if not exists marketing_calendar_upcoming on public.marketing_calendar_items(organization_id,scheduled_at) where status = 'scheduled';
create trigger marketing_brand_profiles_updated_at before update on public.marketing_brand_profiles for each row execute function public.set_updated_at();
create trigger marketing_calendar_items_updated_at before update on public.marketing_calendar_items for each row execute function public.set_updated_at();

alter table public.marketing_brand_profiles enable row level security;
alter table public.marketing_drafts enable row level security;
alter table public.marketing_calendar_items enable row level security;
create policy marketing_brand_read on public.marketing_brand_profiles for select
  using (public.user_can_access_org(organization_id) and public.has_product_access(organization_id,'marketing-ai'));
create policy marketing_drafts_read on public.marketing_drafts for select
  using (public.user_can_access_org(organization_id) and public.has_product_access(organization_id,'marketing-ai'));
create policy marketing_calendar_read on public.marketing_calendar_items for select
  using (public.user_can_access_org(organization_id) and public.has_product_access(organization_id,'marketing-ai'));
revoke all on public.marketing_brand_profiles,public.marketing_drafts,public.marketing_calendar_items from anon,authenticated;
grant select on public.marketing_brand_profiles,public.marketing_drafts,public.marketing_calendar_items to authenticated;

create or replace function public.save_marketing_brand_profile(
  p_organization_id uuid,p_brand_name text,p_voice text,p_audience text,p_offer text,p_call_to_action text,p_default_language text
) returns jsonb language plpgsql security definer set search_path = pg_catalog,public,pg_temp as $$
begin
  if auth.uid() is null or not public.user_can_manage_org(p_organization_id)
    or not public.has_product_access(p_organization_id,'marketing-ai') then
    raise exception using errcode='42501',message='Marketing AI administrator access is required';
  end if;
  if p_brand_name is null or length(btrim(p_brand_name)) not between 2 and 120
    or p_voice is null or length(btrim(p_voice)) not between 10 and 1200
    or p_audience is null or length(btrim(p_audience)) not between 2 and 500
    or p_offer is null or length(p_offer)>500 or p_call_to_action is null or length(p_call_to_action)>200
    or p_default_language not in ('en','fr') then
    raise exception using errcode='22023',message='Invalid marketing brand profile';
  end if;
  insert into public.marketing_brand_profiles(organization_id,brand_name,voice,audience,offer,call_to_action,default_language,updated_by)
    values(p_organization_id,btrim(p_brand_name),btrim(p_voice),btrim(p_audience),btrim(p_offer),btrim(p_call_to_action),p_default_language,auth.uid())
    on conflict(organization_id) do update set brand_name=excluded.brand_name,voice=excluded.voice,audience=excluded.audience,
      offer=excluded.offer,call_to_action=excluded.call_to_action,default_language=excluded.default_language,updated_by=auth.uid();
  insert into public.audit_logs(organization_id,actor_id,action,target_type,target_id)
    values(p_organization_id,auth.uid(),'marketing.brand_profile_updated','marketing_brand',p_organization_id::text);
  return jsonb_build_object('ok',true);
end; $$;

create or replace function public.save_marketing_calendar_item(
  p_organization_id uuid,p_item_id uuid,p_draft_id uuid,p_title text,p_channel text,p_scheduled_at timestamptz,p_status text
) returns uuid language plpgsql security definer set search_path = pg_catalog,public,pg_temp as $$
declare v_id uuid;
begin
  if auth.uid() is null or not public.user_can_access_org(p_organization_id)
    or not public.has_product_access(p_organization_id,'marketing-ai') then
    raise exception using errcode='42501',message='Marketing AI workspace access is required';
  end if;
  if p_title is null or length(btrim(p_title)) not between 2 and 120
    or p_channel not in ('facebook','instagram','linkedin','email','website','other')
    or p_scheduled_at is null or p_scheduled_at < now()-interval '1 day' or p_scheduled_at > now()+interval '365 days'
    or p_status not in ('scheduled','done','cancelled') then
    raise exception using errcode='22023',message='Invalid marketing calendar item';
  end if;
  if p_draft_id is not null and not exists(select 1 from public.marketing_drafts d where d.id=p_draft_id and d.organization_id=p_organization_id) then
    raise exception using errcode='42501',message='Marketing draft is unavailable';
  end if;
  if p_item_id is null then
    insert into public.marketing_calendar_items(organization_id,draft_id,title,channel,scheduled_at,status,created_by)
      values(p_organization_id,p_draft_id,btrim(p_title),p_channel,p_scheduled_at,p_status,auth.uid()) returning id into v_id;
  else
    update public.marketing_calendar_items set draft_id=p_draft_id,title=btrim(p_title),channel=p_channel,scheduled_at=p_scheduled_at,status=p_status
      where id=p_item_id and organization_id=p_organization_id returning id into v_id;
    if v_id is null then raise exception using errcode='P0002',message='Calendar item not found'; end if;
  end if;
  return v_id;
end; $$;

create or replace function public.reserve_marketing_ai_usage(
  p_organization_id uuid,p_reservation_id uuid,p_reserved_tokens integer,p_reserved_cost_usd numeric,p_monthly_budget_usd numeric
) returns uuid language plpgsql security definer set search_path = pg_catalog,public,pg_temp as $$
declare v_limits jsonb;v_limit bigint;v_used bigint;v_cost numeric;v_event_id uuid;
begin
  if p_organization_id is null or p_reservation_id is null or p_reserved_tokens not between 1 and 25000
    or p_reserved_cost_usd is null or p_reserved_cost_usd<0 or p_monthly_budget_usd is null or p_monthly_budget_usd<=0 then
    raise exception using errcode='22023',message='Invalid Marketing AI usage reservation';
  end if;
  perform pg_advisory_xact_lock(hashtext('cyfer-ai-monthly-cost-budget'));
  perform pg_advisory_xact_lock(hashtext(p_organization_id::text),hashtext('marketing-ai'));
  select pl.limits into v_limits from public.organizations o
    join public.subscriptions s on s.organization_id=o.id and s.product_id='marketing-ai'
      and s.status in ('trialing','active') and (s.period_ends_at is null or s.period_ends_at>now())
    join public.plans pl on pl.id=s.plan_id and pl.product_id=s.product_id
    where o.id=p_organization_id and o.status='active' order by s.created_at desc limit 1;
  if not found then raise exception using errcode='42501',message='An active Marketing AI subscription is required'; end if;
  if jsonb_typeof(v_limits->'monthly_ai_tokens') is distinct from 'number' then
    raise exception using errcode='22023',message='AI token limit is not configured'; end if;
  v_limit:=(v_limits->>'monthly_ai_tokens')::bigint;
  select coalesce(sum(quantity),0) into v_used from public.usage_events where organization_id=p_organization_id
    and product_id='marketing-ai' and occurred_at>=date_trunc('month',now());
  if v_used+p_reserved_tokens>v_limit then raise exception using errcode='P0001',message='Monthly AI token limit reached'; end if;
  select coalesce(sum(estimated_cost_usd),0) into v_cost from public.usage_events where occurred_at>=date_trunc('month',now()) and estimated_cost_usd is not null;
  if v_cost+p_reserved_cost_usd>p_monthly_budget_usd then raise exception using errcode='P0001',message='Monthly AI cost budget reached'; end if;
  insert into public.usage_events(organization_id,product_id,event_type,quantity,estimated_cost_usd,idempotency_key,metadata)
    values(p_organization_id,'marketing-ai','marketing.generation_reserved',p_reserved_tokens,p_reserved_cost_usd,
      'marketing-ai:'||p_reservation_id::text,jsonb_build_object('reservation_id',p_reservation_id)) returning id into v_event_id;
  return v_event_id;
end; $$;

revoke all on function public.save_marketing_brand_profile(uuid,text,text,text,text,text,text) from public,anon;
revoke all on function public.save_marketing_calendar_item(uuid,uuid,uuid,text,text,timestamptz,text) from public,anon;
revoke all on function public.reserve_marketing_ai_usage(uuid,uuid,integer,numeric,numeric) from public,anon,authenticated;
grant execute on function public.save_marketing_brand_profile(uuid,text,text,text,text,text,text) to authenticated;
grant execute on function public.save_marketing_calendar_item(uuid,uuid,uuid,text,text,timestamptz,text) to authenticated;
grant execute on function public.reserve_marketing_ai_usage(uuid,uuid,integer,numeric,numeric) to service_role;
