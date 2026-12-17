import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";

const transactionSchema = z.object({
  id: z.string().min(1).max(200).optional(),
  reference: z.string().min(1).max(200),
  amount: z.number().int().positive().safe(),
  currency: z.string().length(3),
  status: z.enum(["pending", "processing", "complete", "failed", "canceled", "expired"]),
});

export type NotchPayTransaction = z.infer<typeof transactionSchema>;

export function isSafeNotchPayCheckoutUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "pay.notchpay.co" && !url.port && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function createPaymentReference() {
  return `cyfer_${randomUUID()}`;
}

export function buildNotchPayCheckoutPayload(input: {
  amountMinor: number;
  currency: "XAF";
  email: string;
  reference: string;
  description: string;
  callbackUrl: string;
}) {
  return {
    amount: input.amountMinor,
    currency: input.currency,
    email: input.email,
    description: input.description,
    reference: input.reference,
    callback: input.callbackUrl,
    locked_currency: "XAF",
    locked_country: "CM",
  };
}

export function verifyNotchPaySignature(rawBody: Uint8Array, signature: string | null, hashKey: string) {
  if (!signature || !/^[a-f\d]{64}$/i.test(signature) || !hashKey) return false;
  const expected = createHmac("sha256", hashKey).update(rawBody).digest();
  const received = Buffer.from(signature, "hex");
  return received.length === expected.length && timingSafeEqual(received, expected);
}

export function parseNotchPayTransaction(payload: unknown): NotchPayTransaction | null {
  if (!payload || typeof payload !== "object") return null;
  const root = payload as Record<string, unknown>;
  const nestedData = root.data && typeof root.data === "object" ? root.data as Record<string, unknown> : null;
  const transaction = root.transaction ?? nestedData?.transaction ?? root.data ?? payload;
  const parsed = transactionSchema.safeParse(transaction);
  return parsed.success ? parsed.data : null;
}
