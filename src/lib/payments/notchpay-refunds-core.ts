export type NotchPayRefundStatus = "pending" | "processing" | "complete" | "failed";

export type NotchPayRefund = {
  id: string;
  paymentId: string;
  amount: number;
  currency: string;
  status: NotchPayRefundStatus;
  metadata: Record<string, unknown>;
};

export function buildNotchPayRefundPayload(input: {
  payment: string;
  amountMinor?: number;
  reason: string;
  refundId: string;
  paymentId: string;
}) {
  return {
    payment: input.payment,
    ...(input.amountMinor === undefined ? {} : { amount: input.amountMinor }),
    reason: input.reason,
    metadata: { cyfer_refund_id: input.refundId, cyfer_payment_id: input.paymentId },
  };
}

export function isDefinitiveNotchPayRefundRejection(status: number) {
  return [400, 401, 403, 404, 422].includes(status);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function paymentIdentifier(value: unknown) {
  if (typeof value === "string" && /^(?:pay_[A-Za-z0-9_-]{4,190}|cyfer_[0-9a-f-]{36})$/.test(value)) return value;
  if (isRecord(value) && typeof value.id === "string" && /^pay_[A-Za-z0-9_-]{4,190}$/.test(value.id)) return value.id;
  if (isRecord(value) && typeof value.reference === "string" && /^cyfer_[0-9a-f-]{36}$/.test(value.reference)) return value.reference;
  return null;
}

export function parseNotchPayRefund(payload: unknown): NotchPayRefund | null {
  if (!isRecord(payload)) return null;
  const data = isRecord(payload.data) ? payload.data : null;
  const candidate = isRecord(payload.refund)
    ? payload.refund
    : data && isRecord(data.refund)
      ? data.refund
      : data && typeof data.id === "string" ? data
        : typeof payload.id === "string" ? payload : null;
  if (!candidate) return null;
  const { id, amount, currency, status } = candidate;
  const paymentId = paymentIdentifier(candidate.payment);
  if (typeof id !== "string" || !/^ref_[A-Za-z0-9_-]{4,190}$/.test(id)
    || !paymentId || typeof amount !== "number" || !Number.isSafeInteger(amount) || amount < 1
    || typeof currency !== "string" || !/^[A-Z]{3}$/.test(currency)
    || (status !== "pending" && status !== "processing" && status !== "complete" && status !== "failed")) return null;
  return { id, paymentId, amount, currency, status, metadata: isRecord(candidate.metadata) ? candidate.metadata : {} };
}

export function parseNotchPayRefundList(payload: unknown): NotchPayRefund[] {
  if (!isRecord(payload)) return [];
  const data = isRecord(payload.data) ? payload.data : null;
  const candidates = Array.isArray(payload.refunds) ? payload.refunds
    : data && Array.isArray(data.refunds) ? data.refunds
      : Array.isArray(payload.data) ? payload.data : [];
  return candidates.map(parseNotchPayRefund).filter((refund): refund is NotchPayRefund => refund !== null);
}

export function verifiedRefundMatches(
  refund: { amount_minor: number | string; currency: string },
  payment: { provider_reference: string; provider_transaction_id: string | null },
  providerRefund: NotchPayRefund,
) {
  const expectedPaymentIds = [payment.provider_reference, payment.provider_transaction_id].filter((value): value is string => Boolean(value));
  return Number(refund.amount_minor) === providerRefund.amount
    && refund.currency === providerRefund.currency
    && expectedPaymentIds.includes(providerRefund.paymentId);
}
