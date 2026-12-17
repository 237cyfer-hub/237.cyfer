"use client";

import Link from "next/link";
import { useActionState } from "react";
import {
  requestPasswordResetAction,
  signInAction,
  signUpAction,
  updatePasswordAction,
} from "@/app/actions/auth";
import type { AuthActionState, AuthFieldName } from "@/lib/auth-validation";

type AuthMode = "login" | "register" | "forgot-password" | "reset-password";

const copy = {
  en: {
    fullName: "Full name", email: "Work email", password: "Password", newPassword: "New password",
    passwordHint: "Use at least 12 characters.", create: "Create account", login: "Log in", send: "Send reset link", save: "Save new password",
    pending: "Please wait…", forgot: "Forgot your password?", existing: "Already have an account?", new: "New to CYFER?",
    signIn: "Sign in", createLink: "Create an account", backLogin: "Back to sign in",
  },
  fr: {
    fullName: "Nom complet", email: "E-mail professionnel", password: "Mot de passe", newPassword: "Nouveau mot de passe",
    passwordHint: "Utilisez au moins 12 caractères.", create: "Créer un compte", login: "Se connecter", send: "Envoyer le lien", save: "Enregistrer le mot de passe",
    pending: "Veuillez patienter…", forgot: "Mot de passe oublié ?", existing: "Vous avez déjà un compte ?", new: "Nouveau sur CYFER ?",
    signIn: "Se connecter", createLink: "Créer un compte", backLogin: "Retour à la connexion",
  },
} as const;

function FieldError({ state, name }: { state: AuthActionState | undefined; name: AuthFieldName }) {
  const errors = state?.errors?.[name];
  return errors?.length ? <span className="auth-field-error">{errors[0]}</span> : null;
}

export function AuthForm({ mode, locale = "en", inviteToken }: { mode: AuthMode; locale?: "en" | "fr"; inviteToken?: string }) {
  const t = copy[locale];
  const action = mode === "login" ? signInAction
    : mode === "register" ? signUpAction
      : mode === "forgot-password" ? requestPasswordResetAction
        : updatePasswordAction;
  const [state, formAction, pending] = useActionState(action, undefined);
  const inviteQuery = inviteToken ? `?invite=${inviteToken}` : "";

  return <form action={formAction} className="auth-form">
    <input type="hidden" name="locale" value={locale} />
    {inviteToken && <input type="hidden" name="inviteToken" value={inviteToken} />}
    {mode === "register" && <label>{t.fullName}<input name="fullName" type="text" autoComplete="name" minLength={2} maxLength={120} required /><FieldError state={state} name="fullName" /></label>}
    <label>{t.email}<input name="email" type="email" autoComplete="email" maxLength={254} required /><FieldError state={state} name="email" /></label>
    {(mode === "login" || mode === "register") && <label>{t.password}<input name="password" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={mode === "register" ? 12 : 1} maxLength={128} required /><FieldError state={state} name="password" />{mode === "register" && <small>{t.passwordHint}</small>}</label>}
    {mode === "reset-password" && <label>{t.newPassword}<input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required /><FieldError state={state} name="password" /><small>{t.passwordHint}</small></label>}
    {state?.message && <p className="auth-message" role="status">{state.message}</p>}
    <button className="button button-primary auth-submit" type="submit" disabled={pending}>{pending ? t.pending : mode === "login" ? t.login : mode === "register" ? t.create : mode === "forgot-password" ? t.send : t.save}</button>
    <nav className="auth-form-links" aria-label={locale === "fr" ? "Liens du compte" : "Account links"}>
      {mode === "login" && <><Link href={(locale === "fr" ? "/fr/forgot-password" : "/forgot-password") + inviteQuery}>{t.forgot}</Link><span>{t.new} <Link href={(locale === "fr" ? "/fr/register" : "/register") + inviteQuery}>{t.createLink}</Link></span></>}
      {mode === "register" && <span>{t.existing} <Link href={(locale === "fr" ? "/fr/login" : "/login") + inviteQuery}>{t.signIn}</Link></span>}
      {(mode === "forgot-password" || mode === "reset-password") && <Link href={(locale === "fr" ? "/fr/login" : "/login") + inviteQuery}>{t.backLogin}</Link>}
    </nav>
  </form>;
}
