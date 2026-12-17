import "server-only";

import { buildNotchPayCheckoutPayload, isSafeNotchPayCheckoutUrl, parseNotchPayTransaction } from "@/lib/payments/notchpay-core";
import { buildNotchPayRefundPayload, isDefinitiveNotchPayRefundRejection, parseNotchPayRefund, parseNotchPayRefundList, type NotchPayRefund } from "@/lib/payments/notchpay-refunds-core";

export { createPaymentReference, isSafeNotchPayCheckoutUrl, parseNotchPayTransaction, verifyNotchPaySignature } from "@/lib/payments/notchpay-core";
export type { NotchPayTransaction } from "@/lib/payments/notchpay-core";
export { parseNotchPayRefund } from "@/lib/payments/notchpay-refunds-core";
export { parseNotchPayRefundList } from "@/lib/payments/notchpay-refunds-core";
export type { NotchPayRefund } from "@/lib/payments/notchpay-refunds-core";

export function getNotchPayConfig() {
  const publicKey = process.env.NOTCHPAY_PUBLIC_KEY;
  const hashKey = process.env.NOTCHPAY_HASH_KEY;
  const apiBase = process.env.NOTCHPAY_API_BASE || "https://api.notchpay.co";
  let url: URL;
  try {
    url = new URL(apiBase);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.hostname !== "api.notchpay.co" || url.pathname !== "/" || url.port || url.username || url.password || url.search || url.hash || !publicKey || !hashKey) return null;
  return { publicKey, hashKey, apiBase: url.origin };
}

function safeAuthorizationUrl(value: unknown) {
  if (!isSafeNotchPayCheckoutUrl(value)) return null;
  return new URL(value).toString();
}

async function readProviderPayload(response: Response) {
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok || !payload || typeof payload !== "object") {
    throw new Error(`Notch Pay request failed (${response.status})`);
  }
  return payload as Record<string, unknown>;
}

export async function createNotchPayCheckout(input: {
  amountMinor: number;
  currency: "XAF";
  email: string;
  reference: string;
  description: string;
  callbackUrl: string;
}) {
  const config = getNotchPayConfig();
  if (!config) throw new Error("Notch Pay is not configured");
  const response = await fetch(`${config.apiBase}/payments`, {
    method: "POST",
    headers: { Authorization: config.publicKey, "Content-Type": "application/json" },
    body: JSON.stringify(buildNotchPayCheckoutPayload(input)),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const payload = await readProviderPayload(response);
  const transaction = parseNotchPayTransaction(payload);
  const authorizationUrl = safeAuthorizationUrl(payload.authorization_url);
  if (!transaction || transaction.reference !== input.reference || transaction.amount !== input.amountMinor || transaction.currency !== input.currency || !authorizationUrl) {
    throw new Error("Notch Pay returned incomplete or mismatched checkout details");
  }
  return { transaction, authorizationUrl };
}

export async function retrieveNotchPayPayment(reference: string) {
  const config = getNotchPayConfig();
  if (!config) throw new Error("Notch Pay is not configured");
  const response = await fetch(`${config.apiBase}/payments/${encodeURIComponent(reference)}`, {
    headers: { Authorization: config.publicKey },
    cache: "no-store",
    signal: AbortSignal.timeout(12_000),
  });
  const payload = await readProviderPayload(response);
  const transaction = parseNotchPayTransaction(payload);
  if (!transaction) throw new Error("Notch Pay returned an invalid payment status");
  return transaction;
}

export class NotchPayRefundRequestError extends Error {
  constructor(message: string, readonly definitive: boolean) {
    super(message);
    this.name = "NotchPayRefundRequestError";
  }
}

function getNotchPayRefundConfig() {
  const config = getNotchPayConfig();
  const privateKey = process.env.NOTCHPAY_PRIVATE_KEY;
  return config && privateKey ? { ...config, privateKey } : null;
}

export function isNotchPayRefundConfigured() {
  return getNotchPayRefundConfig() !== null;
}

async function readRefundPayload(response: Response) {
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new NotchPayRefundRequestError(`Notch Pay refund request failed (${response.status})`, isDefinitiveNotchPayRefundRejection(response.status));
  const refund = parseNotchPayRefund(payload);
  if (!refund) throw new NotchPayRefundRequestError("Notch Pay returned an invalid refund", false);
  return refund;
}

export async function createNotchPayRefund(input: {
  payment: string;
  amountMinor?: number;
  reason: string;
  refundId: string;
  paymentId: string;
}) {
  const config = getNotchPayRefundConfig();
  if (!config) throw new NotchPayRefundRequestError("Notch Pay refund credentials are not configured", false);
  const response = await fetch(`${config.apiBase}/refunds`, {
    method: "POST",
    headers: {
      Authorization: config.publicKey,
      "X-Grant": config.privateKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(buildNotchPayRefundPayload(input)),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  }).catch(() => {
    throw new NotchPayRefundRequestError("Notch Pay refund request timed out or could not connect", false);
  });
  return readRefundPayload(response);
}

export async function retrieveNotchPayRefund(refundId: string): Promise<NotchPayRefund> {
  const config = getNotchPayRefundConfig();
  if (!config) throw new NotchPayRefundRequestError("Notch Pay refund credentials are not configured", false);
  if (!/^ref_[A-Za-z0-9_-]{4,190}$/.test(refundId)) throw new NotchPayRefundRequestError("Invalid provider refund ID", true);
  const response = await fetch(`${config.apiBase}/refunds/${encodeURIComponent(refundId)}`, {
    headers: { Authorization: config.publicKey },
    cache: "no-store",
    signal: AbortSignal.timeout(12_000),
  }).catch(() => {
    throw new NotchPayRefundRequestError("Notch Pay refund verification timed out or could not connect", false);
  });
  return readRefundPayload(response);
}

export async function listNotchPayPaymentRefunds(paymentId: string): Promise<NotchPayRefund[]> {
  const config = getNotchPayRefundConfig();
  if (!config) throw new NotchPayRefundRequestError("Notch Pay refund credentials are not configured", false);
  if (!/^pay_[A-Za-z0-9_-]{4,190}$/.test(paymentId)) throw new NotchPayRefundRequestError("Invalid provider payment ID", true);
  const response = await fetch(`${config.apiBase}/payments/${encodeURIComponent(paymentId)}/refunds`, {
    headers: { Authorization: config.publicKey },
    cache: "no-store",
    signal: AbortSignal.timeout(12_000),
  }).catch(() => {
    throw new NotchPayRefundRequestError("Notch Pay refund reconciliation timed out or could not connect", false);
  });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new NotchPayRefundRequestError(`Notch Pay refund reconciliation failed (${response.status})`, response.status >= 400 && response.status < 500);
  return parseNotchPayRefundList(payload);
}
