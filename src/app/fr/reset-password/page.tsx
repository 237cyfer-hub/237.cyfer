import Link from "next/link";
import { AuthForm } from "@/components/auth-form";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isInviteToken } from "@/lib/team/invite-token";

export const dynamic = "force-dynamic";
export const metadata = { title: "Nouveau mot de passe" };

export default async function FrenchResetPasswordPage({ searchParams }: { searchParams: Promise<{ invite?: string }> }) {
  const query = await searchParams;
  const inviteToken = isInviteToken(query.invite) ? query.invite : undefined;
  if (!getSupabaseConfig()) return <main className="auth-page"><section className="auth-card"><h1>Récupération non connectée</h1><p>Ajoutez les paramètres Supabase pour activer la récupération du compte.</p></section></main>;
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  if (typeof data?.claims?.sub !== "string") return <main className="auth-page"><section className="auth-card"><h1>Le lien a expiré</h1><p>Demandez un nouvel e-mail de réinitialisation pour continuer.</p><Link className="button button-primary" href="/fr/forgot-password">Demander un nouveau lien</Link></section></main>;
  return <main className="auth-page"><section className="auth-card"><p className="eyebrow">CYFER / COMPTE</p><h1>Choisir un nouveau mot de passe</h1><p className="auth-subtitle">Utilisez un mot de passe unique d’au moins 12 caractères.</p><AuthForm mode="reset-password" locale="fr" inviteToken={inviteToken} /></section></main>;
}
