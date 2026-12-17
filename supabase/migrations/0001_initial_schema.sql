-- CYFER multi-tenant schema; apply to a fresh Supabase project.
create extension if not exists pgcrypto;

-- Public tables are accessed through grants and RLS, never client-owned schema objects.
revoke create on schema public from public, anon, authenticated;

create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = pg_catalog, public, pg_temp as $$
begin new.updated_at = now(); return new; end;
$$;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  locale text not null default 'en' check (locale in ('en', 'fr')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  granted_by uuid references auth.users(id), granted_at timestamptz not null default now()
);
create or replace function public.is_cyfer_admin()
returns boolean language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select exists (select 1 from public.admin_users where user_id = auth.uid());
$$;

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 160),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$'),
  default_currency text not null default 'XAF' check (default_currency in ('XAF', 'EUR', 'USD')),
  status text not null default 'active' check (status in ('active', 'suspended', 'closed')),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.organization_members (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'admin', 'member')),
  invited_by uuid references auth.users(id), created_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);
create or replace function public.user_can_access_org(target_org uuid)
returns boolean language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select public.is_cyfer_admin() or exists (
    select 1 from public.organization_members m
    join public.organizations o on o.id = m.organization_id
    where m.organization_id = target_org and m.user_id = auth.uid() and o.status = 'active'
  );
$$;
create or replace function public.user_can_manage_org(target_org uuid)
returns boolean language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select public.is_cyfer_admin() or exists (
    select 1 from public.organization_members m
    join public.organizations o on o.id = m.organization_id
    where m.organization_id = target_org and m.user_id = auth.uid() and m.role in ('owner', 'admin') and o.status = 'active'
  );
$$;
create or replace function public.add_organization_owner()
returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if auth.uid() is null or new.created_by <> auth.uid() then raise exception 'Authenticated owner required'; end if;
  insert into public.organization_members (organization_id, user_id, role) values (new.id, new.created_by, 'owner');
  return new;
end;
$$;
create trigger organizations_add_owner after insert on public.organizations
for each row execute function public.add_organization_owner();

create table public.products (
  id text primary key check (id in ('assistant', 'flow', 'booking', 'business-desk', 'marketing-ai')),
  name text not null, route text not null unique, description text not null default '',
  enabled boolean not null default true, created_at timestamptz not null default now()
);
create table public.plans (
  id uuid primary key default gen_random_uuid(), product_id text not null references public.products(id),
  tier text not null check (tier in ('starter', 'professional', 'business')),
  cadence text not null check (cadence in ('monthly', 'quarterly', 'annual', 'one_time')),
  currency text not null check (currency in ('XAF', 'EUR', 'USD')),
  amount_minor bigint not null check (amount_minor >= 0), limits jsonb not null default '{}'::jsonb,
  is_active boolean not null default true, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (product_id, tier, cadence, currency)
);
create table public.subscriptions (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id),
  product_id text not null references public.products(id), plan_id uuid not null references public.plans(id),
  status text not null default 'pending' check (status in ('pending','trialing','active','past_due','cancelled','expired','suspended')),
  currency text not null check (currency in ('XAF','EUR','USD')), amount_minor bigint not null check (amount_minor >= 0),
  period_started_at timestamptz, period_ends_at timestamptz, cancel_at_period_end boolean not null default false,
  cancelled_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create unique index subscriptions_one_current_product on public.subscriptions (organization_id, product_id)
  where status in ('trialing','active','past_due');
create table public.payments (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id),
  subscription_id uuid references public.subscriptions(id), provider text not null, provider_reference text not null,
  provider_transaction_id text, status text not null default 'pending' check (status in ('pending','processing','succeeded','failed','cancelled','refunded','partially_refunded')),
  amount_minor bigint not null check (amount_minor > 0), currency text not null check (currency in ('XAF','EUR','USD')),
  refund_amount_minor bigint not null default 0 check (refund_amount_minor >= 0), checkout_url text, verified_at timestamptz,
  metadata jsonb not null default '{}'::jsonb, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (provider, provider_reference), unique (provider, provider_transaction_id)
);
create table public.payment_events (
  id uuid primary key default gen_random_uuid(), payment_id uuid references public.payments(id), provider text not null,
  provider_event_id text not null, event_type text not null, body_digest text not null,
  received_at timestamptz not null default now(), processed_at timestamptz, processing_error text,
  unique (provider, provider_event_id)
);
create table public.usage_events (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id),
  product_id text not null references public.products(id), event_type text not null, quantity bigint not null default 1 check (quantity >= 0),
  provider text, model text, input_tokens integer, output_tokens integer, estimated_cost_usd numeric(12,6),
  idempotency_key text, metadata jsonb not null default '{}'::jsonb, occurred_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);
