import assert from "node:assert/strict";
import test from "node:test";
import { adminPlanSchema, organizationStatusSchema } from "../src/lib/admin-validation.ts";

const validPlan = {
  planId: "9d6aa4a0-550a-4bda-9d18-55044d1debbc",
  amountMajor: "15000",
  seats: "3",
  projects: "5",
  monthlyAiTokens: "250000",
  monthlyWorkflowRuns: "2000",
};

test("admin plan accepts a valid price and bounded usage limits", () => {
  assert.equal(adminPlanSchema.safeParse(validPlan).success, true);
});

test("admin plan rejects malformed identifiers, negative prices and excessive limits", () => {
  assert.equal(adminPlanSchema.safeParse({ ...validPlan, planId: "not-a-uuid" }).success, false);
  assert.equal(adminPlanSchema.safeParse({ ...validPlan, amountMajor: "-1" }).success, false);
  assert.equal(adminPlanSchema.safeParse({ ...validPlan, seats: "10001" }).success, false);
  assert.equal(adminPlanSchema.safeParse({ ...validPlan, monthlyAiTokens: "1.5" }).success, false);
});

test("organization status accepts only valid IDs and supported transitions", () => {
  assert.equal(organizationStatusSchema.safeParse({ organizationId: validPlan.planId, status: "suspended" }).success, true);
  assert.equal(organizationStatusSchema.safeParse({ organizationId: "bad", status: "active" }).success, false);
  assert.equal(organizationStatusSchema.safeParse({ organizationId: validPlan.planId, status: "closed" }).success, false);
});
