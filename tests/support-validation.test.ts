import assert from "node:assert/strict";
import test from "node:test";
import { createSupportRequestSchema, updateSupportRequestSchema } from "../src/lib/support-validation.ts";

const validRequest = {
  organizationId: "123e4567-e89b-42d3-a456-426614174000",
  subject: "Booking calendar question",
  message: "Our team needs help adjusting the booking calendar settings.",
};

test("support request validation accepts tenant-scoped bounded content", () => {
  assert.equal(createSupportRequestSchema.safeParse(validRequest).success, true);
  assert.equal(createSupportRequestSchema.safeParse({ ...validRequest, subject: `x${"a".repeat(160)}` }).success, false);
  assert.equal(createSupportRequestSchema.safeParse({ ...validRequest, message: `x${"a".repeat(4000)}` }).success, false);
});

test("support request validation rejects short text and malformed organization identifiers", () => {
  assert.equal(createSupportRequestSchema.safeParse({ ...validRequest, organizationId: "other" }).success, false);
  assert.equal(createSupportRequestSchema.safeParse({ ...validRequest, subject: "Help" }).success, false);
  assert.equal(createSupportRequestSchema.safeParse({ ...validRequest, message: "Too short" }).success, false);
});

test("support admin update validation only accepts known states and bounded replies", () => {
  const valid = { requestId: "123e4567-e89b-42d3-a456-426614174000", status: "in_progress", response: "We are reviewing this." };
  assert.equal(updateSupportRequestSchema.safeParse(valid).success, true);
  assert.equal(updateSupportRequestSchema.safeParse({ ...valid, status: "deleted" }).success, false);
  assert.equal(updateSupportRequestSchema.safeParse({ ...valid, response: "x".repeat(4001) }).success, false);
});

test("support admin update defaults an omitted response to empty", () => {
  const parsed = updateSupportRequestSchema.parse({ requestId: "123e4567-e89b-42d3-a456-426614174000", status: "resolved" });
  assert.equal(parsed.response, "");
});