create unique index usage_events_idempotency_key on public.usage_events (organization_id, idempotency_key) where idempotency_key is not null;
create index usage_events_org_time on public.usage_events (organization_id, occurred_at desc);
create table public.audit_logs (
  id uuid primary key default gen_random_uuid(), organization_id uuid references public.organizations(id),
  actor_id uuid references auth.users(id), action text not null, target_type text not null, target_id text,
  metadata jsonb not null default '{}'::jsonb, created_at timestamptz not null default now()
);
create table public.leads (
  id uuid primary key default gen_random_uuid(), name text not null, company text not null, email text not null,
  phone text, industry text, business_challenges text not null, desired_automation text not null,
  locale text not null default 'en' check (locale in ('en','fr')),
  status text not null default 'new' check (status in ('new','contacted','qualified','closed','spam')),
  consented_at timestamptz not null default now(), created_at timestamptz not null default now()
);
create table public.public_request_limits (
  key_digest text not null,
  bucket_started_at timestamptz not null,
  request_count integer not null check (request_count > 0),
  primary key (key_digest, bucket_started_at)
);
create index public_request_limits_expiry on public.public_request_limits (bucket_started_at);
create or replace function public.consume_public_request_limit(p_key_digest text, p_limit integer, p_window_seconds integer)
returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  bucket_start timestamptz;
  current_count integer;
begin
  if p_limit < 1 or p_limit > 100 or p_window_seconds < 60 or p_window_seconds > 86400 then
    raise exception 'Invalid rate limit parameters';
  end if;
  bucket_start := to_timestamp(floor(extract(epoch from clock_timestamp()) / p_window_seconds) * p_window_seconds);
  insert into public.public_request_limits (key_digest, bucket_started_at, request_count)
  values (p_key_digest, bucket_start, 1)
  on conflict (key_digest, bucket_started_at) do update
    set request_count = public.public_request_limits.request_count + 1
  returning request_count into current_count;
  return current_count <= p_limit;
end;
$$;
revoke all on function public.consume_public_request_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_public_request_limit(text, integer, integer) to service_role;
create table public.support_requests (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id),
  created_by uuid not null references auth.users(id), subject text not null, message text not null,
  status text not null default 'open' check (status in ('open','in_progress','resolved','closed')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

-- CYFER AI Assistant
create table public.assistants (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id),
  name text not null, personality text not null default '', instructions text not null default '',
  timezone text not null default 'Africa/Douala', opening_hours jsonb not null default '{}'::jsonb,
  capture_leads boolean not null default true, status text not null default 'draft' check (status in ('draft','published','paused')),
  public_key text not null unique default encode(gen_random_bytes(24), 'hex'), created_by uuid references auth.users(id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.assistant_documents (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id),
  assistant_id uuid not null references public.assistants(id) on delete cascade, filename text not null, mime_type text not null,
  file_size_bytes bigint not null check (file_size_bytes between 1 and 20971520), storage_path text not null unique,
  extracted_text text, status text not null default 'pending' check (status in ('pending','ready','failed')),
  error_message text, uploaded_at timestamptz not null default now()
);
create table public.conversations (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id),
  assistant_id uuid not null references public.assistants(id), source text not null default 'widget' check (source in ('widget','dashboard','api')),
  status text not null default 'open' check (status in ('open','handed_off','closed')),
  visitor_name text, visitor_email text, lead_captured_at timestamptz, started_at timestamptz not null default now(), closed_at timestamptz
);
create table public.conversation_messages (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  role text not null check (role in ('user','assistant','human')), content text not null, created_at timestamptz not null default now()
);

