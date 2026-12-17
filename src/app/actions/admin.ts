"use server";

import { adminPlanSchema, adminRefundSchema, organizationStatusSchema, type AdminActionState } from "@/lib/admin-validation";
import { revalidatePath } from "next/cache";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createNotchPayRefund, isNotchPayRefundConfigured, listNotchPayPaymentRefunds, NotchPayRefundRequestError, retrieveNotchPayRefund } from "@/lib/payments/notchpay";
import { verifiedRefundMatches, type NotchPayRefund } from "@/lib/payments/notchpay-refunds-core";

type RefundIntent = {
  id: string;
  payment_id: string;
  provider_payment_id: string;
  provider_refund_id: string | null;
  amount_minor: number | string;
  payment_amount_minor: number | string;
  already_refunded_minor: number | string;
  currency: string;
  status: "pending" | "processing" | "succeeded" | "failed";
  request_started_at: string | null;
};

function isFrench(formData: FormData) { return formData.get("locale") === "fr"; }

async function getAuthorizedAdminClient() {
  if (!getSupabaseConfig()) return null;
  const supabase = await createSupabaseServerClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (claimsError || typeof userId !== "string") return null;
  const { data: grant, error } = await supabase.from("admin_users").select("user_id").eq("user_id", userId).maybeSingle();
  return error || !grant ? null : { supabase, userId };
}

async function settleRefund(supabase: NonNullable<ReturnType<typeof createSupabaseAdminClient>>, intent: RefundIntent, refund: NotchPayRefund) {
  if (!verifiedRefundMatches(
    { amount_minor: intent.amount_minor, currency: intent.currency },
    { provider_reference: intent.provider_payment_id, provider_transaction_id: intent.provider_payment_id },
    refund,
  )) throw new Error("Provider refund does not match the local intent");
  const { error: attachError } = await supabase.rpc("attach_notchpay_refund_id", {
    p_refund_id: intent.id,
    p_provider_refund_id: refund.id,
  });
  if (attachError) throw new Error(`Refund reference could not be attached (${attachError.code})`);
  const { error } = await supabase.rpc("apply_notchpay_verified_refund", {
    p_provider_refund_id: refund.id,
    p_provider_payment_id: refund.paymentId,
    p_amount_minor: refund.amount,
    p_currency: refund.currency,
    p_provider_status: refund.status,
  });
  if (error) throw new Error(`Verified refund could not be settled (${error.code})`);
}

function refundIntent(value: unknown): RefundIntent | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  if (typeof row.id !== "string" || typeof row.payment_id !== "string" || typeof row.provider_payment_id !== "string"
    || typeof row.amount_minor !== "number" && typeof row.amount_minor !== "string" || row.currency !== "XAF"
    || typeof row.payment_amount_minor !== "number" && typeof row.payment_amount_minor !== "string"
    || typeof row.already_refunded_minor !== "number" && typeof row.already_refunded_minor !== "string"
    || !["pending", "processing", "succeeded", "failed"].includes(String(row.status))
    || row.provider_refund_id !== null && typeof row.provider_refund_id !== "string"
    || row.request_started_at !== null && typeof row.request_started_at !== "string") return null;
  return row as unknown as RefundIntent;
}

async function getRefundIntentForReconciliation(supabase: NonNullable<ReturnType<typeof createSupabaseAdminClient>>, refundId: string): Promise<RefundIntent | null> {
  const { data, error } = await supabase.from("payment_refunds")
    .select("id, payment_id, provider_refund_id, amount_minor, currency, status, request_started_at, payments!inner(provider_transaction_id, amount_minor, refund_amount_minor)")
    .eq("id", refundId).maybeSingle();
  if (error || !data) return null;
  const payment = Array.isArray(data.payments) ? data.payments[0] : data.payments;
  if (!payment || typeof payment.provider_transaction_id !== "string") return null;
  return refundIntent({ ...data, provider_payment_id: payment.provider_transaction_id, payment_amount_minor: payment.amount_minor, already_refunded_minor: payment.refund_amount_minor });
}

