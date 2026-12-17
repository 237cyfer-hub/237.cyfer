import assert from "node:assert/strict";
import test from "node:test";
import { catalogSchema, customerSchema, invoicePaymentSchema, invoiceSchema, majorToMinor, quoteConversionSchema, quoteSchema, quoteStatusSchema } from "../src/lib/business-desk-validation.ts";

const organizationId = "9d6aa4a0-550a-4bda-9d18-55044d1debbc";
const customerId = "a6e8990b-b11b-4318-a134-232789a4be89";
const catalogItemId = "3f8c8882-9394-4cf7-a2f1-9e1c6ac69041";

test("customer records validate contact fields and bound long text", () => {
  assert.equal(customerSchema.safeParse({ organizationId, name: "Hotel Mboa", email: "contact@example.com", phone: "+237600000000" }).success, true);
  assert.equal(customerSchema.safeParse({ organizationId, name: "A", email: "bad" }).success, false);
  assert.equal(customerSchema.safeParse({ organizationId, name: "Customer", notes: "x".repeat(1501) }).success, false);
});

test("catalog items validate type, price and workspace identity", () => {
  assert.equal(catalogSchema.safeParse({ organizationId, name: "Consultation", kind: "service", amountMajor: "15000" }).success, true);
  assert.equal(catalogSchema.safeParse({ organizationId, name: "Consultation", kind: "bad", amountMajor: "15000" }).success, false);
  assert.equal(catalogSchema.safeParse({ organizationId: "bad", name: "Consultation", kind: "service", amountMajor: "-1" }).success, false);
});

test("invoice input bounds quantity, tax and calendar date", () => {
  const valid = { organizationId, customerId, lines: [{ catalogItemId, quantity: "1.25", taxRate: "7.5" }], dueOn: "2026-11-14", notes: "Thank you" };
  assert.equal(invoiceSchema.safeParse(valid).success, true);
  assert.equal(invoiceSchema.safeParse({ ...valid, lines: [{ catalogItemId, quantity: "0", taxRate: "0" }] }).success, false);
  assert.equal(invoiceSchema.safeParse({ ...valid, lines: [{ catalogItemId, quantity: "1.234", taxRate: "0" }] }).success, false);
  assert.equal(invoiceSchema.safeParse({ ...valid, lines: [{ catalogItemId, quantity: "1", taxRate: "101" }] }).success, false);
  assert.equal(invoiceSchema.safeParse({ ...valid, dueOn: "2026-02-30" }).success, false);
  assert.equal(invoiceSchema.safeParse({ ...valid, lines: Array.from({ length: 11 }, () => valid.lines[0]) }).success, false);
});

test("quotes validate bounded line items, validity dates and status transitions", () => {
  const valid = { organizationId, customerId, lines: [{ catalogItemId, quantity: "2", taxRate: "19.25" }], validUntil: "2026-12-31", notes: "Offer valid this month" };
  assert.equal(quoteSchema.safeParse(valid).success, true);
  assert.equal(quoteSchema.safeParse({ ...valid, validUntil: "2026-02-30" }).success, false);
  assert.equal(quoteSchema.safeParse({ ...valid, lines: [] }).success, false);
  assert.equal(quoteStatusSchema.safeParse({ organizationId, quoteId: customerId, status: "accepted" }).success, true);
  assert.equal(quoteStatusSchema.safeParse({ organizationId, quoteId: customerId, status: "converted" }).success, false);
  assert.equal(quoteConversionSchema.safeParse({ organizationId, quoteId: customerId, dueOn: "2026-11-30" }).success, true);
  assert.equal(quoteConversionSchema.safeParse({ organizationId, quoteId: customerId, dueOn: "2026-02-30" }).success, false);
});

test("invoice payment method and amount are validated", () => {
  assert.equal(invoicePaymentSchema.safeParse({ organizationId, invoiceId: customerId, amountMajor: "5000", method: "mobile_money" }).success, true);
  assert.equal(invoicePaymentSchema.safeParse({ organizationId, invoiceId: customerId, amountMajor: "0", method: "mobile_money" }).success, false);
  assert.equal(invoicePaymentSchema.safeParse({ organizationId, invoiceId: customerId, amountMajor: "100", method: "cashapp" }).success, false);
});

test("currency units are converted safely for XAF and cents-based currencies", () => {
  assert.equal(majorToMinor(15000, "XAF"), 15000);
  assert.equal(majorToMinor(15000.5, "XAF"), null);
  assert.equal(majorToMinor(9.99, "EUR"), 999);
  assert.equal(majorToMinor(Number.MAX_SAFE_INTEGER, "USD"), null);
});
