import assert from "node:assert/strict";
import test from "node:test";
import { buildRenewalReminderEmail } from "../src/lib/billing/renewal-email.ts";

const reminder = {
  organization_name: "Atelier Lumière",
  product_name: "CYFER Flow",
  plan_tier: "professional",
  period_ends_at: "2026-11-16T00:00:00.000Z",
  locale: "en",
};

test("renewal reminder explains manual Mobile Money renewal and links to the workspace", () => {
  const email = buildRenewalReminderEmail(reminder, "https://cyfer.example/dashboard");
  assert.match(email.subject, /upcoming renewal/);
  assert.match(email.text, /does not automatically charge Mobile Money/);
  assert.match(email.text, /https:\/\/cyfer\.example\/dashboard/);
  assert.match(email.text, /November 16, 2026/);
});

test("French reminder stays in French and uses the French workspace route", () => {
  const email = buildRenewalReminderEmail({ ...reminder, locale: "fr" }, "https://cyfer.example/fr/dashboard");
  assert.match(email.subject, /renouvellement à venir/);
  assert.match(email.text, /pas de prélèvement automatique Mobile Money/);
  assert.match(email.text, /https:\/\/cyfer\.example\/fr\/dashboard/);
});

test("renewal reminder rejects an invalid billing date", () => {
  assert.throws(() => buildRenewalReminderEmail({ ...reminder, period_ends_at: "invalid" }, "/dashboard"), /period end/);
});