-- CYFER Flow
create table public.workflows (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id),
  name text not null, description text not null default '', enabled boolean not null default false,
  trigger_type text not null check (trigger_type in ('form_submission','webhook','schedule','manual')),
  trigger_config jsonb not null default '{}'::jsonb, created_by uuid references auth.users(id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.workflow_steps (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id),
  workflow_id uuid not null references public.workflows(id) on delete cascade, position integer not null check (position >= 0),
  step_type text not null check (step_type in ('condition','email','webhook','create_lead','delay')),
  config jsonb not null default '{}'::jsonb, created_at timestamptz not null default now(), unique (workflow_id, position)
);
create table public.workflow_runs (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id),
  workflow_id uuid not null references public.workflows(id), trigger_payload jsonb not null default '{}'::jsonb,
  status text not null default 'queued' check (status in ('queued','running','succeeded','failed','cancelled')),
  idempotency_key text, started_at timestamptz, finished_at timestamptz, error_message text, created_at timestamptz not null default now()
);
create unique index workflow_runs_idempotency on public.workflow_runs (workflow_id, idempotency_key) where idempotency_key is not null;
create table public.workflow_run_steps (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id),
  run_id uuid not null references public.workflow_runs(id) on delete cascade, step_id uuid references public.workflow_steps(id),
  position integer not null, status text not null check (status in ('running','succeeded','failed','skipped')),
  input jsonb not null default '{}'::jsonb, output jsonb not null default '{}'::jsonb, error_message text,
  started_at timestamptz not null default now(), finished_at timestamptz
);

-- CYFER Booking AI
create table public.booking_profiles (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null unique references public.organizations(id),
  public_slug text not null unique, timezone text not null default 'Africa/Douala',
  currency text not null default 'XAF' check (currency in ('XAF','EUR','USD')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.services (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id),
  name text not null, description text not null default '', duration_minutes integer not null check (duration_minutes between 5 and 1440),
  price_minor bigint not null default 0 check (price_minor >= 0), currency text not null default 'XAF' check (currency in ('XAF','EUR','USD')),
  active boolean not null default true, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.availability_rules (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id),
  service_id uuid references public.services(id) on delete cascade, weekday smallint not null check (weekday between 0 and 6),
  starts_local time not null, ends_local time not null, effective_from date, effective_until date, active boolean not null default true,
  check (ends_local > starts_local)
);
create table public.appointments (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id),
  service_id uuid not null references public.services(id), customer_name text not null, customer_email text not null, customer_phone text,
  starts_at timestamptz not null, ends_at timestamptz not null,
  status text not null default 'confirmed' check (status in ('pending','confirmed','cancelled','completed','no_show')),
  public_token text not null unique default encode(gen_random_bytes(24), 'hex'), customer_note text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), check (ends_at > starts_at)
);
create index appointments_org_start on public.appointments (organization_id, starts_at);

-- CYFER Business Desk
create table public.business_customers (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id),
  name text not null, email text, phone text, address text, notes text not null default '',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.catalog_items (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id),
  kind text not null check (kind in ('product','service')), name text not null, description text not null default '',
  unit_price_minor bigint not null check (unit_price_minor >= 0), currency text not null default 'XAF' check (currency in ('XAF','EUR','USD')),
  active boolean not null default true, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.quotes (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id),
  customer_id uuid references public.business_customers(id), quote_number text not null,
  status text not null default 'draft' check (status in ('draft','sent','accepted','rejected','converted','expired')),
  currency text not null default 'XAF' check (currency in ('XAF','EUR','USD')), subtotal_minor bigint not null default 0,
  tax_minor bigint not null default 0, total_minor bigint not null default 0, issued_on date not null default current_date,
  valid_until date, notes text not null default '', created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, quote_number)
);
create table public.quote_lines (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id),
  quote_id uuid not null references public.quotes(id) on delete cascade, catalog_item_id uuid references public.catalog_items(id),
  description text not null, quantity numeric(12,2) not null check (quantity > 0), unit_price_minor bigint not null check (unit_price_minor >= 0),
  tax_rate numeric(6,3) not null default 0 check (tax_rate between 0 and 100)
);
create table public.invoices (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id),
  customer_id uuid references public.business_customers(id), quote_id uuid references public.quotes(id), invoice_number text not null,
  status text not null default 'draft' check (status in ('draft','issued','partially_paid','paid','overdue','cancelled')),
  currency text not null default 'XAF' check (currency in ('XAF','EUR','USD')), subtotal_minor bigint not null default 0,
  tax_minor bigint not null default 0, total_minor bigint not null default 0, issued_on date not null default current_date,
  due_on date, notes text not null default '', created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, invoice_number)
);
create table public.invoice_lines (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id),
  invoice_id uuid not null references public.invoices(id) on delete cascade, catalog_item_id uuid references public.catalog_items(id),
  description text not null, quantity numeric(12,2) not null check (quantity > 0), unit_price_minor bigint not null check (unit_price_minor >= 0),
  tax_rate numeric(6,3) not null default 0 check (tax_rate between 0 and 100)
);
create table public.invoice_payments (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id),
  invoice_id uuid not null references public.invoices(id) on delete cascade, amount_minor bigint not null check (amount_minor > 0),
  currency text not null check (currency in ('XAF','EUR','USD')),
  method text not null check (method in ('cash','mobile_money','bank_transfer','card','other')),
  reference text, paid_at timestamptz not null default now(), recorded_by uuid references auth.users(id), created_at timestamptz not null default now()
);

