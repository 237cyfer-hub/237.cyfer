import assert from "node:assert/strict";
import test from "node:test";
import { profileSchema } from "../src/lib/profile-validation.ts";

test("profile settings accept a bounded name and supported preferred language", () => {
  const parsed = profileSchema.safeParse({ fullName: "  Awa N.  ", locale: "fr" });
  assert.equal(parsed.success, true);
  if (parsed.success) assert.equal(parsed.data.fullName, "Awa N.");
});

test("profile settings reject short or oversized names", () => {
  assert.equal(profileSchema.safeParse({ fullName: "A", locale: "en" }).success, false);
  assert.equal(profileSchema.safeParse({ fullName: "A".repeat(121), locale: "en" }).success, false);
});

test("profile settings reject unsupported locale values", () => {
  assert.equal(profileSchema.safeParse({ fullName: "Awa N.", locale: "de" }).success, false);
});
