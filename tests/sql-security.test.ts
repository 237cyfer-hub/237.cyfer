import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const migrationDirectory = join(process.cwd(), "supabase", "migrations");

test("migration files are contiguous and the database guide documents the current chain", () => {
  const migrations = readdirSync(migrationDirectory)
    .filter(name => /^\d{4}_.+\.sql$/.test(name))
    .sort();
  const numbers = migrations.map(name => Number(name.slice(0, 4)));
  assert.ok(migrations.length > 0, "at least one numbered migration is required");
  assert.deepEqual(numbers, Array.from({ length: migrations.length }, (_, index) => index + 1));

  const databaseGuide = readFileSync(join(process.cwd(), "docs", "database.md"), "utf8");
  const firstMigration = migrations[0];
  const latestMigration = migrations.at(-1)!;
  assert.ok(databaseGuide.includes(`Apply migrations ${firstMigration}`), "the guide must identify the first migration filename");
  assert.ok(databaseGuide.includes(`through ${latestMigration}`), "the guide must identify the last migration filename");
  assert.ok(databaseGuide.includes(`All ${migrations.length} migrations`), "the guide's migration count must match the directory");
});

test("Data API table grants are explicit, RLS-backed, and scoped by role", () => {
  const grants = readFileSync(join(migrationDirectory, "0019_explicit_api_grants.sql"), "utf8");
  assert.match(grants, /alter default privileges for role postgres in schema public[\s\S]*?revoke all privileges on tables/i);
  assert.match(grants, /alter default privileges for role postgres in schema public[\s\S]*?revoke all privileges on sequences/i);
  assert.match(grants, /alter default privileges for role postgres in schema public[\s\S]*?revoke execute on functions/i);
  assert.match(grants, /revoke all privileges on all tables in schema public from public, anon, authenticated, service_role/i);
  assert.match(grants, /grant all privileges on all tables in schema public to service_role/i);
  assert.match(grants, /c\.relrowsecurity/i);
  assert.match(grants, /grant select on table public\.%I to authenticated/i);
  assert.match(grants, /grant select on table public\.products, public\.plans to anon/i);
  assert.match(grants, /grant insert on table public\.organizations to authenticated/i);
  assert.match(grants, /grant update on table public\.profiles to authenticated/i);
  assert.doesNotMatch(grants, /grant all privileges on all tables in schema public to authenticated/i);
});

test("public function execution defaults are revoked globally for the migration owner", () => {
  const privileges = readFileSync(join(migrationDirectory, "0020_function_default_privileges.sql"), "utf8");
  assert.match(privileges, /revoke execute on all functions in schema public from public/i);
  assert.match(privileges, /alter default privileges for role postgres\s+revoke execute on functions from public/i);
  assert.doesNotMatch(privileges, /alter default privileges for role postgres in schema public\s+revoke execute on functions from public/i);
});

test("every SECURITY DEFINER migration function fixes a trusted search_path", () => {
  const migrations = readdirSync(migrationDirectory).filter(name => name.endsWith(".sql"));
  const unsafe: string[] = [];
  for (const filename of migrations) {
    const lines = readFileSync(join(migrationDirectory, filename), "utf8").split(/\r?\n/);
    lines.forEach((line, index) => {
      if (!/security\s+definer/i.test(line)) return;
      const definition = lines.slice(index, index + 4).join(" ");
      if (!/set\s+search_path\s*=\s*pg_catalog\s*,\s*public\s*,\s*pg_temp/i.test(definition)) unsafe.push(`${filename}:${index + 1}`);
    });
  }
  assert.deepEqual(unsafe, []);
});

test("the migration chain revokes client CREATE on public schema and limits request counters to service_role", () => {
  const hardening = readFileSync(join(migrationDirectory, "0009_security_hardening.sql"), "utf8");
  const initial = readFileSync(join(migrationDirectory, "0001_initial_schema.sql"), "utf8");
  assert.match(hardening, /revoke create on schema public from public, anon, authenticated/i);
  assert.ok(initial.toLowerCase().indexOf("revoke create on schema public") < initial.toLowerCase().indexOf("security definer"), "fresh installs must revoke schema creation before defining elevated functions");
  assert.match(hardening, /revoke all on function public\.consume_public_request_limit\(text, integer, integer\) from public, anon, authenticated/i);
  assert.match(hardening, /grant execute on function public\.consume_public_request_limit\(text, integer, integer\) to service_role/i);
});

test("Business Desk quote migration scopes writes, validates decisions, and converts accepted quotes once", () => {
  const quotes = readFileSync(join(migrationDirectory, "0014_business_desk_quotes.sql"), "utf8");
  assert.match(quotes, /public\.user_can_manage_org\(p_organization_id\)/i);
  assert.match(quotes, /public\.has_product_access\(p_organization_id, 'business-desk'\)/i);
  assert.match(quotes, /create unique index invoices_one_per_quote/i);
  assert.match(quotes, /where i\.organization_id = p_organization_id and i\.quote_id = p_quote_id/i);
  assert.match(quotes, /quote_row\.status <> 'accepted'/i);
  assert.match(quotes, /insert into public\.invoice_lines[\s\S]+from public\.quote_lines/i);
  assert.match(quotes, /business_desk\.quote_converted/i);
  assert.match(quotes, /revoke all on function public\.convert_accepted_business_quote\(uuid, uuid, date\) from public, anon/i);
});

