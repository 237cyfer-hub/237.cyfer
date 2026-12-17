import Image from "next/image";
import Link from "next/link";
import { AuthForm } from "@/components/auth-form";

type AuthMode = "login" | "register" | "forgot-password" | "reset-password";

const titles = {
  en: {
    login: ["Welcome back", "Sign in to your CYFER workspace."],
    register: ["Build a better workday", "Create one account for the CYFER suite."],
    "forgot-password": ["Recover your account", "We’ll email a secure password reset link."],
    "reset-password": ["Choose a new password", "Use a unique password with at least 12 characters."],
  },
  fr: {
    login: ["Content de vous revoir", "Connectez-vous à votre espace CYFER."],
    register: ["Améliorez votre quotidien", "Un seul compte pour l’écosystème CYFER."],
    "forgot-password": ["Récupérer votre compte", "Nous vous enverrons un lien sécurisé par e-mail."],
    "reset-password": ["Choisir un nouveau mot de passe", "Utilisez un mot de passe unique d’au moins 12 caractères."],
  },
} as const;

export function AuthPage({ mode, locale = "en", inviteToken }: { mode: AuthMode; locale?: "en" | "fr"; inviteToken?: string }) {
  const [title, subtitle] = titles[locale][mode];
  return <main className="auth-page">
    <div className="auth-page-glow" />
    <Link className="auth-brand" href={locale === "fr" ? "/fr" : "/"} aria-label="CYFER home">
      <Image src="/brand/cyfer-logo-original.png" alt="CYFER — Your Technological Secret Weapon" width={1536} height={1024} priority />
    </Link>
    <section className="auth-card">
      <p className="eyebrow"><span className="pulse-dot" />CYFER / ACCOUNT</p>
      <h1>{title}</h1>
      <p className="auth-subtitle">{subtitle}</p>
      <AuthForm mode={mode} locale={locale} inviteToken={inviteToken} />
      <p className="auth-footnote">{locale === "fr" ? "Vos données restent privées et propres à votre espace." : "Your account data stays private to your workspace."}</p>
    </section>
    <Link className="auth-back" href={locale === "fr" ? "/fr" : "/"}>{locale === "fr" ? "← Retour à CYFER" : "← Back to CYFER"}</Link>
  </main>;
}