-- CYFER Marketing AI
create table public.brand_profiles (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null unique references public.organizations(id),
  brand_name text not null, tone text not null default '', audience text not null default '', product_context text not null default '',
  locale text not null default 'en' check (locale in ('en','fr')), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.marketing_generations (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id),
  content_type text not null check (content_type in ('social_post','advertisement','product_description','email','campaign_idea')),
  locale text not null check (locale in ('en','fr')), prompt text not null, result text, provider text, model text,
  input_tokens integer, output_tokens integer, estimated_cost_usd numeric(12,6),
  status text not null default 'pending' check (status in ('pending','succeeded','failed')),
  created_by uuid references auth.users(id), created_at timestamptz not null default now()
);
create table public.content_calendar_items (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id),
  generation_id uuid references public.marketing_generations(id), title text not null, body text not null default '',
  channel text not null, publish_at timestamptz, status text not null default 'draft' check (status in ('draft','ready','archived')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.notification_jobs (
  id uuid primary key default gen_random_uuid(), organization_id uuid references public.organizations(id),
  job_type text not null, recipient text not null, payload jsonb not null default '{}'::jsonb,
  scheduled_at timestamptz not null default now(), status text not null default 'queued' check (status in ('queued','sending','sent','failed','cancelled')),
  attempts smallint not null default 0, last_error text, sent_at timestamptz, created_at timestamptz not null default now()
);
create index notification_jobs_queue on public.notification_jobs (scheduled_at) where status = 'queued';

-- Composite parent keys keep child references inside the same tenant, even for service-role writes.
create unique index plans_product_id_id on public.plans (product_id, id);
create unique index subscriptions_org_id_id on public.subscriptions (organization_id, id);
create unique index assistants_org_id_id on public.assistants (organization_id, id);
create unique index conversations_org_id_id on public.conversations (organization_id, id);
create unique index workflows_org_id_id on public.workflows (organization_id, id);
create unique index workflow_steps_org_id_id on public.workflow_steps (organization_id, id);
create unique index workflow_runs_org_id_id on public.workflow_runs (organization_id, id);
create unique index services_org_id_id on public.services (organization_id, id);
create unique index business_customers_org_id_id on public.business_customers (organization_id, id);
create unique index catalog_items_org_id_id on public.catalog_items (organization_id, id);
create unique index quotes_org_id_id on public.quotes (organization_id, id);
create unique index invoices_org_id_id on public.invoices (organization_id, id);
create unique index marketing_generations_org_id_id on public.marketing_generations (organization_id, id);

alter table public.subscriptions add constraint subscriptions_plan_matches_product
  foreign key (product_id, plan_id) references public.plans (product_id, id);
alter table public.payments add constraint payments_subscription_same_org
  foreign key (organization_id, subscription_id) references public.subscriptions (organization_id, id);
alter table public.assistant_documents add constraint assistant_documents_same_org
  foreign key (organization_id, assistant_id) references public.assistants (organization_id, id) on delete cascade;
alter table public.conversations add constraint conversations_assistant_same_org
  foreign key (organization_id, assistant_id) references public.assistants (organization_id, id);
alter table public.conversation_messages add constraint conversation_messages_same_org
  foreign key (organization_id, conversation_id) references public.conversations (organization_id, id) on delete cascade;
alter table public.workflow_steps add constraint workflow_steps_same_org
  foreign key (organization_id, workflow_id) references public.workflows (organization_id, id) on delete cascade;
alter table public.workflow_runs add constraint workflow_runs_same_org
  foreign key (organization_id, workflow_id) references public.workflows (organization_id, id);
alter table public.workflow_run_steps add constraint workflow_run_steps_run_same_org
  foreign key (organization_id, run_id) references public.workflow_runs (organization_id, id) on delete cascade;
alter table public.workflow_run_steps add constraint workflow_run_steps_step_same_org
  foreign key (organization_id, step_id) references public.workflow_steps (organization_id, id);
alter table public.availability_rules add constraint availability_rules_service_same_org
  foreign key (organization_id, service_id) references public.services (organization_id, id) on delete cascade;
alter table public.appointments add constraint appointments_service_same_org
  foreign key (organization_id, service_id) references public.services (organization_id, id);
alter table public.quotes add constraint quotes_customer_same_org
  foreign key (organization_id, customer_id) references public.business_customers (organization_id, id);
alter table public.quote_lines add constraint quote_lines_quote_same_org
  foreign key (organization_id, quote_id) references public.quotes (organization_id, id) on delete cascade;
alter table public.quote_lines add constraint quote_lines_item_same_org
  foreign key (organization_id, catalog_item_id) references public.catalog_items (organization_id, id);
alter table public.invoices add constraint invoices_customer_same_org
  foreign key (organization_id, customer_id) references public.business_customers (organization_id, id);
alter table public.invoices add constraint invoices_quote_same_org
  foreign key (organization_id, quote_id) references public.quotes (organization_id, id);
alter table public.invoice_lines add constraint invoice_lines_invoice_same_org
  foreign key (organization_id, invoice_id) references public.invoices (organization_id, id) on delete cascade;
alter table public.invoice_lines add constraint invoice_lines_item_same_org
  foreign key (organization_id, catalog_item_id) references public.catalog_items (organization_id, id);
alter table public.invoice_payments add constraint invoice_payments_invoice_same_org
  foreign key (organization_id, invoice_id) references public.invoices (organization_id, id) on delete cascade;
alter table public.content_calendar_items add constraint calendar_generation_same_org
  foreign key (organization_id, generation_id) references public.marketing_generations (organization_id, id);

-- Supabase Auth profile bootstrap. Never trust user metadata for an admin role.
create or replace function public.handle_new_auth_user()
returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into public.profiles (id, full_name, locale)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    case when new.raw_user_meta_data ->> 'locale' = 'fr' then 'fr' else 'en' end
  ) on conflict (id) do nothing;
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_auth_user();

