-- Product entitlements plus atomic Business Desk invoice/payment writes.

create or replace function public.has_product_access(p_organization_id uuid, p_product_id text)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, pg_temp
as $$
  select public.user_can_access_org(p_organization_id)
    and exists (
      select 1
      from public.organizations o
      join public.products p on p.id = p_product_id and p.enabled
      join public.subscriptions s on s.organization_id = o.id and s.product_id = p.id
      where o.id = p_organization_id and o.status = 'active'
        and s.status in ('trialing','active')
        and (s.period_ends_at is null or s.period_ends_at > now())
    );
$$;

create or replace function public.create_business_invoice(
  p_organization_id uuid,
  p_customer_id uuid,
  p_currency text,
  p_lines jsonb,
  p_due_on date,
  p_notes text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  line_data record;
  item_row public.catalog_items%rowtype;
  invoice_id uuid;
  invoice_number text;
  catalog_item_id uuid;
  quantity_value numeric(12,2);
  tax_rate_value numeric(6,3);
  line_subtotal bigint;
  line_tax bigint;
  subtotal_total numeric := 0;
  tax_total numeric := 0;
  prepared_lines jsonb := '[]'::jsonb;
  new_status text;
begin
  if auth.uid() is null or not public.user_can_manage_org(p_organization_id)
    or not public.has_product_access(p_organization_id, 'business-desk') then
    raise exception using errcode = '42501', message = 'Business Desk access is required';
  end if;
  if p_customer_id is null or p_currency not in ('XAF','EUR','USD') or p_currency is null then
    raise exception using errcode = '22023', message = 'Invalid invoice details';
  end if;
  if jsonb_typeof(p_lines) is distinct from 'array' then
    raise exception using errcode = '22023', message = 'Invoice lines must be a list';
  end if;
  if jsonb_array_length(p_lines) < 1 or jsonb_array_length(p_lines) > 50 then
    raise exception using errcode = '22023', message = 'Invoice requires between 1 and 50 lines';
  end if;
  if length(coalesce(p_notes,'')) > 2000 then
    raise exception using errcode = '22023', message = 'Invoice notes are too long';
  end if;
  if not exists (select 1 from public.business_customers c where c.id = p_customer_id and c.organization_id = p_organization_id) then
    raise exception using errcode = '22023', message = 'Customer does not belong to this workspace';
  end if;

  for line_data in select value from jsonb_array_elements(p_lines) as entry(value) loop
    if jsonb_typeof(line_data.value) is distinct from 'object' then
      raise exception using errcode = '22023', message = 'Invalid invoice line';
    end if;
    catalog_item_id := (line_data.value->>'catalog_item_id')::uuid;
    quantity_value := (line_data.value->>'quantity')::numeric;
    tax_rate_value := coalesce((line_data.value->>'tax_rate')::numeric, 0);
    if quantity_value is null or quantity_value <= 0 or quantity_value > 10000 or quantity_value <> round(quantity_value, 2)
      or tax_rate_value < 0 or tax_rate_value > 100 or tax_rate_value <> round(tax_rate_value, 3) then
      raise exception using errcode = '22023', message = 'Invalid quantity or tax rate';
    end if;
    select * into item_row from public.catalog_items
      where id = catalog_item_id and organization_id = p_organization_id and currency = p_currency and active;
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
    raise exception using errcode = '22023', message = 'Invoice total is outside allowed range';
  end if;

  invoice_number := 'CYF-' || to_char(current_date, 'YYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  new_status := case when p_due_on is not null and p_due_on < current_date then 'overdue' else 'issued' end;
  insert into public.invoices (
    organization_id, customer_id, invoice_number, status, currency, subtotal_minor, tax_minor, total_minor, due_on, notes
  ) values (
    p_organization_id, p_customer_id, invoice_number, new_status, p_currency,
    subtotal_total::bigint, tax_total::bigint, (subtotal_total + tax_total)::bigint, p_due_on, coalesce(p_notes,'')
  ) returning id into invoice_id;

  insert into public.invoice_lines (organization_id, invoice_id, catalog_item_id, description, quantity, unit_price_minor, tax_rate)
    select p_organization_id, invoice_id, (line->>'catalog_item_id')::uuid, line->>'description',
      (line->>'quantity')::numeric, (line->>'unit_price_minor')::bigint, (line->>'tax_rate')::numeric
    from jsonb_array_elements(prepared_lines) as prepared(line);
  insert into public.audit_logs (organization_id, actor_id, action, target_type, target_id, metadata)
    values (p_organization_id, auth.uid(), 'business_desk.invoice_created', 'invoice', invoice_id::text,
      jsonb_build_object('invoice_number', invoice_number, 'currency', p_currency, 'total_minor', (subtotal_total + tax_total)::bigint));

  return jsonb_build_object('invoice_id', invoice_id, 'invoice_number', invoice_number, 'total_minor', (subtotal_total + tax_total)::bigint);
end;
$$;

create or replace function public.record_invoice_payment(
  p_organization_id uuid,
  p_invoice_id uuid,
  p_amount_minor bigint,
  p_method text,
  p_reference text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  invoice_row public.invoices%rowtype;
  already_paid bigint;
  new_paid bigint;
  new_status text;
begin
  if auth.uid() is null or not public.user_can_manage_org(p_organization_id)
    or not public.has_product_access(p_organization_id, 'business-desk') then
    raise exception using errcode = '42501', message = 'Business Desk access is required';
  end if;
  if p_amount_minor is null or p_amount_minor < 1 or p_amount_minor > 9000000000000000
    or p_method is null or p_method not in ('cash','mobile_money','bank_transfer','card','other')
    or length(coalesce(p_reference,'')) > 120 then
    raise exception using errcode = '22023', message = 'Invalid invoice payment';
  end if;
  select * into invoice_row from public.invoices
    where id = p_invoice_id and organization_id = p_organization_id for update;
  if not found then raise exception using errcode = 'P0002', message = 'Invoice not found'; end if;
  if invoice_row.status not in ('issued','partially_paid','overdue') then
    raise exception using errcode = '22023', message = 'Invoice cannot accept a payment';
  end if;
  select coalesce(sum(amount_minor), 0)::bigint into already_paid from public.invoice_payments
    where invoice_id = p_invoice_id and organization_id = p_organization_id;
  if already_paid + p_amount_minor > invoice_row.total_minor then
    raise exception using errcode = '22023', message = 'Payment exceeds the outstanding invoice amount';
  end if;
  insert into public.invoice_payments (organization_id, invoice_id, amount_minor, currency, method, reference, recorded_by)
    values (p_organization_id, p_invoice_id, p_amount_minor, invoice_row.currency, p_method, nullif(p_reference,''), auth.uid());
  new_paid := already_paid + p_amount_minor;
  new_status := case when new_paid = invoice_row.total_minor then 'paid' else 'partially_paid' end;
  update public.invoices set status = new_status, updated_at = now() where id = p_invoice_id;
  insert into public.audit_logs (organization_id, actor_id, action, target_type, target_id, metadata)
    values (p_organization_id, auth.uid(), 'business_desk.invoice_payment_recorded', 'invoice', p_invoice_id::text,
      jsonb_build_object('amount_minor', p_amount_minor, 'currency', invoice_row.currency, 'method', p_method));
  return jsonb_build_object('paid_minor', new_paid, 'outstanding_minor', invoice_row.total_minor - new_paid, 'status', new_status);
end;
$$;

create or replace function public.business_desk_summary(p_organization_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  if not public.has_product_access(p_organization_id, 'business-desk') then
    raise exception using errcode = '42501', message = 'Business Desk access is required';
  end if;
  return jsonb_build_object(
    'customer_count', (select count(*) from public.business_customers where organization_id = p_organization_id),
    'invoice_count', (select count(*) from public.invoices where organization_id = p_organization_id),
    'revenue_minor', (select coalesce(sum(amount_minor), 0) from public.invoice_payments where organization_id = p_organization_id),
    'outstanding_minor', (select coalesce(sum(greatest(i.total_minor - coalesce((
      select sum(ip.amount_minor) from public.invoice_payments ip where ip.invoice_id = i.id and ip.organization_id = i.organization_id
    ), 0), 0)), 0) from public.invoices i where i.organization_id = p_organization_id and i.status not in ('paid','cancelled'))
  );
end;
$$;

drop policy business_customers_tenant_all on public.business_customers;
create policy business_customers_product_all on public.business_customers for all
  using (public.user_can_access_org(organization_id) and public.has_product_access(organization_id, 'business-desk'))
  with check (public.user_can_access_org(organization_id) and public.has_product_access(organization_id, 'business-desk'));
drop policy catalog_items_tenant_all on public.catalog_items;
create policy catalog_items_product_all on public.catalog_items for all
  using (public.user_can_access_org(organization_id) and public.has_product_access(organization_id, 'business-desk'))
  with check (public.user_can_access_org(organization_id) and public.has_product_access(organization_id, 'business-desk'));
drop policy quotes_tenant_all on public.quotes;
create policy quotes_product_read on public.quotes for select
  using (public.user_can_access_org(organization_id) and public.has_product_access(organization_id, 'business-desk'));
drop policy quote_lines_tenant_all on public.quote_lines;
create policy quote_lines_product_read on public.quote_lines for select
  using (public.user_can_access_org(organization_id) and public.has_product_access(organization_id, 'business-desk'));
drop policy invoices_tenant_all on public.invoices;
create policy invoices_product_read on public.invoices for select
  using (public.user_can_access_org(organization_id) and public.has_product_access(organization_id, 'business-desk'));
drop policy invoice_lines_tenant_all on public.invoice_lines;
create policy invoice_lines_product_read on public.invoice_lines for select
  using (public.user_can_access_org(organization_id) and public.has_product_access(organization_id, 'business-desk'));
drop policy invoice_payments_tenant_all on public.invoice_payments;
create policy invoice_payments_product_read on public.invoice_payments for select
  using (public.user_can_access_org(organization_id) and public.has_product_access(organization_id, 'business-desk'));

revoke all on function public.has_product_access(uuid, text) from public, anon;
revoke all on function public.create_business_invoice(uuid, uuid, text, jsonb, date, text) from public, anon;
revoke all on function public.record_invoice_payment(uuid, uuid, bigint, text, text) from public, anon;
revoke all on function public.business_desk_summary(uuid) from public, anon;
grant execute on function public.has_product_access(uuid, text) to authenticated, service_role;
grant execute on function public.create_business_invoice(uuid, uuid, text, jsonb, date, text) to authenticated;
grant execute on function public.record_invoice_payment(uuid, uuid, bigint, text, text) to authenticated;
grant execute on function public.business_desk_summary(uuid) to authenticated;
