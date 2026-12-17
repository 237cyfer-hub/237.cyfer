import test from "node:test";
import assert from "node:assert/strict";
import { availabilityRulesSchema, bookingProfileSchema, bookingServiceSchema, parseBookingDate, parsePublicBooking, publicBookingManageSchema } from "../src/lib/booking/validation.ts";
import { bookingManageToken, bookingManageTokenHash, bookingRateLimitDigest, bookingRequestKeyHash } from "../src/lib/booking/core.ts";

test("Booking profile accepts IANA timezones and safe public slugs", () => {
  const valid = { organizationId: "713e6b00-fafd-4494-894f-3697b529d6e8", slug: "hotel-douala", timezone: "Africa/Douala", currency: "XAF" };
  assert.equal(bookingProfileSchema.safeParse(valid).success, true);
  assert.equal(bookingProfileSchema.safeParse({ ...valid, slug: "https://bad.example" }).success, false);
  assert.equal(bookingProfileSchema.safeParse({ ...valid, timezone: "Mars/Olympus" }).success, false);
});

test("Booking services require 15-minute durations and bounded values", () => {
  const valid = { organizationId: "713e6b00-fafd-4494-894f-3697b529d6e8", name: "Consultation", description: "", durationMinutes: 45, priceMinor: 15000, currency: "XAF", active: true };
  assert.equal(bookingServiceSchema.safeParse(valid).success, true);
  assert.equal(bookingServiceSchema.safeParse({ ...valid, durationMinutes: 20 }).success, false);
  assert.equal(bookingServiceSchema.safeParse({ ...valid, priceMinor: -1 }).success, false);
});

test("Availability rules allow one valid rule per weekday", () => {
  const organizationId = "713e6b00-fafd-4494-894f-3697b529d6e8";
  assert.equal(availabilityRulesSchema.safeParse({ organizationId, rules: [{ weekday: 1, startsLocal: "09:00", endsLocal: "17:00" }] }).success, true);
  assert.equal(availabilityRulesSchema.safeParse({ organizationId, rules: [{ weekday: 1, startsLocal: "17:00", endsLocal: "09:00" }] }).success, false);
  assert.equal(availabilityRulesSchema.safeParse({ organizationId, rules: [{ weekday: 1, startsLocal: "09:05", endsLocal: "17:00" }] }).success, false);
});

test("Public bookings validate contact, time, and explicit privacy consent", () => {
  const booking = { serviceId: "0a7685f8-5930-4c92-b0bf-edff5f7d4e54", startsAt: "2026-11-10T10:00:00.000Z", name: "Awa N.", email: "awa@example.cm", consent: true };
  assert.equal(parsePublicBooking(booking).success, true);
  assert.equal(parsePublicBooking({ ...booking, website: "https://spam.example" }).success, false);
  assert.equal(parsePublicBooking({ ...booking, consent: false }).success, false);
  assert.equal(parsePublicBooking({ ...booking, email: "invalid" }).success, false);
});

test("Booking dates are strict ISO calendar days and management actions require a token", () => {
  assert.equal(parseBookingDate("2026-11-14"), "2026-11-14");
  assert.equal(parseBookingDate("2026-02-30"), null);
  assert.equal(publicBookingManageSchema.safeParse({ token: "a".repeat(64), action: "cancel" }).success, true);
  assert.equal(publicBookingManageSchema.safeParse({ token: "short", action: "cancel" }).success, false);
});

test("Booking idempotency and management tokens are deterministic, scoped, and secret-keyed", () => {
  const key = "b67a2d2f-13c6-4aad-9a2b-1a8a4d5d121a";
  const token = bookingManageToken(key, "hotel-douala", "a".repeat(40));
  assert.equal(token, bookingManageToken(key, "hotel-douala", "a".repeat(40)));
  assert.notEqual(token, bookingManageToken(key, "hotel-kribi", "a".repeat(40)));
  assert.notEqual(token, bookingManageToken(key, "hotel-douala", "b".repeat(40)));
  assert.notEqual(bookingManageTokenHash(token), token);
  assert.notEqual(bookingRequestKeyHash(key, "a".repeat(40)), key);
  assert.notEqual(bookingRateLimitDigest("hotel-douala", "203.0.113.1", "a".repeat(40)), "203.0.113.1");
});