do $$
declare table_name text;
begin
  foreach table_name in array array[
    'profiles','organizations','plans','subscriptions','payments','support_requests','assistants','workflows',
    'booking_profiles','services','appointments','business_customers','catalog_items','quotes','invoices',
    'brand_profiles','content_calendar_items'
  ] loop
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()',
      table_name || '_set_updated_at', table_name);
  end loop;
end;
$$;

-- RLS on every table. Server-owned billing, admin, webhook, lead and outbox writes have no client policy.
alter table public.profiles enable row level security;
alter table public.admin_users enable row level security;
alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
alter table public.products enable row level security;
alter table public.plans enable row level security;
alter table public.subscriptions enable row level security;
alter table public.payments enable row level security;
alter table public.payment_events enable row level security;
alter table public.usage_events enable row level security;
alter table public.audit_logs enable row level security;
alter table public.leads enable row level security;
alter table public.public_request_limits enable row level security;
alter table public.support_requests enable row level security;
alter table public.assistants enable row level security;
alter table public.assistant_documents enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_messages enable row level security;
alter table public.workflows enable row level security;
alter table public.workflow_steps enable row level security;
alter table public.workflow_runs enable row level security;
alter table public.workflow_run_steps enable row level security;
alter table public.booking_profiles enable row level security;
alter table public.services enable row level security;
alter table public.availability_rules enable row level security;
alter table public.appointments enable row level security;
alter table public.business_customers enable row level security;
alter table public.catalog_items enable row level security;
alter table public.quotes enable row level security;
alter table public.quote_lines enable row level security;
alter table public.invoices enable row level security;
alter table public.invoice_lines enable row level security;
alter table public.invoice_payments enable row level security;
alter table public.brand_profiles enable row level security;
alter table public.marketing_generations enable row level security;
alter table public.content_calendar_items enable row level security;
alter table public.notification_jobs enable row level security;

