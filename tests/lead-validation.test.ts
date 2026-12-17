import assert from "node:assert/strict";
import test from "node:test";
import { leadRateLimitKeys, leadSchema, resolveClientIpHeader } from "../src/lib/lead-validation.ts";

const validLead = {
  name: "Alex Founder",
  company: "Mboa Hotel",
  email: "alex@example.cm",
  business_challenges: "We answer the same booking questions all day.",
  desired_automation: "Automate replies and capture booking inquiries.",
};

test("audit lead accepts required business details and applies optional defaults", () => {
  const parsed = leadSchema.safeParse(validLead);
  assert.equal(parsed.success, true);
  if (!parsed.success) return;
  assert.equal(parsed.data.locale, "en");
  assert.equal(parsed.data.phone, "");
  assert.equal(parsed.data.industry, "");
  assert.equal(parsed.data.website, "");
});

test("audit lead rejects malformed contact and missing business needs", () => {
  assert.equal(leadSchema.safeParse({ ...validLead, email: "invalid" }).success, false);
  assert.equal(leadSchema.safeParse({ ...validLead, desired_automation: "   " }).success, false);
  assert.equal(leadSchema.safeParse({ ...validLead, name: "A" }).success, false);
  assert.equal(leadSchema.safeParse({ ...validLead, company: "" }).success, false);
});

test("lead rate-limit keys are stable, separated by purpose, and omit invalid IP values", () => {
  const first = leadRateLimitKeys({ email: " Alex@Example.CM ", clientAddress: "203.0.113.9", secret: "test-secret" });
  const sameEmail = leadRateLimitKeys({ email: "alex@example.cm", clientAddress: null, secret: "test-secret" });
  const anotherIp = leadRateLimitKeys({ email: "alex@example.cm", clientAddress: "2001:db8::1", secret: "test-secret" });
  const malformedIp = leadRateLimitKeys({ email: "alex@example.cm", clientAddress: "203.0.113.9, 192.0.2.5", secret: "test-secret" });

  assert.equal(first.emailDigest, sameEmail.emailDigest);
  assert.notEqual(first.emailDigest, first.ipDigest);
  assert.equal(sameEmail.ipDigest, null);
  assert.equal(malformedIp.ipDigest, null);
  assert.match(anotherIp.ipDigest ?? "", /^[a-f0-9]{64}$/);
  assert.notEqual(first.ipDigest, anotherIp.ipDigest);
});

test("client IP resolution prefers a valid Vercel forwarding header and rejects header chains", () => {
  assert.equal(resolveClientIpHeader("203.0.113.11", "192.0.2.4"), "203.0.113.11");
  assert.equal(resolveClientIpHeader("203.0.113.11, 192.0.2.4", "192.0.2.4"), "192.0.2.4");
  assert.equal(resolveClientIpHeader(null, "spoofed"), null);
});
