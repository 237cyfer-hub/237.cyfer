import assert from "node:assert/strict";
import test from "node:test";
import { emailSchema, organizationSchema, passwordResetSchema, signInSchema, signUpSchema } from "../src/lib/auth-validation.ts";
import { safePostAuthPath } from "../src/lib/auth-routing.ts";

test("registration accepts a valid name, email and 12-character password", () => {
  const result = signUpSchema.safeParse({ fullName: "Cyfer Customer", email: "customer@example.com", password: "correct horse 123" });
  assert.equal(result.success, true);
});

test("registration rejects invalid email, short name and short password", () => {
  const result = signUpSchema.safeParse({ fullName: "A", email: "not-an-email", password: "short" });
  assert.equal(result.success, false);
  if (!result.success) assert.deepEqual(Object.keys(result.error.flatten().fieldErrors).sort(), ["email", "fullName", "password"]);
});

test("sign-in requires a valid email and non-empty password", () => {
  assert.equal(signInSchema.safeParse({ email: "person@example.com", password: "secret" }).success, true);
  assert.equal(signInSchema.safeParse({ email: "bad", password: "" }).success, false);
});

test("password reset enforces the same minimum password length", () => {
  assert.equal(passwordResetSchema.safeParse({ password: "new secure password" }).success, true);
  assert.equal(passwordResetSchema.safeParse({ password: "short" }).success, false);
});

test("email validation rejects malformed and oversized input", () => {
  assert.equal(emailSchema.safeParse("customer@example.com").success, true);
  assert.equal(emailSchema.safeParse("customer@invalid").success, false);
  assert.equal(emailSchema.safeParse(`${"a".repeat(250)}@example.com`).success, false);
});

test("workspace currency only accepts supported currencies", () => {
  assert.equal(organizationSchema.safeParse({ name: "CYFER", currency: "XAF" }).success, true);
  assert.equal(organizationSchema.safeParse({ name: "CYFER", currency: "NGN" }).success, false);
});

test("post-auth redirect is limited to known internal destinations", () => {
  assert.equal(safePostAuthPath("/reset-password"), "/reset-password");
  assert.equal(safePostAuthPath("/fr/reset-password"), "/fr/reset-password");
  assert.equal(safePostAuthPath("/fr/onboarding"), "/fr/onboarding");
  const token = "a".repeat(64);
  assert.equal(safePostAuthPath(`/invite/accept?token=${token}`), `/invite/accept?token=${token}`);
  assert.equal(safePostAuthPath(`/fr/reset-password?invite=${token}`), `/fr/reset-password?invite=${token}`);
  assert.equal(safePostAuthPath("/invite/accept?token=short"), "/onboarding");
  assert.equal(safePostAuthPath("https://evil.example"), "/onboarding");
  assert.equal(safePostAuthPath("//evil.example"), "/onboarding");
  assert.equal(safePostAuthPath("/admin"), "/onboarding");
});