create policy profiles_read_self on public.profiles for select using (id = auth.uid() or public.is_cyfer_admin());
create policy profiles_update_self on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());
create policy admin_users_read_admin on public.admin_users for select using (public.is_cyfer_admin());
create policy organizations_read_member on public.organizations for select using (public.user_can_access_org(id));
create policy organizations_create_self on public.organizations for insert with check (created_by = auth.uid() and status = 'active');
create policy organization_members_read_tenant on public.organization_members for select using (public.user_can_access_org(organization_id));
create policy products_public_read on public.products for select using (enabled or public.is_cyfer_admin());
create policy plans_public_read on public.plans for select using (is_active or public.is_cyfer_admin());
create policy subscriptions_read_tenant on public.subscriptions for select using (public.user_can_access_org(organization_id));
create policy payments_read_tenant on public.payments for select using (public.user_can_access_org(organization_id));
create policy payment_events_read_admin on public.payment_events for select using (public.is_cyfer_admin());
create policy usage_events_read_tenant on public.usage_events for select using (public.user_can_access_org(organization_id));
create policy audit_logs_read_admin on public.audit_logs for select using (public.is_cyfer_admin());
create policy leads_read_admin on public.leads for select using (public.is_cyfer_admin());
create policy leads_update_admin on public.leads for update using (public.is_cyfer_admin()) with check (public.is_cyfer_admin());
create policy support_requests_read_tenant on public.support_requests for select using (public.user_can_access_org(organization_id));
create policy support_requests_create_tenant on public.support_requests for insert with check (
  public.user_can_access_org(organization_id) and created_by = auth.uid()
);

create policy assistants_tenant_all on public.assistants for all using (public.user_can_access_org(organization_id)) with check (public.user_can_access_org(organization_id));
create policy assistant_documents_tenant_all on public.assistant_documents for all using (public.user_can_access_org(organization_id)) with check (public.user_can_access_org(organization_id));
create policy conversations_tenant_all on public.conversations for all using (public.user_can_access_org(organization_id)) with check (public.user_can_access_org(organization_id));
create policy conversation_messages_tenant_all on public.conversation_messages for all using (public.user_can_access_org(organization_id)) with check (public.user_can_access_org(organization_id));
create policy workflows_tenant_all on public.workflows for all using (public.user_can_access_org(organization_id)) with check (public.user_can_access_org(organization_id));
create policy workflow_steps_tenant_all on public.workflow_steps for all using (public.user_can_access_org(organization_id)) with check (public.user_can_access_org(organization_id));
create policy workflow_runs_tenant_all on public.workflow_runs for all using (public.user_can_access_org(organization_id)) with check (public.user_can_access_org(organization_id));
create policy workflow_run_steps_tenant_all on public.workflow_run_steps for all using (public.user_can_access_org(organization_id)) with check (public.user_can_access_org(organization_id));
create policy booking_profiles_tenant_all on public.booking_profiles for all using (public.user_can_access_org(organization_id)) with check (public.user_can_access_org(organization_id));
create policy services_tenant_all on public.services for all using (public.user_can_access_org(organization_id)) with check (public.user_can_access_org(organization_id));
create policy availability_rules_tenant_all on public.availability_rules for all using (public.user_can_access_org(organization_id)) with check (public.user_can_access_org(organization_id));
create policy appointments_tenant_all on public.appointments for all using (public.user_can_access_org(organization_id)) with check (public.user_can_access_org(organization_id));
create policy business_customers_tenant_all on public.business_customers for all using (public.user_can_access_org(organization_id)) with check (public.user_can_access_org(organization_id));
create policy catalog_items_tenant_all on public.catalog_items for all using (public.user_can_access_org(organization_id)) with check (public.user_can_access_org(organization_id));
create policy quotes_tenant_all on public.quotes for all using (public.user_can_access_org(organization_id)) with check (public.user_can_access_org(organization_id));
create policy quote_lines_tenant_all on public.quote_lines for all using (public.user_can_access_org(organization_id)) with check (public.user_can_access_org(organization_id));
create policy invoices_tenant_all on public.invoices for all using (public.user_can_access_org(organization_id)) with check (public.user_can_access_org(organization_id));
create policy invoice_lines_tenant_all on public.invoice_lines for all using (public.user_can_access_org(organization_id)) with check (public.user_can_access_org(organization_id));
create policy invoice_payments_tenant_all on public.invoice_payments for all using (public.user_can_access_org(organization_id)) with check (public.user_can_access_org(organization_id));
create policy brand_profiles_tenant_all on public.brand_profiles for all using (public.user_can_access_org(organization_id)) with check (public.user_can_access_org(organization_id));
create policy marketing_generations_tenant_all on public.marketing_generations for all using (public.user_can_access_org(organization_id)) with check (public.user_can_access_org(organization_id));
create policy content_calendar_tenant_all on public.content_calendar_items for all using (public.user_can_access_org(organization_id)) with check (public.user_can_access_org(organization_id));

