import assert from "node:assert/strict";
import test from "node:test";
import { getBusinessCustomerHistory } from "../src/lib/business-desk-history.ts";

test("customer history includes only that customer's quotes, invoices, and linked payments in date order", () => {
  const history = getBusinessCustomerHistory("customer-a", [
    { id: "quote-a", customer_id: "customer-a", quote_number: "Q-01", status: "accepted", currency: "XAF", total_minor: 15000, issued_on: "2026-05-01" },
    { id: "quote-b", customer_id: "customer-b", quote_number: "Q-02", status: "sent", currency: "XAF", total_minor: 20000, issued_on: "2026-05-02" },
  ], [
    { id: "invoice-a", customer_id: "customer-a", invoice_number: "INV-01", status: "partially_paid", currency: "XAF", total_minor: 15000, issued_on: "2026-05-03" },
    { id: "invoice-b", customer_id: "customer-b", invoice_number: "INV-02", status: "issued", currency: "XAF", total_minor: 20000, issued_on: "2026-05-04" },
  ], [
    { id: "payment-a", invoice_id: "invoice-a", amount_minor: 5000, currency: "XAF", method: "mobile_money", paid_at: "2026-05-05T10:00:00Z" },
    { id: "payment-b", invoice_id: "invoice-b", amount_minor: 20000, currency: "XAF", method: "cash", paid_at: "2026-05-06T10:00:00Z" },
  ]);

  assert.deepEqual(history.map(entry => [entry.kind, entry.reference]), [
    ["payment", "INV-01"],
    ["invoice", "INV-01"],
    ["quote", "Q-01"],
  ]);
  assert.equal(history[0].amount_minor, 5000);
  assert.equal(history[0].method, "mobile_money");
});

test("customer history is empty when the customer has no records", () => {
  assert.deepEqual(getBusinessCustomerHistory("customer-a", [], [], []), []);
});
