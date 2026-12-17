"use server";

import { revalidatePath } from "next/cache";
import { createSupportRequestSchema, updateSupportRequestSchema, type SupportActionState } from "@/lib/support-validation";
import { sendTransactionalEmail } from "@/lib/email/send";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function isFrench(formData: FormData) { return formData.get("locale") === "fr"; }

async function getSignedInUser() {
  if (!getSupabaseConfig()) return null;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (error || typeof userId !== "string") return null;
  const email = data?.claims?.email;
  return { supabase, userId, email: typeof email === "string" ? email : null };
}

export async function createSupportRequestAction(_previous: SupportActionState | undefined, formData: FormData): Promise<SupportActionState> {
  const fr = isFrench(formData);
  const parsed = createSupportRequestSchema.safeParse({
    organizationId: formData.get("organizationId"),
    subject: formData.get("subject"),
    message: formData.get("message"),
  });
  if (!parsed.success) return { message: fr ? "Saisissez un objet et décrivez votre demande." : "Add a subject and describe your request." };
  const user = await getSignedInUser();
  if (!user) return { message: fr ? "Reconnectez-vous avant d’envoyer votre demande." : "Sign in again before submitting a request." };
  const { error } = await user.supabase.rpc("submit_support_request", {
    p_organization_id: parsed.data.organizationId,
    p_subject: parsed.data.subject,
    p_message: parsed.data.message,
  });
  if (error) {
    console.error("support_request_create_failed", { code: error.code });
    if (error.code === "P0001") return { message: fr ? "Limite atteinte : cinq demandes par compte sur 24 heures." : "Limit reached: up to five requests per account every 24 hours." };
    if (error.code === "42501") return { message: fr ? "Vous n’avez pas accès à cet espace." : "You do not have access to this workspace." };
    return { message: fr ? "La demande n’a pas pu être enregistrée. Réessayez." : "Could not save your request. Please try again." };
  }
  revalidatePath(fr ? "/fr/dashboard" : "/dashboard");
  return { message: fr ? "Votre demande a été envoyée." : "Your support request has been submitted.", success: true };
}

function supportResponseResult(value: unknown): { requesterEmail: string | null; subject: string; response: string } | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  if (typeof row.subject !== "string" || typeof row.admin_response !== "string"
    || row.requester_email !== null && typeof row.requester_email !== "string") return null;
  return { requesterEmail: row.requester_email as string | null, subject: row.subject, response: row.admin_response };
}

export async function updateSupportRequestAction(_previous: SupportActionState | undefined, formData: FormData): Promise<SupportActionState> {
  const fr = isFrench(formData);
  const parsed = updateSupportRequestSchema.safeParse({
    requestId: formData.get("requestId"),
    status: formData.get("status"),
    response: formData.get("response"),
  });
  if (!parsed.success) return { message: fr ? "Vérifiez l’état et le texte de la réponse." : "Check the status and response text." };
  const admin = await getSignedInUser();
  if (!admin) return { message: fr ? "Accès Super Administrateur requis." : "Super Administrator access is required." };
  const { data: grant, error: grantError } = await admin.supabase.from("admin_users").select("user_id").eq("user_id", admin.userId).maybeSingle();
  if (grantError || !grant) return { message: fr ? "Accès Super Administrateur requis." : "Super Administrator access is required." };

  const { data, error } = await admin.supabase.rpc("admin_respond_to_support_request", {
    p_request_id: parsed.data.requestId,
    p_status: parsed.data.status,
    p_response: parsed.data.response,
  });
  if (error) {
    console.error("support_request_update_failed", { code: error.code });
    return { message: fr ? "La demande n’a pas pu être mise à jour." : "Could not update the support request." };
  }
  const result = supportResponseResult(data);
  if (!result) return { message: fr ? "La demande a été mise à jour, mais son résultat ne peut pas être confirmé." : "The ticket may have been updated, but its result could not be confirmed." };

  let emailSent = true;
  if (parsed.data.response) {
    emailSent = result.requesterEmail
      ? await sendTransactionalEmail({
        to: result.requesterEmail,
        subject: `${fr ? "Réponse CYFER à votre demande" : "CYFER support replied"}: ${result.subject}`,
        text: `${fr ? "Bonjour,\n\nNotre équipe a répondu à votre demande d’assistance :" : "Hello,\n\nOur team replied to your support request:"}\n\n${result.response}\n\n${fr ? "Consultez votre espace CYFER :" : "View your CYFER workspace:"}\n${new URL(fr ? "/fr/dashboard" : "/dashboard", process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").toString()}`,
      })
      : false;
  }
  revalidatePath("/admin");
  revalidatePath("/fr/admin");
  revalidatePath("/dashboard");
  revalidatePath("/fr/dashboard");
  if (!parsed.data.response) return { message: fr ? "État de la demande mis à jour." : "Ticket status updated.", success: true };
  return emailSent
    ? { message: fr ? "Réponse enregistrée et envoyée par e-mail." : "Reply saved and emailed to the customer.", success: true }
    : { message: fr ? "Réponse enregistrée dans l’espace client. L’e-mail n’a pas été envoyé." : "Reply saved in the customer workspace. Email delivery failed or is not configured.", success: true };
}