insert into public.products (id, name, route, description) values
  ('assistant', 'CYFER AI Assistant', '/assistant', 'Knowledge-backed customer support and lead capture.'),
  ('flow', 'CYFER Flow', '/flow', 'Business workflows that connect forms, schedules, and actions.'),
  ('booking', 'CYFER Booking AI', '/booking', 'Online service availability, appointments, and reminders.'),
  ('business-desk', 'CYFER Business Desk', '/business-desk', 'Customer, quotation, invoice, and revenue management.'),
  ('marketing-ai', 'CYFER Marketing AI', '/marketing-ai', 'Bilingual marketing copy and campaign planning.')
on conflict (id) do nothing;

with tier_prices(tier, currency, monthly_minor, limits) as (
  values
    ('starter', 'XAF', 5000::bigint, '{"seats":1,"projects":1,"monthly_ai_tokens":20000,"monthly_workflow_runs":100}'::jsonb),
    ('starter', 'EUR', 900::bigint, '{"seats":1,"projects":1,"monthly_ai_tokens":20000,"monthly_workflow_runs":100}'::jsonb),
    ('starter', 'USD', 1000::bigint, '{"seats":1,"projects":1,"monthly_ai_tokens":20000,"monthly_workflow_runs":100}'::jsonb),
    ('professional', 'XAF', 15000::bigint, '{"seats":3,"projects":5,"monthly_ai_tokens":250000,"monthly_workflow_runs":2000}'::jsonb),
    ('professional', 'EUR', 2500::bigint, '{"seats":3,"projects":5,"monthly_ai_tokens":250000,"monthly_workflow_runs":2000}'::jsonb),
    ('professional', 'USD', 2900::bigint, '{"seats":3,"projects":5,"monthly_ai_tokens":250000,"monthly_workflow_runs":2000}'::jsonb),
    ('business', 'XAF', 45000::bigint, '{"seats":10,"projects":20,"monthly_ai_tokens":1000000,"monthly_workflow_runs":10000}'::jsonb),
    ('business', 'EUR', 7500::bigint, '{"seats":10,"projects":20,"monthly_ai_tokens":1000000,"monthly_workflow_runs":10000}'::jsonb),
    ('business', 'USD', 8500::bigint, '{"seats":10,"projects":20,"monthly_ai_tokens":1000000,"monthly_workflow_runs":10000}'::jsonb)
), cadence_prices as (
  select tier, currency, 'monthly'::text cadence, monthly_minor amount_minor, limits from tier_prices
  union all select tier, currency, 'quarterly', round(monthly_minor * 3 * 0.95)::bigint, limits from tier_prices
  union all select tier, currency, 'annual', monthly_minor * 10, limits from tier_prices
)
insert into public.plans (product_id, tier, cadence, currency, amount_minor, limits)
select p.id, cp.tier, cp.cadence, cp.currency, cp.amount_minor, cp.limits
from public.products p cross join cadence_prices cp
on conflict (product_id, tier, cadence, currency) do nothing;
