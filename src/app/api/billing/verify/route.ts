import { z } from "zod";
import { isTerminalNotchPayStatus, verifiedPaymentMatches } from "@/lib/payments/settlement";
import { getNotchPayConfig, retrieveNotchPayPayment } from "@/lib/payments/notchpay";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { readBoundedJson } from "@/lib/bounded-json";

export const runtime = "nodejs";

const referenceSchema = z.string().regex(/^cyfer_[0-9a-f-]{36}$/);

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  try {
    if (!origin || !appUrl || new URL(origin).origin !== new URL(appUrl).origin) return Response.json({ error: "Invalid request origin." }, { status: 403 });
  } catch {
    return Response.json({ error: "Invalid request origin." }, { status: 403 });
  }
  const boundedBody = await readBoundedJson(request, 4096);
  if (!boundedBody.ok) return Response.json({ error: boundedBody.reason === "too_large" ? "Request is too large." : boundedBody.reason === "invalid_content_type" ? "Send a JSON request." : "Invalid JSON request." }, { status: boundedBody.reason === "too_large" ? 413 : boundedBody.reason === "invalid_content_type" ? 415 : 400 });
  const body = boundedBody.value;
  const reference = body && typeof body === "object" ? (body as Record<string, unknown>).reference : null;
  const parsedReference = referenceSchema.safeParse(reference);
  if (!parsedReference.success) return Response.json({ error: "Invalid payment reference." }, { status: 400 });
  const validReference = parsedReference.data;

  if (!getSupabaseConfig()) return Response.json({ error: "Authentication and billing are not configured yet." }, { status: 503 });
  const userSupabase = await createSupabaseServerClient();
  const { data: claimsData, error: claimsError } = await userSupabase.auth.getClaims();
  if (claimsError || typeof claimsData?.claims?.sub !== "string") return Response.json({ error: "Sign in to check this payment." }, { status: 401 });
  const { data: payment, error: paymentError } = await userSupabase.from("payments")
    .select("id, organization_id, provider_reference, amount_minor, currency, status")
    .eq("provider", "notchpay")
    .eq("provider_reference", validReference)
    .maybeSingle();
  if (paymentError || !payment) return Response.json({ error: "Payment was not found in this workspace." }, { status: 404 });

  const serviceSupabase = createSupabaseAdminClient();
  if (!serviceSupabase || !getNotchPayConfig()) return Response.json({ error: "Payment verification is not configured." }, { status: 503 });
  try {
    const transaction = await retrieveNotchPayPayment(validReference);
    if (!verifiedPaymentMatches(payment, transaction)) {
      console.error("billing_provider_payment_mismatch", { reference, paymentId: payment.id });
      return Response.json({ error: "The provider payment did not match this order." }, { status: 409 });
    }
    if (isTerminalNotchPayStatus(transaction.status)) {
      const { error } = await serviceSupabase.rpc("apply_notchpay_verified_payment", {
        p_reference: validReference,
        p_provider_transaction_id: transaction.id ?? null,
        p_amount_minor: transaction.amount,
        p_currency: transaction.currency,
        p_provider_status: transaction.status,
      });
      if (error) {
        console.error("billing_payment_settlement_failed", { code: error.code, reference: validReference });
        return Response.json({ error: "Payment verification could not be recorded yet." }, { status: 503 });
      }
    }
    return Response.json({ status: transaction.status, verified: true });
  } catch (error) {
    console.error("billing_provider_verification_failed", { message: error instanceof Error ? error.message : "unknown" });
    return Response.json({ error: "The provider could not verify this payment right now." }, { status: 502 });
  }
}
