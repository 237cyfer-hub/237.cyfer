"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const inputSchema = z.object({
  subscriptionId: z.string().uuid(),
  cancelAtPeriodEnd: z.enum(["true", "false"]),
  locale: z.enum(["en", "fr"]),
});

export type SubscriptionActionState = { message?: string; success?: boolean };

export async function setSubscriptionRenewalAction(_previous: SubscriptionActionState | undefined, formData: FormData): Promise<SubscriptionActionState> {
  const parsed = inputSchema.safeParse({
    subscriptionId: formData.get("subscriptionId"),
    cancelAtPeriodEnd: formData.get("cancelAtPeriodEnd"),
    locale: formData.get("locale") === "fr" ? "fr" : "en",
  });
  if (!parsed.success) return { message: "Invalid subscription action." };
  const fr = parsed.data.locale === "fr";
  if (!getSupabaseConfig()) return { message: fr ? "La facturation n’est pas encore configurée." : "Billing is not configured yet." };
  const supabase = await createSupabaseServerClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || typeof claims?.claims?.sub !== "string") return { message: fr ? "Reconnectez-vous pour modifier le renouvellement." : "Sign in again to change renewal." };

  const { error } = await supabase.rpc("customer_set_subscription_cancel_at_period_end", {
    p_subscription_id: parsed.data.subscriptionId,
    p_cancel: parsed.data.cancelAtPeriodEnd === "true",
  });
  if (error) {
    console.error("subscription_renewal_update_failed", { code: error.code });
    if (error.code === "42501") return { message: fr ? "Seul un administrateur de l’espace peut gérer la facturation." : "Only a workspace administrator can manage billing." };
    if (error.code === "P0001") return { message: fr ? "Vérifiez le paiement en attente avant de modifier le renouvellement." : "Verify the pending payment before changing renewal." };
    return { message: fr ? "Impossible de modifier le renouvellement. Vérifiez l’état de l’abonnement." : "Could not change renewal. Check the subscription status." };
  }
  revalidatePath("/dashboard");
  revalidatePath("/fr/dashboard");
  return { message: parsed.data.cancelAtPeriodEnd === "true"
    ? (fr ? "Le renouvellement est arrêté à la date de fin payée." : "Renewal is set to stop at the paid-through date.")
    : (fr ? "Le renouvellement manuel est réactivé." : "Manual renewal is re-enabled."), success: true };
}
