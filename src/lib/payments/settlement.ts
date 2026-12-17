import type { NotchPayTransaction } from "@/lib/payments/notchpay";

type PaymentSnapshot = {
  provider_reference: string;
  amount_minor: number | string;
  currency: string;
};

export function verifiedPaymentMatches(payment: PaymentSnapshot, transaction: NotchPayTransaction) {
  return transaction.reference === payment.provider_reference
    && Number(payment.amount_minor) === transaction.amount
    && payment.currency === transaction.currency;
}

export function isTerminalNotchPayStatus(status: string) {
  return status === "complete" || status === "failed" || status === "canceled" || status === "expired";
}
