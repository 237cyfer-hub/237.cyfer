import test from "node:test";
import assert from "node:assert/strict";
import { allowedFlowOrigin, isSafeWebhookUrl, normalizeFlowDomains, parseFlowDefinition, sanitizeFlowPayload } from "../src/lib/flow/validation.ts";

test("Flow domain allowlists normalize exact and wildcard hostnames", () => {
  assert.deepEqual(normalizeFlowDomains("Example.com\n*.shop.example.com\nexample.com"), ["example.com", "*.shop.example.com"]);
  assert.equal(normalizeFlowDomains("localhost"), null);
  assert.equal(normalizeFlowDomains("https://example.com/path"), null);
  assert.equal(allowedFlowOrigin("https://www.shop.example.com", ["example.com", "*.shop.example.com"]), true);
  assert.equal(allowedFlowOrigin("https://shop.example.com", ["*.shop.example.com"]), false);
  assert.equal(allowedFlowOrigin("https://evil-example.com", ["example.com"]), false);
  assert.equal(allowedFlowOrigin("http://example.com", ["example.com"]), false);
});

test("Flow action destinations are HTTPS and exclude credentials and custom ports", () => {
  assert.equal(isSafeWebhookUrl("https://hooks.example.com/receive"), true);
  assert.equal(isSafeWebhookUrl("http://hooks.example.com/receive"), false);
  assert.equal(isSafeWebhookUrl("https://user:secret@hooks.example.com/receive"), false);
  assert.equal(isSafeWebhookUrl("https://hooks.example.com:8443/receive"), false);
});

test("Flow definitions validate triggers and bounded action steps", () => {
  const form = new FormData();
  form.set("organizationId", "713e6b00-fafd-4494-894f-3697b529d6e8");
  form.set("name", "Lead capture");
  form.set("description", "Store website inquiries");
  form.set("triggerType", "form_submission");
  form.set("allowedDomains", "example.com");
  form.set("enabled", "on");
  form.set("stepsJson", JSON.stringify([{ type: "create_lead", config: {} }]));
  const parsed = parseFlowDefinition(form);
  assert.equal(parsed?.triggerType, "form_submission");
  assert.equal(parsed?.enabled, true);
  assert.deepEqual(parsed?.steps, [{ type: "create_lead", config: {} }]);
  form.set("stepsJson", JSON.stringify(Array.from({ length: 7 }, () => ({ type: "delay", config: { seconds: 1 } }))));
  assert.equal(parseFlowDefinition(form), null);
  form.set("stepsJson", JSON.stringify([{ type: "webhook", config: { url: "http://127.0.0.1/secret" } }]));
  assert.equal(parseFlowDefinition(form), null);
});

test("Public Flow payloads accept bounded scalar fields and reject nested or unsafe keys", () => {
  assert.deepEqual({ ...sanitizeFlowPayload({ name: "Awa", optedIn: true, tags: ["hotel", "support"] }) }, { name: "Awa", optedIn: true, tags: ["hotel", "support"] });
  assert.equal(sanitizeFlowPayload({ nested: { password: "secret" } }), null);
  assert.equal(sanitizeFlowPayload(Object.fromEntries([["__proto__", "unsafe"]])), null);
  assert.equal(sanitizeFlowPayload(Object.fromEntries(Array.from({ length: 41 }, (_, index) => [`field${index}`, "x"]))), null);
});
