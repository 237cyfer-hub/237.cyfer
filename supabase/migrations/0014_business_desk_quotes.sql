-- Business Desk quotations: atomic creation, controlled status changes and conversion.

alter table public.quotes add column if not exists accepted_at timestamptz;

create or replace function public.create_business_quote(
  p_organization_id uuid,
  p_customer_id uuid,
  p_currency text,
  p_lines jsonb,
  p_valid_until date,
  p_notes text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  line_data jsonb;
  item_row public.catalog_items%rowtype;
  quote_id uuid;
  quote_number text;
  catalog_item_id uuid;
  quantity_value numeric(12,2);
  tax_rate_value numeric(6,3);
  line_subtotal bigint;
  line_tax bigint;
  subtotal_total numeric := 0;
  tax_total numeric := 0;
  prepared_lines jsonb := '[]'::jsonb;
begin
  if auth.uid() is null or not public.user_can_manage_org(p_organization_id)
    or not public.has_product_access(p_organization_id, 'business-desk') then
    raise exception using errcode = '42501', message = 'Business Desk administrator access is required';
  end if;
  if p_customer_id is null or p_currency not in ('XAF','EUR','USD') or p_currency is null
    or (p_valid_until is not null and p_valid_until < current_date)
    or length(coalesce(p_notes,'')) > 2000 then
    raise exception using errcode = '22023', message = 'Invalid quotation details';
  end if;
  if jsonb_typeof(p_lines) is distinct from 'array'
    or jsonb_array_length(p_lines) < 1 or jsonb_array_length(p_lines) > 50 then
    raise exception using errcode = '22023', message = 'Quotation requires between 1 and 50 lines';
  end if;
  if not exists (
    select 1 from public.business_customers c
    where c.id = p_customer_id and c.organization_id = p_organization_id
  ) then
    raise exception using errcode = '22023', message = 'Customer does not belong to this workspace';
  end if;

  for line_data in select value from jsonb_array_elements(p_lines) as entry(value) loop
    if jsonb_typeof(line_data) is distinct from 'object' then
      raise exception using errcode = '22023', message = 'Invalid quotation line';
    end if;
    catalog_item_id := (line_data->>'catalog_item_id')::uuid;
    quantity_value := (line_data->>'quantity')::numeric;
    tax_rate_value := coalesce((line_data->>'tax_rate')::numeric, 0);
    if quantity_value is null or quantity_value <= 0 or quantity_value > 10000
      or quantity_value <> round(quantity_value, 2)
      or tax_rate_value < 0 or tax_rate_value > 100
      or tax_rate_value <> round(tax_rate_value, 3) then
      raise exception using errcode = '22023', message = 'Invalid quantity or tax rate';
    end if;
    select * into item_row from public.catalog_items
      where id = catalog_item_id and organization_id = p_organization_id
        and currency = p_currency and active;
    if not found then raise exception using errcode = '22023', message = 'Catalog item is unavailable'; end if;
    if item_row.unit_price_minor > 1000000000000 then
      raise exception using errcode = '22023', message = 'Catalog price is outside allowed range';
    end if;
    line_subtotal := round(item_row.unit_price_minor::numeric * quantity_value)::bigint;
    line_tax := round(line_subtotal::numeric * tax_rate_value / 100)::bigint;
    subtotal_total := subtotal_total + line_subtotal;
    tax_total := tax_total + line_tax;
    prepared_lines := prepared_lines || jsonb_build_array(jsonb_build_object(
      'catalog_item_id', item_row.id,
      'description', item_row.name,
      'quantity', quantity_value,
      'unit_price_minor', item_row.unit_price_minor,
      'tax_rate', tax_rate_value
    ));
  end loop;
  if subtotal_total + tax_total > 9000000000000000 then
    raise exception using errcode = '22023', message = 'Quotation total is outside allowed range';
  end if;

  quote_number := 'CYQ-' || to_char(current_date, 'YYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  insert into public.quotes (
    organization_id, customer_id, quote_number, status, currency, subtotal_minor, tax_minor,
    total_minor, valid_until, notes
  ) values (
    p_organization_id, p_customer_id, quote_number, 'draft', p_currency,
    subtotal_total::bigint, tax_total::bigint, (subtotal_total + tax_total)::bigint,
    p_valid_until, coalesce(p_notes,'')
  ) returning id into quote_id;
  insert into public.quote_lines (organization_id, quote_id, catalog_item_id, description, quantity, unit_price_minor, tax_rate)
    select p_organization_id, quote_id, (line->>'catalog_item_id')::uuid, line->>'description',
      (line->>'quantity')::numeric, (line->>'unit_price_minor')::bigint, (line->>'tax_rate')::numeric
    from jsonb_array_elements(prepared_lines) as prepared(line);
  insert into public.audit_logs (organization_id, actor_id, action, target_type, target_id, metadata)
    values (p_organization_id, auth.uid(), 'business_desk.quote_created', 'quote', quote_id::text,
      jsonb_build_object('quote_number', quote_number, 'currency', p_currency, 'total_minor', (subtotal_total + tax_total)::bigint));
  return jsonb_build_object('quote_id', quote_id, 'quote_number', quote_number, 'total_minor', (subtotal_total + tax_total)::bigint);
end;
$$;

create or replace function public.update_business_quote_status(
  p_organization_id uuid,
  p_quote_id uuid,
  p_status text
)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  quote_row public.quotes%rowtype;
begin
  if auth.uid() is null or not public.user_can_manage_org(p_organization_id)
    or not public.has_product_access(p_organization_id, 'business-desk') then
    raise exception using errcode = '42501', message = 'Business Desk administrator access is required';
  end if;
  if p_status not in ('sent','accepted','rejected','expired') then
    raise exception using errcode = '22023', message = 'Invalid quotation status';
  end if;
  select * into quote_row from public.quotes
    where id = p_quote_id and organization_id = p_organization_id for update;
  if not found then raise exception using errcode = 'P0002', message = 'Quotation not found'; end if;
  if quote_row.status = 'draft' and p_status = 'sent' then
    null;
  elsif quote_row.status = 'sent' and p_status in ('accepted','rejected') then
    if p_status = 'accepted' and quote_row.valid_until is not null and quote_row.valid_until < current_date then
      raise exception using errcode = '22023', message = 'Expired quotation cannot be accepted';
    end if;
  elsif quote_row.status = 'sent' and p_status = 'expired'
    and quote_row.valid_until is not null and quote_row.valid_until < current_date then
    null;
  elsif quote_row.status = p_status then
    return quote_row.status;
  else
    raise exception using errcode = '22023', message = 'Quotation status transition is not allowed';
  end if;
  update public.quotes set status = p_status,
    accepted_at = case when p_status = 'accepted' then now() else accepted_at end,
    updated_at = now()
    where id = p_quote_id and organization_id = p_organization_id;
  insert into public.audit_logs (organization_id, actor_id, action, target_type, target_id, metadata)
    values (p_organization_id, auth.uid(), 'business_desk.quote_status_changed', 'quote', p_quote_id::text,
      jsonb_build_object('from', quote_row.status, 'to', p_status));
  return p_status;
end;
$$;

create unique index invoices_one_per_quote on public.invoices (organization_id, quote_id)
  where quote_id is not null;

create or replace function public.convert_accepted_business_quote(
  p_organization_id uuid,
  p_quote_id uuid,
  p_due_on date
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  quote_row public.quotes%rowtype;
  invoice_id uuid;
  invoice_number text;
  invoice_status text;
begin
  if auth.uid() is null or not public.user_can_manage_org(p_organization_id)
    or not public.has_product_access(p_organization_id, 'business-desk') then
    raise exception using errcode = '42501', message = 'Business Desk administrator access is required';
  end if;
  select * into quote_row from public.quotes
    where id = p_quote_id and organization_id = p_organization_id for update;
  if not found then raise exception using errcode = 'P0002', message = 'Quotation not found'; end if;
  select i.id into invoice_id from public.invoices i
    where i.organization_id = p_organization_id and i.quote_id = p_quote_id;
  if found then
    if quote_row.status <> 'converted' then
      update public.quotes set status = 'converted', updated_at = now()
        where id = p_quote_id and organization_id = p_organization_id;
    end if;
    return jsonb_build_object('invoice_id', invoice_id, 'already_converted', true);
  end if;
  if quote_row.status <> 'accepted' then
    raise exception using errcode = '22023', message = 'Only an accepted quotation can become an invoice';
  end if;
  if quote_row.valid_until is not null and quote_row.valid_until < current_date
    and (quote_row.accepted_at is null or quote_row.accepted_at::date > quote_row.valid_until) then
    raise exception using errcode = '22023', message = 'Expired quotation cannot become an invoice';
  end if;
  invoice_number := 'CYF-' || to_char(current_date, 'YYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  invoice_status := case when p_due_on is not null and p_due_on < current_date then 'overdue' else 'issued' end;
  insert into public.invoices (
    organization_id, customer_id, quote_id, invoice_number, status, currency,
    subtotal_minor, tax_minor, total_minor, due_on, notes
  ) values (
    p_organization_id, quote_row.customer_id, p_quote_id, invoice_number, invoice_status,
    quote_row.currency, quote_row.subtotal_minor, quote_row.tax_minor, quote_row.total_minor,
    p_due_on, quote_row.notes
  ) returning id into invoice_id;
  insert into public.invoice_lines (organization_id, invoice_id, catalog_item_id, description, quantity, unit_price_minor, tax_rate)
    select ql.organization_id, invoice_id, ql.catalog_item_id, ql.description, ql.quantity, ql.unit_price_minor, ql.tax_rate
    from public.quote_lines ql
    where ql.organization_id = p_organization_id and ql.quote_id = p_quote_id;
  update public.quotes set status = 'converted', updated_at = now()
    where id = p_quote_id and organization_id = p_organization_id;
  insert into public.audit_logs (organization_id, actor_id, action, target_type, target_id, metadata)
    values (p_organization_id, auth.uid(), 'business_desk.quote_converted', 'quote', p_quote_id::text,
      jsonb_build_object('invoice_id', invoice_id, 'invoice_number', invoice_number, 'total_minor', quote_row.total_minor));
  return jsonb_build_object('invoice_id', invoice_id, 'invoice_number', invoice_number, 'already_converted', false);
end;
$$;

revoke all on function public.create_business_quote(uuid, uuid, text, jsonb, date, text) from public, anon;
revoke all on function public.update_business_quote_status(uuid, uuid, text) from public, anon;
revoke all on function public.convert_accepted_business_quote(uuid, uuid, date) from public, anon;
grant execute on function public.create_business_quote(uuid, uuid, text, jsonb, date, text) to authenticated;
grant execute on function public.update_business_quote_status(uuid, uuid, text) to authenticated;
grant execute on function public.convert_accepted_business_quote(uuid, uuid, date) to authenticated;
