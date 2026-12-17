import test from "node:test";
import assert from "node:assert/strict";
import { allowedWidgetOrigin, documentExtension, parseAssistantSettings } from "../src/lib/assistant-validation.ts";

function settingsForm(overrides: Record<string, string> = {}) {
  const form = new FormData();
  form.set("organizationId", "713e6b00-fafd-4494-894f-3697b529d6e8");
  form.set("name", "CYFER support");
  form.set("personality", "Warm and concise");
  form.set("instructions", "Answer from the company documents and escalate unknown questions.");
  form.set("timezone", "Africa/Douala");
  form.set("status", "published");
  form.set("allowedDomains", "example.com\n*.shop.example");
  form.set("captureLeads", "on");
  form.set("enabled_monday", "on");
  for (const [key, value] of Object.entries(overrides)) form.set(key, value);
  return form;
}

test("assistant settings validate and normalize domain rules and hours", () => {
  const result = parseAssistantSettings(settingsForm());
  assert.equal(result?.name, "CYFER support");
  assert.deepEqual(result?.allowedDomains, ["example.com", "*.shop.example"]);
  assert.equal(result?.openingHours.weekly.monday.enabled, true);
  assert.equal(result?.openingHours.weekly.tuesday.enabled, false);
});

test("published assistants require allowed domains and usable schedules", () => {
  assert.equal(parseAssistantSettings(settingsForm({ allowedDomains: "", instructions: "" })), null);
  assert.equal(parseAssistantSettings(settingsForm({ open_monday: "17:00", close_monday: "09:00" })), null);
  assert.equal(parseAssistantSettings(settingsForm({ timezone: "not-a-time-zone" })), null);
});

test("widget origins require HTTPS and an exact or approved subdomain", () => {
  const domains = ["example.com", "*.shop.example"];
  assert.equal(allowedWidgetOrigin("https://example.com", domains), true);
  assert.equal(allowedWidgetOrigin("https://a.shop.example", domains), true);
  assert.equal(allowedWidgetOrigin("https://shop.example", domains), false);
  assert.equal(allowedWidgetOrigin("https://evil-example.com", domains), false);
  assert.equal(allowedWidgetOrigin("http://example.com", domains), false);
  assert.equal(allowedWidgetOrigin("null", domains), false);
});

test("knowledge upload formats are constrained by extension", () => {
  assert.equal(documentExtension("Company handbook.PDF"), "pdf");
  assert.equal(documentExtension("knowledge.docx"), "docx");
  assert.equal(documentExtension("notes.txt"), "txt");
  assert.equal(documentExtension("website.html"), null);
});
