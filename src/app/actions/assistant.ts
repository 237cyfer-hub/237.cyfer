"use server";

import { revalidatePath } from "next/cache";
import { getAssistantOrganizationContext } from "@/lib/assistant-access";
import { parseAssistantSettings } from "@/lib/assistant-validation";
import type { BusinessDeskActionState } from "@/app/actions/business-desk";

function localized(fr: boolean, en: string, french: string): BusinessDeskActionState {
  return { message: fr ? french : en };
}

function revalidateAssistantWorkspace(fr: boolean) {
  revalidatePath("/assistant/app");
  revalidatePath("/fr/assistant/app");
  if (fr) revalidatePath("/fr/dashboard");
  else revalidatePath("/dashboard");
}

export async function saveAssistantAction(_previous: BusinessDeskActionState | undefined, formData: FormData): Promise<BusinessDeskActionState> {
  const fr = formData.get("locale") === "fr";
  const settings = parseAssistantSettings(formData);
  if (!settings) return localized(fr, "Check the assistant settings. Publishing requires instructions and at least one allowed website domain.", "Vérifiez les paramètres. La publication exige des instructions et au moins un domaine web autorisé.");
  const context = await getAssistantOrganizationContext(settings.organizationId, true);
  if (!context) return localized(fr, "An active AI Assistant plan and workspace administrator access are required.", "Un forfait AI Assistant actif et un accès administrateur sont requis.");

  if (!settings.assistantId) {
    const { data: subscription, error: subscriptionError } = await context.supabase.from("subscriptions").select("plan_id")
      .eq("organization_id", settings.organizationId).eq("product_id", "assistant").in("status", ["active", "trialing"]).maybeSingle();
    if (subscriptionError || !subscription) return localized(fr, "An active AI Assistant plan is required.", "Un forfait AI Assistant actif est requis.");
    const [{ data: plan, error: planError }, { count, error: countError }] = await Promise.all([
      context.supabase.from("plans").select("limits").eq("id", subscription.plan_id).maybeSingle(),
      context.supabase.from("assistants").select("id", { count: "exact", head: true }).eq("organization_id", settings.organizationId),
    ]);
    const projectLimit = Number((plan?.limits as Record<string, unknown> | null)?.projects ?? 0);
    if (planError || countError || projectLimit < 1 || Number(count ?? 0) >= projectLimit) return localized(fr, "Your plan has reached its assistant limit. Upgrade the plan or remove an assistant.", "Votre forfait a atteint sa limite d’assistants. Changez de forfait ou supprimez un assistant.");
  }

  if (settings.status === "published") {
    let query = context.supabase.from("assistant_documents").select("id", { count: "exact", head: true })
      .eq("assistant_id", settings.assistantId ?? "00000000-0000-0000-0000-000000000000").eq("organization_id", settings.organizationId).eq("status", "ready");
    if (!settings.assistantId) query = query.eq("id", "00000000-0000-0000-0000-000000000000");
    const { count, error } = await query;
    if (error || !count) return localized(fr, "Upload at least one processed knowledge document before publishing.", "Ajoutez au moins un document de connaissances traité avant la publication.");
  }

  const values = {
    name: settings.name,
    personality: settings.personality,
    instructions: settings.instructions,
    timezone: settings.timezone,
    opening_hours: settings.openingHours,
    allowed_domains: settings.allowedDomains,
    capture_leads: settings.captureLeads,
    status: settings.status,
  };
  const result = settings.assistantId
    ? await context.supabase.from("assistants").update(values).eq("id", settings.assistantId).eq("organization_id", settings.organizationId).select("id").maybeSingle()
    : await context.supabase.from("assistants").insert({ ...values, organization_id: settings.organizationId, created_by: context.userId }).select("id").maybeSingle();
  if (result.error || !result.data) {
    console.error("assistant_settings_save_failed", { code: result.error?.code });
    return localized(fr, "Could not save the assistant settings.", "Impossible d’enregistrer les paramètres de l’assistant.");
  }
  revalidateAssistantWorkspace(fr);
  return localized(fr, "Assistant settings saved.", "Paramètres de l’assistant enregistrés.");
}

export async function replyToAssistantConversationAction(_previous: BusinessDeskActionState | undefined, formData: FormData): Promise<BusinessDeskActionState> {
  const fr = formData.get("locale") === "fr";
  const organizationId = String(formData.get("organizationId") ?? "");
  const conversationId = String(formData.get("conversationId") ?? "");
  const content = String(formData.get("content") ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(organizationId) || !/^[0-9a-f-]{36}$/i.test(conversationId) || content.length < 1 || content.length > 2000) {
    return localized(fr, "Enter a valid reply.", "Saisissez une réponse valide.");
  }
  const context = await getAssistantOrganizationContext(organizationId, true);
  if (!context) return localized(fr, "An active AI Assistant plan and administrator access are required.", "Un forfait AI Assistant actif et un accès administrateur sont requis.");
  const { error } = await context.supabase.rpc("assistant_record_human_reply", { p_organization_id: organizationId, p_conversation_id: conversationId, p_content: content });
  if (error) {
    console.error("assistant_human_reply_failed", { code: error.code });
    return localized(fr, "Could not send the reply. Check that the conversation is still open.", "Impossible d’envoyer la réponse. Vérifiez que la conversation est encore ouverte.");
  }
  revalidateAssistantWorkspace(fr);
  return localized(fr, "Reply sent to the conversation.", "Réponse envoyée dans la conversation.");
}

export async function closeAssistantConversationAction(_previous: BusinessDeskActionState | undefined, formData: FormData): Promise<BusinessDeskActionState> {
  const fr = formData.get("locale") === "fr";
  const organizationId = String(formData.get("organizationId") ?? "");
  const conversationId = String(formData.get("conversationId") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(organizationId) || !/^[0-9a-f-]{36}$/i.test(conversationId)) return localized(fr, "Invalid conversation.", "Conversation invalide.");
  const context = await getAssistantOrganizationContext(organizationId, true);
  if (!context) return localized(fr, "An active AI Assistant plan and administrator access are required.", "Un forfait AI Assistant actif et un accès administrateur sont requis.");
  const { error } = await context.supabase.rpc("assistant_close_conversation", { p_organization_id: organizationId, p_conversation_id: conversationId });
  if (error) {
    console.error("assistant_conversation_close_failed", { code: error.code });
    return localized(fr, "Could not close the conversation.", "Impossible de clôturer la conversation.");
  }
  revalidateAssistantWorkspace(fr);
  return localized(fr, "Conversation closed.", "Conversation clôturée.");
}
