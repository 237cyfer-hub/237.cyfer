import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const root = process.cwd();
const migration = readFileSync(join(root, "supabase", "migrations", "0010_checkout_intent_idempotency.sql"), "utf8");
const checkoutRoute = readFileSync(join(root, "src", "app", "api", "billing", "checkout", "route.ts"), "utf8");

test("Notch Pay checkout reuses the existing link or blocks another pending charge", () => {
  assert.match(migration, /where id = p_organization_id and status = 'active' for update/i);
  assert.match(migration, /payments.status = 'pending'/i);
  assert.match(migration, /subscriptions.status = 'pending'/i);
  assert.match(migration, /'checkout_url', existing_payment.checkout_url/i);
  assert.match(migration, /'checkout_pending', true/i);
  assert.match(migration, /'plan_change_blocked', true/);
  assert.match(checkoutRoute, /intentData.checkout_pending === true/);
  assert.match(checkoutRoute, /intentData.plan_change_blocked === true/);
  assert.match(checkoutRoute, /isSafeNotchPayCheckoutUrl\(intentData\.checkout_url\)/);
});