test("Notch Pay refund migration keeps financial mutations server-only and auditable", () => {
  const refunds = readFileSync(join(migrationDirectory, "0015_notchpay_refunds.sql"), "utf8");
  assert.match(refunds, /create table public\.payment_refunds/i);
  assert.match(refunds, /alter table public\.payment_refunds enable row level security/i);
  assert.match(refunds, /grant select on public\.payment_refunds to authenticated/i);
  assert.match(refunds, /revoke all on public\.payment_refunds from public, anon, authenticated/i);
  assert.match(refunds, /exists \(select 1 from public\.admin_users where user_id = p_admin_id\)/i);
  assert.match(refunds, /request_started_at is null/i);
  assert.match(refunds, /provider_refund_id is null or provider_refund_id = p_provider_refund_id/i);
  assert.match(refunds, /apply_notchpay_verified_refund[\s\S]+payment_row\.provider_transaction_id <> p_provider_payment_id/i);
  assert.match(refunds, /status = case when next_refunded = amount_minor then 'refunded' else 'partially_refunded' end/i);
  assert.match(refunds, /payment\.refund_requested/i);
  assert.match(refunds, /revoke all on function public\.apply_notchpay_verified_refund\(text, text, bigint, text, text\) from public, anon, authenticated/i);
});

test("support center limits client access and keeps replies inside an audited admin RPC", () => {
  const support = readFileSync(join(migrationDirectory, "0016_support_center.sql"), "utf8");
  assert.match(support, /revoke all on public\.support_requests from anon, authenticated/i);
  assert.match(support, /grant select on public\.support_requests to authenticated/i);
  assert.match(support, /create or replace function public\.submit_support_request[\s\S]+pg_advisory_xact_lock/i);
  assert.match(support, /created_at > now\(\) - interval '24 hours'\) >= 5/i);
  assert.match(support, /revoke all on function public\.submit_support_request\(uuid, text, text\) from public, anon/i);
  assert.match(support, /create policy support_requests_read_admin[\s\S]+public\.is_cyfer_admin\(\)/i);
  assert.match(support, /actor is null or not public\.is_cyfer_admin\(\)/i);
  assert.match(support, /for update/i);
  assert.match(support, /support_request\.updated/i);
  assert.match(support, /revoke all on function public\.admin_respond_to_support_request\(uuid, text, text\) from public, anon/i);
});

test("profile edits are row-scoped to the authenticated account", () => {
  const initial = readFileSync(join(migrationDirectory, "0001_initial_schema.sql"), "utf8");
  const action = readFileSync(join(process.cwd(), "src", "app", "actions", "profile.ts"), "utf8");
  assert.match(initial, /create policy profiles_update_self on public\.profiles for update using \(id = auth\.uid\(\)\) with check \(id = auth\.uid\(\)\)/i);
  assert.match(initial, /create policy profiles_read_self on public\.profiles for select using \(id = auth\.uid\(\) or public\.is_cyfer_admin\(\)\)/i);
  assert.match(action, /auth\.getClaims\(\)/);
  assert.match(action, /\.eq\("id", userId\)/);
});

test("public request-limit cleanup is bounded and service-role only", () => {
  const cleanup = readFileSync(join(migrationDirectory, "0017_public_rate_limit_cleanup.sql"), "utf8");
  assert.match(cleanup, /bucket_started_at < clock_timestamp\(\) - interval '48 hours'/i);
  assert.match(cleanup, /limit p_limit\s+for update\s+skip locked/i);
  assert.match(cleanup, /p_limit < 1 or p_limit > 50000/i);
  assert.match(cleanup, /revoke all on function public\.purge_expired_public_request_limits\(integer\) from public, anon, authenticated/i);
  assert.match(cleanup, /grant execute on function public\.purge_expired_public_request_limits\(integer\) to service_role/i);
});

test("admin retention uses verified paid cohorts and currently entitled customers", () => {
  const migration = readFileSync(join(migrationDirectory, "0018_paid_customer_retention_metric.sql"), "utf8");
  const adminUi = readFileSync(join(process.cwd(), "src", "components", "admin-console.tsx"), "utf8");
  assert.match(migration, /verified_at <= now\(\) - interval '90 days'/i);
  assert.match(migration, /status in \('succeeded', 'partially_refunded'\)[\s\S]+amount_minor > refund_amount_minor/i);
  assert.match(migration, /o\.status = 'active'/i);
  assert.match(migration, /s\.status in \('active', 'trialing'\)[\s\S]+period_ends_at is null or s\.period_ends_at > now\(\)/i);
  assert.match(migration, /paid_customer_retention_90d_pct', public\.admin_paid_customer_retention_90d\(\)/i);
  assert.match(migration, /revoke all on function public\.admin_paid_customer_retention_90d\(\) from public, anon/i);
  assert.match(migration, /if public\.is_cyfer_admin\(\) is not true/i);
  assert.match(adminUi, /paid_customer_retention_90d_pct/);
  assert.match(adminUi, /90-day paid-customer retention/);
  assert.doesNotMatch(adminUi, /workspace_retention_90d_pct/);
});
