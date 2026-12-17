import assert from "node:assert/strict";
import test from "node:test";
import { buildNotchPayRefundPayload, isDefinitiveNotchPayRefundRejection, parseNotchPayRefund, parseNotchPayRefundList, verifiedRefundMatches } from "../src/lib/payments/notchpay-refunds-core.ts";

test("full refund omits amount while partial refunds include it and link the local intent", () => {
  const base = { payment: "pay_123456", reason: "Customer requested refund", refundId: "local-refund", paymentId: "local-payment" };
  const full = buildNotchPayRefundPayload(base);
  assert.equal("amount" in full, false);
  assert.deepEqual(full.metadata, { cyfer_refund_id: "local-refund", cyfer_payment_id: "local-payment" });
  assert.equal(buildNotchPayRefundPayload({ ...base, amountMinor: 2500 }).amount, 2500);
});

test("ambiguous provider rejections remain reconcilable instead of permitting a duplicate refund", () => {
  assert.equal(isDefinitiveNotchPayRefundRejection(422), true);
  assert.equal(isDefinitiveNotchPayRefundRejection(409), false);
  assert.equal(isDefinitiveNotchPayRefundRejection(429), false);
  assert.equal(isDefinitiveNotchPayRefundRejection(503), false);
});

test("Notch Pay refund parser accepts provider and nested webhook payloads", () => {
  const refund = parseNotchPayRefund({ data: { id: "ref_123456", payment: { id: "pay_123456" }, amount: 2500, currency: "XAF", status: "complete", metadata: { cyfer_refund_id: "local-id" } } });
  assert.deepEqual(refund, {
    id: "ref_123456", paymentId: "pay_123456", amount: 2500, currency: "XAF", status: "complete",
    metadata: { cyfer_refund_id: "local-id" },
  });
  assert.equal(parseNotchPayRefund({ data: { id: "ref_123456", payment: { id: "pay_123456" }, amount: 0, currency: "XAF", status: "complete" } }), null);
});

test("Notch Pay refund-list parser ignores invalid rows and supports reconciliation metadata", () => {
  const refunds = parseNotchPayRefundList({ data: { refunds: [
    { id: "ref_123456", payment: "pay_123456", amount: 500, currency: "XAF", status: "processing", metadata: { cyfer_refund_id: "intent-1" } },
    { id: "invalid", payment: "pay_123456", amount: 500, currency: "XAF", status: "processing" },
  ] } });
  assert.equal(refunds.length, 1);
  assert.equal(refunds[0].metadata.cyfer_refund_id, "intent-1");
});

test("provider refund must match exact amount, currency, and confirmed payment identifier", () => {
  const local = { amount_minor: "2500", currency: "XAF" };
  const payment = { provider_reference: "cyfer_12345678-1234-1234-1234-123456789012", provider_transaction_id: "pay_123456" };
  const refund = { id: "ref_123456", paymentId: "pay_123456", amount: 2500, currency: "XAF" as const, status: "complete" as const, metadata: {} };
  assert.equal(verifiedRefundMatches(local, payment, refund), true);
  assert.equal(verifiedRefundMatches({ ...local, amount_minor: 2501 }, payment, refund), false);
  assert.equal(verifiedRefundMatches(local, { ...payment, provider_transaction_id: "pay_different" }, refund), false);
});
