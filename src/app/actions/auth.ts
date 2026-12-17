"use server";

import { redirect } from "next/navigation";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { emailSchema, inviteTokenSchema, passwordResetSchema, signInSchema, signUpSchema, type AuthActionState } from "@/lib/auth-validation";

function localeFrom(formData: FormData) {
  return formData.get("locale") === "fr" ? "fr" : "en";
}

function message(locale: string, english: string, french: string) {
  return locale === "fr" ? french : english;
}

function baseUrl() {
  return process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
}

function inviteFrom(formData: FormData) {
  const value = formData.get("inviteToken");
  if (value === null || value === "") return { token: null, valid: true };
  const parsed = inviteTokenSchema.safeParse(value);
  return parsed.success ? { token: parsed.data, valid: true } : { token: null, valid: false };
}

function invitePath(token: string, locale: "en" | "fr") {
  return `/invite/accept?token=${token}&locale=${locale}`;
}

export async function signUpAction(_previous: AuthActionState | undefined, formData: FormData): Promise<AuthActionState> {
  const locale = localeFrom(formData);
  const invite = inviteFrom(formData);
  if (!invite.valid) return { message: message(locale, "This invitation link is invalid. Open the original email and try again.", "Ce lien d’invitation est invalide. Ouvrez l’e-mail d’origine et réessayez.") };
  const parsed = signUpSchema.safeParse({
    fullName: formData.get("fullName"),
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { errors: parsed.error.flatten().fieldErrors };
  if (!getSupabaseConfig()) return { message: message(locale, "Account setup is not connected yet. Please try again after setup is complete.", "La création de compte n’est pas encore connectée. Réessayez lorsque la configuration sera terminée.") };

  const supabase = await createSupabaseServerClient();
  const postAuthPath = invite.token ? invitePath(invite.token, locale) : (locale === "fr" ? "/fr/onboarding" : "/onboarding");
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email.toLowerCase(),
    password: parsed.data.password,
    options: {
      data: { full_name: parsed.data.fullName, locale },
      emailRedirectTo: new URL(`/auth/callback?next=${encodeURIComponent(postAuthPath)}`, baseUrl()).toString(),
    },
  });
  if (error) return { message: message(locale, "We could not create the account with those details. Check them and try again.", "Nous n’avons pas pu créer le compte. Vérifiez les informations et réessayez.") };
  if (data.session) redirect(postAuthPath);
  return { message: message(locale, "Account created. Check your email for the confirmation link.", "Compte créé. Consultez votre boîte e-mail pour confirmer votre adresse.") };
}

export async function signInAction(_previous: AuthActionState | undefined, formData: FormData): Promise<AuthActionState> {
  const locale = localeFrom(formData);
  const invite = inviteFrom(formData);
  if (!invite.valid) return { message: message(locale, "This invitation link is invalid. Open the original email and try again.", "Ce lien d’invitation est invalide. Ouvrez l’e-mail d’origine et réessayez.") };
  const parsed = signInSchema.safeParse({ email: formData.get("email"), password: formData.get("password") });
  if (!parsed.success) return { errors: parsed.error.flatten().fieldErrors };
  if (!getSupabaseConfig()) return { message: message(locale, "Account setup is not connected yet. Please try again after setup is complete.", "La connexion n’est pas encore disponible. Réessayez lorsque la configuration sera terminée.") };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword({ email: parsed.data.email.toLowerCase(), password: parsed.data.password });
  if (error) return { message: message(locale, "Email or password is incorrect, or the email has not been confirmed.", "L’adresse e-mail ou le mot de passe est incorrect, ou l’adresse n’a pas été confirmée.") };
  redirect(invite.token ? invitePath(invite.token, locale) : (locale === "fr" ? "/fr/dashboard" : "/dashboard"));
}

export async function requestPasswordResetAction(_previous: AuthActionState | undefined, formData: FormData): Promise<AuthActionState> {
  const locale = localeFrom(formData);
  const invite = inviteFrom(formData);
  if (!invite.valid) return { message: message(locale, "This invitation link is invalid. Open the original email and try again.", "Ce lien d’invitation est invalide. Ouvrez l’e-mail d’origine et réessayez.") };
  const parsed = emailSchema.safeParse(formData.get("email"));
  if (!parsed.success) return { errors: { email: parsed.error.issues.map(issue => issue.message) } };
  if (!getSupabaseConfig()) return { message: message(locale, "Password recovery is not connected yet. Please try again after setup is complete.", "La récupération du mot de passe n’est pas encore connectée. Réessayez après la configuration.") };

  const supabase = await createSupabaseServerClient();
  const resetPath = (locale === "fr" ? "/fr/reset-password" : "/reset-password") + (invite.token ? `?invite=${invite.token}` : "");
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.toLowerCase(), {
    redirectTo: new URL(`/auth/callback?next=${encodeURIComponent(resetPath)}`, baseUrl()).toString(),
  });
  if (error) console.error("password_reset_request_failed", { code: error.status });
  return { message: message(locale, "If an account matches that address, a password reset link will arrive by email.", "Si un compte correspond à cette adresse, un lien de réinitialisation sera envoyé par e-mail.") };
}

export async function updatePasswordAction(_previous: AuthActionState | undefined, formData: FormData): Promise<AuthActionState> {
  const locale = localeFrom(formData);
  const invite = inviteFrom(formData);
  if (!invite.valid) return { message: message(locale, "This invitation link is invalid. Open the original email and try again.", "Ce lien d’invitation est invalide. Ouvrez l’e-mail d’origine et réessayez.") };
  const parsed = passwordResetSchema.safeParse({ password: formData.get("password") });
  if (!parsed.success) return { errors: parsed.error.flatten().fieldErrors };
  if (!getSupabaseConfig()) return { message: message(locale, "Account setup is not connected yet.", "La configuration du compte n’est pas terminée.") };

  const supabase = await createSupabaseServerClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  if (claimsError || typeof claimsData?.claims?.sub !== "string") return { message: message(locale, "This reset link is invalid or expired. Request a new one.", "Ce lien est invalide ou expiré. Demandez-en un nouveau.") };
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { message: message(locale, "We could not update the password. Request a new reset link and try again.", "Nous n’avons pas pu modifier le mot de passe. Demandez un nouveau lien et réessayez.") };
  redirect(invite.token ? invitePath(invite.token, locale) : (locale === "fr" ? "/fr/dashboard" : "/dashboard"));
}

export async function signOutAction(formData: FormData) {
  const locale = localeFrom(formData);
  const invite = inviteTokenSchema.safeParse(formData.get("inviteToken"));
  if (getSupabaseConfig()) {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
  }
  if (invite.success) redirect((locale === "fr" ? "/fr/login" : "/login") + `?invite=${invite.data}`);
  redirect(locale === "fr" ? "/fr" : "/");
}
