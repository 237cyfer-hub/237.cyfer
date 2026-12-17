"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createInviteToken, hashInviteToken } from "@/lib/team/invite-token";
import { acceptInviteSchema, inviteMemberSchema, teamMutationSchema, type TeamActionState } from "@/lib/team/validation";
import { sendTransactionalEmail } from "@/lib/email/send";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseConfig } from "@/lib/supabase/config";

function localeOf(value: FormDataEntryValue | null): "en" | "fr" {
  return value === "fr" ? "fr" : "en";
}

function teamMessage(locale: "en" | "fr", en: string, fr: string) {
  return locale === "fr" ? fr : en;
}

async function signedInUser() {
  if (!getSupabaseConfig()) return null;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (error || typeof userId !== "string") return null;
  return { supabase, userId };
}

function inviteBaseUrl() {
  const configured = process.env.NEXT_PUBLIC_APP_URL;
  if (!configured) return null;
  try {
    const url = new URL(configured);
    if (!url.username && !url.password && (url.protocol === "https:" || (url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname)))) return url;
  } catch { /* malformed public URL */ }
  return null;
}

export async function inviteOrganizationMemberAction(_previous: TeamActionState | undefined, formData: FormData): Promise<TeamActionState> {
  const locale = localeOf(formData.get("locale"));
  const parsed = inviteMemberSchema.safeParse({ organizationId: formData.get("organizationId"), email: formData.get("email") });
  if (!parsed.success) return { message: teamMessage(locale, "Enter a valid work email.", "Saisissez une adresse e-mail valide.") };
  const session = await signedInUser();
  if (!session) return { message: teamMessage(locale, "Sign in again to manage your team.", "Reconnectez-vous pour gérer votre équipe.") };
  const { data: organization } = await session.supabase.from("organizations").select("name").eq("id", parsed.data.organizationId).maybeSingle();
  if (!organization?.name) return { message: teamMessage(locale, "Workspace not found or access denied.", "Espace introuvable ou accès refusé.") };

  const { token, tokenHash } = createInviteToken();
  const { data, error } = await session.supabase.rpc("create_organization_invite", {
    p_organization_id: parsed.data.organizationId,
    p_email: parsed.data.email.toLowerCase(),
    p_token_hash: tokenHash,
  });
  if (error) {
    console.error("organization_invite_create_failed", { code: error.code });
    const detail = error.message.toLowerCase();
    if (detail.includes("seat limit")) return { message: teamMessage(locale, "Your current plan has no free seats. Upgrade or remove a teammate first.", "Votre offre n’a plus de place disponible. Changez d’offre ou retirez un membre.") };
    if (detail.includes("invitation already pending")) return { message: teamMessage(locale, "An invitation is already pending for that address. Revoke it before sending another.", "Une invitation est déjà en attente pour cette adresse. Retirez-la avant d’en envoyer une autre.") };
    if (error.code === "42501") return { message: teamMessage(locale, "Only workspace owners and admins can invite people.", "Seuls les propriétaires et administrateurs peuvent inviter des personnes.") };
    if (error.code === "23505") return { message: teamMessage(locale, "That person already belongs to this workspace.", "Cette personne appartient déjà à cet espace.") };
    return { message: teamMessage(locale, "We could not create the invitation. Check the database migration and try again.", "Impossible de créer l’invitation. Vérifiez la migration de base de données et réessayez.") };
  }

  const row = Array.isArray(data) ? data[0] as { invitation_id?: string } | undefined : undefined;
  const invitationId = row?.invitation_id;
  const baseUrl = inviteBaseUrl();
  let emailSent = false;
  if (invitationId && baseUrl) {
    const link = new URL("/invite/accept", baseUrl);
    link.searchParams.set("token", token);
    link.searchParams.set("locale", locale);
    const organizationName = organization.name;
    const email = locale === "fr" ? {
      subject: `CYFER · invitation à rejoindre ${organizationName}`,
      text: [`Bonjour,`, "", `${organizationName} vous invite à rejoindre son espace CYFER en tant que membre.`,
        "Connectez-vous ou créez un compte avec cette adresse e-mail, puis acceptez l’invitation. Le lien expire dans 7 jours.", "",
        `Accepter l’invitation : ${link.toString()}`,
        "Si vous ne vous attendiez pas à cette invitation, ignorez ce message."].join("\n"),
    } : {
      subject: `CYFER · invitation to join ${organizationName}`,
      text: [`Hello,`, "", `${organizationName} invited you to join its CYFER workspace as a team member.`,
        "Sign in or create an account with this email address, then accept the invitation. This link expires in 7 days.", "",
        `Accept the invitation: ${link.toString()}`,
        "If you did not expect this invitation, you can ignore this email."].join("\n"),
    };
    emailSent = await sendTransactionalEmail({ to: parsed.data.email.toLowerCase(), ...email });
  }
  if (!emailSent && invitationId) await session.supabase.rpc("revoke_organization_invite", { p_organization_id: parsed.data.organizationId, p_invitation_id: invitationId });
  if (!emailSent) return { message: teamMessage(locale, "Invitation email could not be sent. Confirm Resend and the public HTTPS URL, then try again.", "L’e-mail d’invitation n’a pas pu être envoyé. Vérifiez Resend et l’URL HTTPS publique, puis réessayez.") };
  revalidatePath("/dashboard");
  revalidatePath("/fr/dashboard");
  return { message: teamMessage(locale, "Invitation sent. It expires in 7 days.", "Invitation envoyée. Elle expire dans 7 jours.") };
}

