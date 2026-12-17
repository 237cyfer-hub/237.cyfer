import { createHmac } from "node:crypto";
import { z } from "zod";
import { createPaymentReference, createNotchPayCheckout, getNotchPayConfig, isSafeNotchPayCheckoutUrl } from "@/lib/payments/notchpay";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { readBoundedJson } from "@/lib/bounded-json";

export const runtime = "nodejs";

const checkoutSchema = z.object({ organizationId: z.string().uuid(), planId: z.string().uuid(), locale: z.enum(["en", "fr"]).default("en") });

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  const configuredAppUrl = process.env.NEXT_PUBLIC_APP_URL;
  try {
    if (!origin || !configuredAppUrl || new URL(origin).origin !== new URL(configuredAppUrl).origin) return Response.json({ error: "Invalid request origin." }, { status: 403 });
  } catch {
    return Response.json({ error: "Invalid request origin." }, { status: 403 });
  }
  const boundedBody = await readBoundedJson(request, 4096);
  if (!boundedBody.ok) return Response.json({ error: boundedBody.reason === "too_large" ? "Request is too large." : boundedBody.reason === "invalid_content_type" ? "Send a JSON request." : "Invalid JSON request." }, { status: boundedBody.reason === "too_large" ? 413 : boundedBody.reason === "invalid_content_type" ? 415 : 400 });
  const parsed = checkoutSchema.safeParse(boundedBody.value);
  if (!parsed.success) return Response.json({ error: "Choose a valid plan and workspace." }, { status: 400 });

  if (!getSupabaseConfig()) return Response.json({ error: "Authentication and billing are not configured yet." }, { status: 503 });
  const userSupabase = await createSupabaseServerClient();
  const { data: claimsData, error: claimsError } = await userSupabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  const { data: verifiedUser, error: userError } = await userSupabase.auth.getUser();
  const emailClaim = verifiedUser.user?.email;
  if (claimsError || userError || typeof userId !== "string" || typeof emailClaim !== "string"
    || !verifiedUser.user?.email_confirmed_at || !z.string().email().safeParse(emailClaim).success) {
    return Response.json({ error: "Sign in with a verified account before starting checkout." }, { status: 401 });
  }

  const { data: membership, error: membershipError } = await userSupabase.from("organization_members")
    .select("organization_id, role")
    .eq("organization_id", parsed.data.organizationId)
    .eq("user_id", userId)
    .in("role", ["owner", "admin"])
    .maybeSingle();
  if (membershipError || !membership) return Response.json({ error: "Workspace billing permission is required." }, { status: 403 });

  const serviceSupabase = createSupabaseAdminClient();
  const paymentConfig = getNotchPayConfig();
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  const appSecret = process.env.APP_SECRET;
  if (!serviceSupabase || !paymentConfig || !appUrl || !appSecret) {
    return Response.json({ error: "Checkout is not configured yet." }, { status: 503 });
  }
  let callbackUrl: string;
  try {
    const base = new URL(appUrl);
    if (process.env.NODE_ENV === "production" && base.protocol !== "https:") throw new Error("HTTPS required");
    const callback = new URL("/billing/return", base);
    callback.searchParams.set("locale", parsed.data.locale);
    callbackUrl = callback.toString();
  } catch {
    return Response.json({ error: "A valid secure application URL is required." }, { status: 503 });
  }

  const rateKey = createHmac("sha256", appSecret).update(`billing-checkout:${userId}`).digest("hex");
  const { data: allowed, error: limitError } = await serviceSupabase.rpc("consume_public_request_limit", {
    p_key_digest: rateKey, p_limit: 10, p_window_seconds: 900,
  });
  if (limitError) {
    console.error("billing_checkout_rate_limit_failed", { code: limitError.code });
    return Response.json({ error: "Checkout is temporarily unavailable." }, { status: 503 });
  }
  if (!allowed) return Response.json({ error: "Too many checkout attempts. Please wait and try again." }, { status: 429 });

  const requestedReference = createPaymentReference();
  const { data: intent, error: intentError } = await serviceSupabase.rpc("create_notchpay_payment_intent", {
    p_organization_id: parsed.data.organizationId,
    p_plan_id: parsed.data.planId,
    p_reference: requestedReference,
  });
  if (intentError || !intent || typeof intent !== "object") {
    console.error("billing_payment_intent_failed", { code: intentError?.code });
    return Response.json({ error: "That plan is unavailable for checkout." }, { status: 400 });
  }
  const intentData = intent as Record<string, unknown>;
  const reference = typeof intentData.reference === "string" ? intentData.reference : "";
  if (!/^cyfer_[0-9a-f-]{36}$/.test(reference)) return Response.json({ error: "The checkout reference is invalid." }, { status: 500 });
  if (intentData.checkout_pending === true) {
    return Response.json({ error: parsed.data.locale === "fr" ? "Un paiement pour ce produit est déjà en attente. Vérifiez ou terminez ce paiement avant d’en démarrer un autre." : "A payment for this product is already pending. Verify or complete it before starting another." }, { status: 409 });
  }
  if (intentData.plan_change_blocked === true) {
    return Response.json({ error: parsed.data.locale === "fr" ? "Vous pourrez changer de forfait à la date de renouvellement. Votre offre actuelle reste active jusqu’à cette date." : "You can change plans at renewal. Your current plan stays active until then." }, { status: 409 });
  }
  const amountMinor = Number(intentData.amount_minor);
  const productId = typeof intentData.product_id === "string" ? intentData.product_id : "CYFER";
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 1 || intentData.currency !== "XAF") {
    await serviceSupabase.rpc("fail_notchpay_payment_intent", { p_reference: reference });
    console.error("billing_payment_intent_invalid", { reference });
    return Response.json({ error: "The selected plan has invalid billing details." }, { status: 500 });
  }
  if (typeof intentData.checkout_url === "string") {
    if (!isSafeNotchPayCheckoutUrl(intentData.checkout_url)) return Response.json({ error: "The stored checkout link is invalid." }, { status: 500 });
    return Response.json({ checkoutUrl: intentData.checkout_url, reference }, { status: 200 });
  }

  try {
    const checkout = await createNotchPayCheckout({
      amountMinor,
      currency: "XAF",
      email: emailClaim,
      reference,
      description: `${productId} subscription`,
      callbackUrl,
    });
    const { error: attachError } = await serviceSupabase.rpc("attach_notchpay_checkout", {
      p_reference: reference,
      p_provider_transaction_id: checkout.transaction.id ?? null,
      p_checkout_url: checkout.authorizationUrl,
    });
    if (attachError) console.error("billing_checkout_attach_failed", { code: attachError.code, reference });
    return Response.json({ checkoutUrl: checkout.authorizationUrl, reference }, { status: 201 });
  } catch (error) {
    await serviceSupabase.rpc("fail_notchpay_payment_intent", { p_reference: reference });
    console.error("billing_provider_checkout_failed", { message: error instanceof Error ? error.message : "unknown" });
    return Response.json({ error: "The payment provider could not start checkout. Please try again." }, { status: 502 });
  }
}