async function reconcileRefund(supabase: NonNullable<ReturnType<typeof createSupabaseAdminClient>>, intent: RefundIntent) {
  if (intent.status === "succeeded" || intent.status === "failed") return intent.status;
  let providerRefund: NotchPayRefund | null = null;
  if (intent.provider_refund_id) {
    providerRefund = await retrieveNotchPayRefund(intent.provider_refund_id);
  } else {
    const candidates = await listNotchPayPaymentRefunds(intent.provider_payment_id);
    providerRefund = candidates.find(item => item.metadata.cyfer_refund_id === intent.id) ?? null;
    if (!providerRefund) return "pending";
  }
  await settleRefund(supabase, intent, providerRefund);
  return providerRefund.status === "complete" ? "succeeded" : providerRefund.status === "failed" ? "failed" : "pending";
}

export async function updateAdminPlanAction(_previous: AdminActionState | undefined, formData: FormData): Promise<AdminActionState> {
  const fr = isFrench(formData);
  const parsed = adminPlanSchema.safeParse({
    planId: formData.get("planId"),
    amountMajor: formData.get("amountMajor"),
    seats: formData.get("seats"),
    projects: formData.get("projects"),
    monthlyAiTokens: formData.get("monthlyAiTokens"),
    monthlyWorkflowRuns: formData.get("monthlyWorkflowRuns"),
  });
  if (!parsed.success) return { message: fr ? "Vérifiez le prix et les limites du forfait." : "Check the plan price and usage limits." };
  const admin = await getAuthorizedAdminClient();
  if (!admin) return { message: fr ? "Accès Super Administrateur requis." : "Super Administrator access is required." };
  const { supabase } = admin;

  const { data: plan, error: planError } = await supabase.from("plans").select("currency").eq("id", parsed.data.planId).maybeSingle();
  if (planError || !plan) return { message: fr ? "Forfait introuvable ou inaccessible." : "Plan not found or unavailable." };
  if (plan.currency === "XAF" && !Number.isInteger(parsed.data.amountMajor)) return { message: fr ? "Le prix XAF doit être un nombre entier." : "XAF prices must be whole numbers." };
  const amountMinor = Math.round(parsed.data.amountMajor * (plan.currency === "XAF" ? 1 : 100));
  if (!Number.isSafeInteger(amountMinor)) return { message: fr ? "Ce prix est trop élevé." : "That price is too large." };

  const { error } = await supabase.rpc("admin_update_plan", {
    p_plan_id: parsed.data.planId,
    p_amount_minor: amountMinor,
    p_is_active: formData.get("isActive") === "on",
    p_limits: {
      seats: parsed.data.seats,
      projects: parsed.data.projects,
      monthly_ai_tokens: parsed.data.monthlyAiTokens,
      monthly_workflow_runs: parsed.data.monthlyWorkflowRuns,
    },
  });
  if (error) {
    console.error("admin_plan_update_failed", { code: error.code });
    return { message: fr ? "Impossible d’enregistrer le forfait. Réessayez." : "Could not save the plan. Try again." };
  }
  revalidatePath(fr ? "/fr/admin" : "/admin");
  return { message: fr ? "Forfait mis à jour et action enregistrée." : "Plan updated and action recorded.", success: true };
}