export async function mutateOrganizationTeamAction(_previous: TeamActionState | undefined, formData: FormData): Promise<TeamActionState> {
  const locale = localeOf(formData.get("locale"));
  const parsed = teamMutationSchema.safeParse({
    organizationId: formData.get("organizationId"), intent: formData.get("intent"), targetId: formData.get("targetId"),
  });
  if (!parsed.success) return { message: teamMessage(locale, "That team change is invalid.", "Cette modification de l’équipe est invalide.") };
  const session = await signedInUser();
  if (!session) return { message: teamMessage(locale, "Sign in again to manage your team.", "Reconnectez-vous pour gérer votre équipe.") };
  const result = parsed.data.intent === "remove_member"
    ? await session.supabase.rpc("remove_organization_member", { p_organization_id: parsed.data.organizationId, p_user_id: parsed.data.targetId })
    : await session.supabase.rpc("revoke_organization_invite", { p_organization_id: parsed.data.organizationId, p_invitation_id: parsed.data.targetId });
  if (result.error) {
    console.error("organization_team_change_failed", { code: result.error.code });
    return { message: teamMessage(locale, "We could not update team access. Check your permissions and try again.", "Impossible de modifier l’accès. Vérifiez vos permissions et réessayez.") };
  }
  if (parsed.data.intent === "revoke_invite" && result.data === false) return { message: teamMessage(locale, "That invitation has already been accepted or removed.", "Cette invitation a déjà été acceptée ou retirée.") };
  revalidatePath("/dashboard");
  revalidatePath("/fr/dashboard");
  return { message: teamMessage(locale, "Team access updated.", "Accès de l’équipe mis à jour.") };
}

export async function acceptOrganizationInviteAction(_previous: TeamActionState | undefined, formData: FormData): Promise<TeamActionState> {
  const parsed = acceptInviteSchema.safeParse({ token: formData.get("token"), locale: formData.get("locale") });
  const locale = parsed.success ? parsed.data.locale : localeOf(formData.get("locale"));
  if (!parsed.success) return { message: teamMessage(locale, "This invitation link is invalid.", "Ce lien d’invitation est invalide.") };
  const session = await signedInUser();
  if (!session) return { message: teamMessage(locale, "Sign in with the invited email address to accept this invitation.", "Connectez-vous avec l’adresse invitée pour accepter cette invitation.") };
  const { data, error } = await session.supabase.rpc("accept_organization_invite", { p_token_hash: hashInviteToken(parsed.data.token) });
  if (error) {
    console.error("organization_invite_accept_failed", { code: error.code });
    const detail = error.message.toLowerCase();
    if (detail.includes("email does not match")) return { message: teamMessage(locale, "Sign in with the exact email address that received the invitation.", "Connectez-vous avec l’adresse e-mail qui a reçu l’invitation.") };
    if (error.code === "P0002") return { message: teamMessage(locale, "This invitation has expired or was already used. Ask an admin to send a new one.", "Cette invitation a expiré ou a déjà été utilisée. Demandez une nouvelle invitation à un administrateur.") };
    return { message: teamMessage(locale, "We could not accept this invitation. Check your email confirmation and try again.", "Impossible d’accepter cette invitation. Confirmez votre adresse e-mail et réessayez.") };
  }
  const accepted = Array.isArray(data) ? data[0] as { locale?: string } | undefined : undefined;
  redirect(accepted?.locale === "fr" ? "/fr/dashboard" : "/dashboard");
}
