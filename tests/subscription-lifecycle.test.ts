import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const root = process.cwd();
const migration = readFileSync(join(root, "supabase", "migrations", "0011_subscription_self_service.sql"), "utf8");
const expiryRoute = readFileSync(join(root, "src", "app", "api", "cron", "subscriptions", "route.ts"), "utf8");

test("customers can request end-of-period cancellation only for manageable, renewable subscriptions", () => {
  assert.match(migration, /public\.user_can_manage_org\(subscription_row\.organization_id\)/);
  assert.match(migration, /period_ends_at <= now\(\)/);
  assert.match(migration, /p\.status = 'pending'/);
  assert.match(migration, /cancel_at_period_end = p_cancel/);
  assert.match(migration, /status = 'expired'/);
  assert.match(migration, /grant execute on function public\.expire_due_subscriptions\(integer\) to service_role/i);
  assert.match(expiryRoute, /timingSafeEqual/);
  assert.match(expiryRoute, /expire_due_subscriptions/);
});
