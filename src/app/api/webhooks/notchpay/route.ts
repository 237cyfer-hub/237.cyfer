import { createHash } from "node:crypto";
import { z } from "zod";
import { isTerminalNotchPayStatus, verifiedPaymentMatches } from "@/lib/payments/settlement";
import { getNotchPayConfig, retrieveNotchPayPayment, retrieveNotchPayRefund, verifyNotchPaySignature } from "@/lib/payments/notchpay";
import { verifiedRefundMatches } from "@/lib/payments/notchpay-refunds-core";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { readBoundedBytes } from "@/lib/bounded-json";

export const runtime = "nodejs";

const eventSchema = z.object({
  type: z.string().min(1).max(100),
  data: z.object({
    id: z.string().max(200).optional(),
    reference: z.string().max(200).optional(),
    trxref: z.string().max(200).optional(),
    refund: z.object({ id: z.string().max(200).optional() }).optional(),
  }).passthrough(),
}).passthrough();

export async function POST(request: Request) {
  const boundedBody = await readBoundedBytes(request, 64 * 1024);
  if (!boundedBody.ok) return Response.json({ error: boundedBody.reason === "too_large" ? "Webhook is too large." : "Invalid webhook body." }, { status: boundedBody.reason === "too_large" ? 413 : 400 });
  const rawBody = boundedBody.value;
  const config = getNotchPayConfig();
  const signature = request.headers.get("x-notch-signature");
  if (!config || !verifyNotchPaySignature(rawBody, signature, config.hashKey)) {
    return Response.json({ error: "Invalid webhook signature." }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(new TextDecoder().decode(rawBody));
  } catch {
    return Response.json({ error: "Invalid webhook JSON." }, { status: 400 });
  }
  const parsed = eventSchema.safeParse(payload);
  if (!parsed.success) return Response.json({ error: "Invalid payment event." }, { status: 400 });
  const serviceSupabase = createSupabaseAdminClient();
  if (!serviceSupabase) return Response.json({ error: "Webhook storage is unavailable." }, { status: 503 });

  if (parsed.data.type.startsWith("refund.")) {
    const providerRefundId = parsed.data.data.refund?.id ?? parsed.data.data.id;
    if (typeof providerRefundId !== "string" || !/^ref_[A-Za-z0-9_-]{4,190}$/.test(providerRefundId)) return Response.json({ received: true });
    const { data: refund, error: refundLookupError } = await serviceSupabase.from("payment_refunds")
      .select("id, payment_id, provider_refund_id, amount_minor, currency")
      .eq("provider", "notchpay").eq("provider_refund_id", providerRefundId).maybeSingle();
    if (refundLookupError) return Response.json({ error: "Refund intent could not be loaded." }, { status: 503 });
    if (!refund) return Response.json({ received: true });
    const { data: payment, error: paymentLookupError } = await serviceSupabase.from("payments")
      .select("id, provider_reference, provider_transaction_id")
      .eq("id", refund.payment_id).eq("provider", "notchpay").maybeSingle();
    if (paymentLookupError || !payment) return Response.json({ error: "Refund payment could not be loaded." }, { status: 503 });
    const providerEventId = `${parsed.data.type}:${providerRefundId}`.slice(0, 240);
    const digest = createHash("sha256").update(rawBody).digest("hex");
    const { error: eventError } = await serviceSupabase.from("payment_events").insert({
      payment_id: payment.id, provider: "notchpay", provider_event_id: providerEventId,
      event_type: parsed.data.type, body_digest: digest,
    });
    if (eventError && eventError.code !== "23505") {
      console.error("notchpay_refund_event_log_failed", { code: eventError.code });
      return Response.json({ error: "Refund event could not be recorded." }, { status: 503 });
    }
    try {
      const providerRefund = await retrieveNotchPayRefund(providerRefundId);
      if (!verifiedRefundMatches(refund, payment, providerRefund)) {
        await serviceSupabase.from("payment_events").update({ processing_error: "Provider refund mismatch", processed_at: new Date().toISOString() }).eq("provider", "notchpay").eq("provider_event_id", providerEventId);
        console.error("notchpay_event_refund_mismatch", { refundId: refund.id });
        return Response.json({ error: "Refund does not match the payment intent." }, { status: 409 });
      }
      const { error } = await serviceSupabase.rpc("apply_notchpay_verified_refund", {
        p_provider_refund_id: providerRefund.id,
        p_provider_payment_id: providerRefund.paymentId,
        p_amount_minor: providerRefund.amount,
        p_currency: providerRefund.currency,
        p_provider_status: providerRefund.status,
      });
      if (error) throw new Error(`Refund settlement failed (${error.code})`);
      await serviceSupabase.from("payment_events").update({ processed_at: new Date().toISOString(), processing_error: null }).eq("provider", "notchpay").eq("provider_event_id", providerEventId);
      return Response.json({ received: true });
    } catch (error) {
      await serviceSupabase.from("payment_events").update({ processing_error: "Refund verification or settlement failed" }).eq("provider", "notchpay").eq("provider_event_id", providerEventId);
      console.error("notchpay_refund_webhook_processing_failed", { message: error instanceof Error ? error.message : "unknown" });
      return Response.json({ error: "Refund event processing failed. It may be retried." }, { status: 503 });
    }
  }

  if (!parsed.data.type.startsWith("payment.")) return Response.json({ received: true });

  const candidates = [parsed.data.data.reference, parsed.data.data.trxref].filter((value): value is string => Boolean(value));
  let payment: { id: string; provider_reference: string; amount_minor: number | string; currency: string } | null = null;
  for (const reference of candidates) {
    if (!/^cyfer_[0-9a-f-]{36}$/.test(reference)) continue;
    const { data } = await serviceSupabase.from("payments").select("id, provider_reference, amount_minor, currency")
      .eq("provider", "notchpay").eq("provider_reference", reference).maybeSingle();
    if (data) { payment = data; break; }
  }
  if (!payment && parsed.data.data.id) {
    const { data } = await serviceSupabase.from("payments").select("id, provider_reference, amount_minor, currency")
      .eq("provider", "notchpay").eq("provider_transaction_id", parsed.data.data.id).maybeSingle();
    if (data) payment = data;
  }
  if (!payment) return Response.json({ received: true });

  const providerEventId = `${parsed.data.type}:${parsed.data.data.id || payment.provider_reference}`.slice(0, 240);
  const digest = createHash("sha256").update(rawBody).digest("hex");
  const { error: eventError } = await serviceSupabase.from("payment_events").insert({
    payment_id: payment.id,
    provider: "notchpay",
    provider_event_id: providerEventId,
    event_type: parsed.data.type,
    body_digest: digest,
  });
  if (eventError && eventError.code !== "23505") {
    console.error("notchpay_event_log_failed", { code: eventError.code });
    return Response.json({ error: "Event could not be recorded." }, { status: 503 });
  }

  try {
    const transaction = await retrieveNotchPayPayment(payment.provider_reference);
    if (!verifiedPaymentMatches(payment, transaction)) {
      await serviceSupabase.from("payment_events").update({ processing_error: "Provider payment mismatch", processed_at: new Date().toISOString() }).eq("provider", "notchpay").eq("provider_event_id", providerEventId);
      console.error("notchpay_event_payment_mismatch", { paymentId: payment.id });
      return Response.json({ error: "Payment does not match the order." }, { status: 409 });
    }
    if (isTerminalNotchPayStatus(transaction.status)) {
      const { error } = await serviceSupabase.rpc("apply_notchpay_verified_payment", {
        p_reference: payment.provider_reference,
        p_provider_transaction_id: transaction.id ?? parsed.data.data.id ?? null,
        p_amount_minor: transaction.amount,
        p_currency: transaction.currency,
        p_provider_status: transaction.status,
      });
      if (error) throw new Error(`Payment settlement failed (${error.code})`);
    }
    await serviceSupabase.from("payment_events").update({ processed_at: new Date().toISOString(), processing_error: null }).eq("provider", "notchpay").eq("provider_event_id", providerEventId);
    return Response.json({ received: true });
  } catch (error) {
    await serviceSupabase.from("payment_events").update({ processing_error: "Verification or settlement failed" }).eq("provider", "notchpay").eq("provider_event_id", providerEventId);
    console.error("notchpay_webhook_processing_failed", { message: error instanceof Error ? error.message : "unknown" });
    return Response.json({ error: "Event processing failed. It may be retried." }, { status: 503 });
  }
}
