"use server";

import { revalidatePath } from "next/cache";
import { getMarketingOrganizationContext } from "@/lib/marketing/access";
import { marketingBrandSchema, marketingCalendarSchema } from "@/lib/marketing/validation";

export type MarketingActionState = { message?: string; success?: boolean };
function paths(locale: "en" | "fr") { revalidatePath("/marketing-ai/app"); revalidatePath("/fr/marketing-ai/app"); revalidatePath(locale === "fr" ? "/fr/dashboard" : "/dashboard"); }

export async function saveMarketingBrandAction(_previous: MarketingActionState | undefined, formData: FormData): Promise<MarketingActionState> {
  const locale = formData.get("locale") === "fr" ? "fr" : "en";
  const parsed = marketingBrandSchema.safeParse({
    organizationId: formData.get("organizationId"), brandName: formData.get("brandName"), voice: formData.get("voice"),
    audience: formData.get("audience"), offer: formData.get("offer"), callToAction: formData.get("callToAction"), defaultLanguage: formData.get("defaultLanguage"),
  });
  if (!parsed.success) return { message: locale === "fr" ? "Vérifiez la voix de marque et le public cible." : "Check the brand voice and target audience." };
  const context = await getMarketingOrganizationContext(parsed.data.organizationId, true);
  if (!context) return { message: locale === "fr" ? "Un accès administrateur à Marketing AI est requis." : "Marketing AI administrator access is required." };
  const { error } = await context.supabase.rpc("save_marketing_brand_profile", {
    p_organization_id: parsed.data.organizationId, p_brand_name: parsed.data.brandName, p_voice: parsed.data.voice,
    p_audience: parsed.data.audience, p_offer: parsed.data.offer, p_call_to_action: parsed.data.callToAction,
    p_default_language: parsed.data.defaultLanguage,
  });
  if (error) {
    console.error("marketing_brand_profile_save_failed", { code: error.code });
    return { message: locale === "fr" ? "Impossible d’enregistrer la marque." : "Could not save the brand profile." };
  }
  paths(locale);
  return { message: locale === "fr" ? "Voix de marque enregistrée." : "Brand voice saved.", success: true };
}

export async function saveMarketingCalendarAction(_previous: MarketingActionState | undefined, formData: FormData): Promise<MarketingActionState> {
  const locale = formData.get("locale") === "fr" ? "fr" : "en";
  const parsed = marketingCalendarSchema.safeParse({
    organizationId: formData.get("organizationId"), draftId: formData.get("draftId") || undefined,
    itemId: formData.get("itemId") || undefined, title: formData.get("title"), channel: formData.get("channel"),
    scheduledAt: formData.get("scheduledAt"), status: formData.get("status"),
  });
  if (!parsed.success) return { message: locale === "fr" ? "Vérifiez la date, le canal et le titre." : "Check the date, channel and title." };
  const context = await getMarketingOrganizationContext(parsed.data.organizationId);
  if (!context) return { message: locale === "fr" ? "Un forfait Marketing AI actif est requis." : "An active Marketing AI subscription is required." };
  const { error } = await context.supabase.rpc("save_marketing_calendar_item", {
    p_organization_id: parsed.data.organizationId, p_item_id: parsed.data.itemId ?? null, p_draft_id: parsed.data.draftId ?? null,
    p_title: parsed.data.title, p_channel: parsed.data.channel, p_scheduled_at: parsed.data.scheduledAt, p_status: parsed.data.status,
  });
  if (error) {
    console.error("marketing_calendar_save_failed", { code: error.code });
    return { message: locale === "fr" ? "Impossible d’enregistrer cet élément. Vérifiez que la date est dans les 365 prochains jours." : "Could not save this item. Confirm its date is within the next 365 days." };
  }
  paths(locale);
  return { message: locale === "fr" ? "Calendrier mis à jour." : "Calendar updated.", success: true };
}
