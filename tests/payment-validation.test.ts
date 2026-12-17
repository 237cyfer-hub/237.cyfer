import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { buildNotchPayCheckoutPayload, createPaymentReference, isSafeNotchPayCheckoutUrl, parseNotchPayTransaction, verifyNotchPaySignature } from "../src/lib/payments/notchpay-core.ts";
import { isTerminalNotchPayStatus, verifiedPaymentMatches } from "../src/lib/payments/settlement.ts";

test("internal payment references are unique and constrained to the local format", () => {
  const first = createPaymentReference();
  const second = createPaymentReference();
  assert.match(first, /^cyfer_[0-9a-f-]{36}$/);
  assert.notEqual(first, second);
});

test("Notch Pay webhook signature is checked against the exact raw body", () => {
  const rawBody = Buffer.from('{"type":"payment.complete","data":{"reference":"cyfer_123"}}');
  const key = "sandbox-webhook-secret";
  const signature = createHmac("sha256", key).update(rawBody).digest("hex");
  assert.equal(verifyNotchPaySignature(rawBody, signature, key), true);
  assert.equal(verifyNotchPaySignature(Buffer.from(`${rawBody.toString()} `), signature, key), false);
  assert.equal(verifyNotchPaySignature(rawBody, "invalid", key), false);
  assert.equal(verifyNotchPaySignature(rawBody, signature, "wrong-secret"), false);
});

test("Notch Pay checkout payload follows the detailed endpoint schema", () => {
  assert.deepEqual(buildNotchPayCheckoutPayload({
    amountMinor: 15000,
    currency: "XAF",
    email: "buyer@example.com",
    reference: "cyfer_00000000-0000-4000-8000-000000000000",
    description: "CYFER Assistant subscription",
    callbackUrl: "https://cyfer.example/billing/return",
  }), {
    amount: 15000,
    currency: "XAF",
    email: "buyer@example.com",
    description: "CYFER Assistant subscription",
    reference: "cyfer_00000000-0000-4000-8000-000000000000",
    callback: "https://cyfer.example/billing/return",
    locked_currency: "XAF",
    locked_country: "CM",
  });
});

test("provider payload parser rejects incomplete or unsafe transaction data", () => {
  const valid = { transaction: { id: "pay_123", reference: "cyfer_123", amount: 5000, currency: "XAF", status: "complete" } };
  assert.equal(parseNotchPayTransaction(valid)?.status, "complete");
  assert.equal(parseNotchPayTransaction({ transaction: { ...valid.transaction, amount: 4999 } })?.amount, 4999);
  assert.equal(parseNotchPayTransaction({ transaction: { ...valid.transaction, amount: -1 } }), null);
  assert.equal(parseNotchPayTransaction({ transaction: { ...valid.transaction, status: "paid" } }), null);
});

test("entitlement checks require exact provider reference, amount, and currency", () => {
  const payment = { provider_reference: "cyfer_123", amount_minor: "5000", currency: "XAF" };
  const transaction = { id: "pay_123", reference: "cyfer_123", amount: 5000, currency: "XAF", status: "complete" as const };
  assert.equal(verifiedPaymentMatches(payment, transaction), true);
  assert.equal(verifiedPaymentMatches(payment, { ...transaction, amount: 5001 }), false);
  assert.equal(verifiedPaymentMatches(payment, { ...transaction, reference: "other" }), false);
  assert.equal(verifiedPaymentMatches(payment, { ...transaction, currency: "EUR" }), false);
  assert.equal(isTerminalNotchPayStatus("complete"), true);
  assert.equal(isTerminalNotchPayStatus("processing"), false);
});


test("Notch Pay checkout URLs are restricted to the provider payment origin", () => {
  assert.equal(isSafeNotchPayCheckoutUrl("https://pay.notchpay.co/checkout/abc"), true);
  assert.equal(isSafeNotchPayCheckoutUrl("http://pay.notchpay.co/checkout/abc"), false);
  assert.equal(isSafeNotchPayCheckoutUrl("https://pay.notchpay.co.attacker.example/checkout"), false);
  assert.equal(isSafeNotchPayCheckoutUrl("https://user@pay.notchpay.co/checkout"), false);
  assert.equal(isSafeNotchPayCheckoutUrl("https://pay.notchpay.co:443/checkout"), true);
  assert.equal(isSafeNotchPayCheckoutUrl("https://pay.notchpay.co:444/checkout"), false);
  assert.equal(isSafeNotchPayCheckoutUrl("javascript:alert(1)"), false);
});