export async function updateOrganizationStatusAction(_previous: AdminActionState | undefined, formData: FormData): Promise<AdminActionState> {
  const fr = isFrench(formData);
  const parsed = organizationStatusSchema.safeParse({ organizationId: formData.get("organizationId"), status: formData.get("status") });
  if (!parsed.success) return { message: fr ? "Sélection invalide." : "Invalid selection." };
  const admin = await getAuthorizedAdminClient();
  if (!admin) return { message: fr ? "Accès Super Administrateur requis." : "Super Administrator access is required." };
  const { supabase } = admin;
  const { error } = await supabase.rpc("admin_set_organization_status", {
    p_organization_id: parsed.data.organizationId,
    p_status: parsed.data.status,
  });
  if (error) {
    console.error("admin_organization_status_failed", { code: error.code });
    return { message: fr ? "Impossible de modifier le compte." : "Could not update the account." };
  }
  revalidatePath(fr ? "/fr/admin" : "/admin");
  return { message: fr ? "État du compte mis à jour et action enregistrée." : "Account status updated and action recorded.", success: true };
}

export async function refundNotchPayPaymentAction(_previous: AdminActionState | undefined, formData: FormData): Promise<AdminActionState> {
  const fr = isFrench(formData);
  const parsed = adminRefundSchema.safeParse({
    paymentId: formData.get("paymentId"),
    amountMinor: formData.get("amountMinor"),
    reason: formData.get("reason"),
    requestKey: formData.get("requestKey"),
  });
  if (!parsed.success) return { message: fr ? "Montant, motif ou référence de remboursement invalide." : "Check the refund amount, reason, and request reference." };
  const admin = await getAuthorizedAdminClient();
  if (!admin) return { message: fr ? "Accès Super Administrateur requis." : "Super Administrator access is required." };
  const supabase = createSupabaseAdminClient();
  if (!supabase) return { message: fr ? "La base de données de paiement n’est pas configurée." : "Payment storage is not configured." };
  if (!isNotchPayRefundConfigured()) return { message: fr ? "Configurez les clés API de remboursement Notch Pay côté serveur avant de traiter ce paiement." : "Configure the server-side Notch Pay refund keys before processing this payment." };
  const { data, error } = await supabase.rpc("create_notchpay_refund_intent", {
    p_admin_id: admin.userId,
    p_payment_id: parsed.data.paymentId,
    p_amount_minor: parsed.data.amountMinor,
    p_reason: parsed.data.reason,
    p_request_key: parsed.data.requestKey,
  });
  const intent = refundIntent(data);
  if (error || !intent) {
    console.error("notchpay_refund_intent_failed", { code: error?.code });
    return { message: fr ? "Le remboursement n’a pas pu être préparé. Vérifiez son état avant toute nouvelle demande." : "Could not prepare the refund. Check its status before making another request." };
  }

  if (intent.status === "succeeded") return { message: fr ? "Ce remboursement est déjà confirmé par Notch Pay." : "This refund is already confirmed by Notch Pay.", success: true };
  if (intent.status === "failed") return { message: fr ? "Notch Pay a refusé cette demande de remboursement." : "Notch Pay rejected this refund request." };
  if (intent.request_started_at) {
    try {
      const status = await reconcileRefund(supabase, intent);
      revalidatePath("/admin"); revalidatePath("/fr/admin");
      return { message: status === "succeeded" ? (fr ? "Remboursement vérifié et enregistré." : "Refund verified and recorded.") : status === "failed" ? (fr ? "Notch Pay a refusé le remboursement." : "Notch Pay rejected the refund.") : (fr ? "Remboursement toujours en attente. Son statut a été vérifié sans renvoyer la demande." : "Refund is still pending. Its status was checked without resubmitting the request."), success: status === "succeeded" };
    } catch (cause) {
      console.error("notchpay_refund_reconciliation_failed", { message: cause instanceof Error ? cause.message : "unknown" });
      return { message: fr ? "Le statut reste indéterminé. Réessayez la vérification; la demande ne sera pas renvoyée." : "The refund status is still uncertain. Retry status reconciliation; the refund will not be resubmitted." };
    }
  }

  const { data: claimed, error: claimError } = await supabase.rpc("claim_notchpay_refund_request", { p_refund_id: intent.id });
  if (claimError || claimed !== true) return { message: fr ? "Une autre vérification est déjà en cours; actualisez le tableau de bord." : "Another request is already in progress; refresh the dashboard." };
  try {
    const providerRefund = await createNotchPayRefund({
      payment: intent.provider_payment_id,
      amountMinor: parsed.data.amountMinor === Number(intent.payment_amount_minor) && Number(intent.already_refunded_minor) === 0
        ? undefined : parsed.data.amountMinor,
      reason: parsed.data.reason,
      refundId: intent.id,
      paymentId: intent.payment_id,
    });
    await settleRefund(supabase, intent, providerRefund);
    revalidatePath("/admin"); revalidatePath("/fr/admin");
    const complete = providerRefund.status === "complete";
    return { message: complete ? (fr ? "Remboursement vérifié et enregistré." : "Refund verified and recorded.") : (fr ? `Remboursement Notch Pay : ${providerRefund.status}.` : `Notch Pay refund status: ${providerRefund.status}.`), success: complete };
  } catch (cause) {
    if (cause instanceof NotchPayRefundRequestError && cause.definitive) {
      const { error: failError } = await supabase.rpc("fail_notchpay_refund_intent", { p_refund_id: intent.id, p_error_code: cause.message.slice(0, 80) });
      if (failError) {
        console.error("notchpay_refund_rejection_record_failed", { code: failError.code });
        return { message: fr ? "Notch Pay a refusé la demande, mais son état local n’a pas été mis à jour. Vérifiez le dossier de remboursement avant toute nouvelle action." : "Notch Pay rejected the request, but CYFER could not record that result. Reconcile this refund before taking another action." };
      }
      revalidatePath("/admin"); revalidatePath("/fr/admin");
      return { message: fr ? "Notch Pay a refusé la demande. Aucun remboursement n’a été confirmé." : "Notch Pay rejected the request. No refund was recorded as complete." };
    }
    console.error("notchpay_refund_request_uncertain", { message: cause instanceof Error ? cause.message : "unknown" });
    return { message: fr ? "Demande envoyée ou statut incertain. Vérifiez le statut; aucune seconde demande ne sera envoyée automatiquement." : "Request sent or status uncertain. Reconcile its status; CYFER will not automatically submit a second request." };
  }
}

