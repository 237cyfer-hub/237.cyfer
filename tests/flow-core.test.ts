import test from "node:test";
import assert from "node:assert/strict";
import { evaluateFlowCondition, flowIdempotencyKey, flowRateLimitDigest, flowWebhookSecretHash, isPublicIpAddress, renderFlowTemplate } from "../src/lib/flow/core.ts";

test("Flow conditions and message templates use only explicit payload keys", () => {
  const payload = { email: "owner@cyfer.example", message: "Interested in AI support", count: 3 };
  assert.equal(evaluateFlowCondition(payload, { path: "email", operator: "exists", value: "" }), true);
  assert.equal(evaluateFlowCondition(payload, { path: "message", operator: "contains", value: "AI" }), true);
  assert.equal(evaluateFlowCondition(payload, { path: "count", operator: "equals", value: "3" }), true);
  assert.equal(evaluateFlowCondition(payload, { path: "__proto__.polluted", operator: "exists", value: "" }), false);
  assert.equal(renderFlowTemplate("{{name}} · {{email}} · {{missing}}", { name: "Awa", email: "awa@example.com" }), "Awa · awa@example.com · ");
});

test("Flow webhook DNS filtering blocks private and special-use IPv4 and IPv6", () => {
  for (const address of ["0.0.0.0", "10.0.0.2", "127.0.0.1", "169.254.1.1", "172.20.0.1", "192.168.1.1", "198.51.100.7", "203.0.113.5", "224.0.0.1", "::1", "::ffff:127.0.0.1", "fc00::1", "fe80::1", "ff02::1", "2001:db8::1", "2002::1"]) {
    assert.equal(isPublicIpAddress(address), false, `${address} must be blocked`);
  }
  assert.equal(isPublicIpAddress("1.1.1.1"), true);
  assert.equal(isPublicIpAddress("2606:4700:4700::1111"), true);
});

test("Flow webhook keys are hashed, rate-limit keys are pseudonymous, and invalid idempotency values are replaced", () => {
  const secret = "a-long-random-hook-secret-value";
  assert.notEqual(flowWebhookSecretHash(secret, "server-secret"), secret);
  assert.equal(flowWebhookSecretHash(secret, "server-secret"), flowWebhookSecretHash(secret, "server-secret"));
  assert.equal(flowRateLimitDigest("workflow-1", "203.0.113.8", "server-secret").length, 64);
  assert.equal(flowIdempotencyKey("event-12345678"), "event-12345678");
  assert.match(flowIdempotencyKey("invalid space"), /^[a-f0-9]{64}$/);
});
