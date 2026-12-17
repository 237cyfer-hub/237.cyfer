"use client";

import { useActionState } from "react";
import { updateProfileAction } from "@/app/actions/profile";
import type { ProfileActionState } from "@/lib/profile-validation";

export function ProfileForm({ fullName, locale, email }: { fullName: string; locale: "en" | "fr"; email: string }) {
  const [state, formAction, pending] = useActionState(updateProfileAction, undefined);
  const fr = locale === "fr";
  return <div className="workspace-profile-content">
    <p className="workspace-profile-email">{fr ? "E-mail du compte" : "Account email"}: <strong>{email || "—"}</strong></p>
    <form action={formAction} className="auth-form workspace-profile-form">
      <input type="hidden" name="pageLocale" value={locale} />
      <label>{fr ? "Nom complet" : "Full name"}<input name="fullName" autoComplete="name" minLength={2} maxLength={120} defaultValue={fullName} required /></label>
      <ProfileFieldError state={state} />
      <label>{fr ? "Langue préférée" : "Preferred language"}<select name="locale" defaultValue={locale}><option value="en">English</option><option value="fr">Français</option></select></label>
      {state?.errors?.locale?.[0] && <span className="auth-field-error">{state.errors.locale[0]}</span>}
      {state?.message && <p className="auth-message" role="status">{state.message}</p>}
      <button className="button button-primary" type="submit" disabled={pending}>{pending ? (fr ? "Enregistrement…" : "Saving…") : (fr ? "Enregistrer le profil" : "Save profile")}</button>
    </form>
  </div>;
}

function ProfileFieldError({ state }: { state: ProfileActionState | undefined }) {
  const error = state?.errors?.fullName?.[0];
  return error ? <span className="auth-field-error">{error}</span> : null;
}