export async function reconcileNotchPayRefundAction(_previous: AdminActionState | undefined, formData: FormData): Promise<AdminActionState> {
  const fr = isFrench(formData);
  const refundId = formData.get("refundId");
  if (typeof refundId !== "string" || !/^[0-9a-f-]{36}$/i.test(refundId)) return { message: fr ? "Référence de remboursement invalide." : "Invalid refund reference." };
  if (!await getAuthorizedAdminClient()) return { message: fr ? "Accès Super Administrateur requis." : "Super Administrator access is required." };
  const supabase = createSupabaseAdminClient();
  if (!supabase) return { message: fr ? "La base de données de paiement n’est pas configurée." : "Payment storage is not configured." };
  const intent = await getRefundIntentForReconciliation(supabase, refundId);
  if (!intent) return { message: fr ? "Demande de remboursement introuvable." : "Refund request not found." };
  try {
    const status = await reconcileRefund(supabase, intent);
    revalidatePath("/admin"); revalidatePath("/fr/admin");
    return { message: status === "succeeded" ? (fr ? "Remboursement vérifié et enregistré." : "Refund verified and recorded.") : status === "failed" ? (fr ? "Remboursement refusé par Notch Pay." : "Notch Pay rejected the refund.") : (fr ? "Aucun nouveau statut confirmé; la demande n’a pas été renvoyée." : "No new status was confirmed; the refund was not resubmitted."), success: status === "succeeded" };
  } catch (cause) {
    console.error("notchpay_refund_reconciliation_failed", { message: cause instanceof Error ? cause.message : "unknown" });
    return { message: fr ? "La vérification a échoué. La demande reste inchangée." : "Reconciliation failed. The refund request remains unchanged." };
  }
}
