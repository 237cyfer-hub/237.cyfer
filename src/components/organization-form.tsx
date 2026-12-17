"use client";

import { useActionState } from "react";
import { createOrganizationAction } from "@/app/actions/organizations";

export function OrganizationForm({ defaultName, locale = "en" }: { defaultName: string; locale?: "en" | "fr" }) {
  const [state, formAction, pending] = useActionState(createOrganizationAction, undefined);
  const fr = locale === "fr";
  return <form action={formAction} className="auth-form">
    <input type="hidden" name="locale" value={locale} />
    <label>{fr ? "Nom de l’entreprise ou de l’espace" : "Business or workspace name"}<input name="name" type="text" autoComplete="organization" defaultValue={defaultName} minLength={2} maxLength={160} required /></label>
    {state?.errors?.name?.[0] && <span className="auth-field-error">{state.errors.name[0]}</span>}
    <label>{fr ? "Devise principale" : "Default currency"}<select name="currency" defaultValue="XAF"><option value="XAF">XAF — Franc CFA d’Afrique centrale</option><option value="EUR">EUR — Euro</option><option value="USD">USD — US dollar</option></select></label>
    {state?.message && <p className="auth-message" role="status">{state.message}</p>}
    <button className="button button-primary auth-submit" type="submit" disabled={pending}>{pending ? (fr ? "Création…" : "Creating workspace…") : (fr ? "Créer l’espace" : "Create workspace")}</button>
  </form>;
}
