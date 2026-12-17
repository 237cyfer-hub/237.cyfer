import Link from "next/link";
import { redirect } from "next/navigation";
import { signOutAction } from "@/app/actions/auth";
import { AcceptInviteForm } from "@/components/accept-invite-form";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isInviteToken } from "@/lib/team/invite-token";

export const dynamic = "force-dynamic";
export const metadata = { title: "Accept CYFER team invitation" };

export default async function AcceptInvitePage({ searchParams }: { searchParams: Promise<{ token?: string; locale?: string }> }) {
  const query = await searchParams;
  const token = isInviteToken(query.token) ? query.token : null;
  const locale = query.locale === "fr" ? "fr" : "en";
  const fr = locale === "fr";
  if (!token) return <main className="auth-page"><section className="auth-card"><h1>{fr ? "Lien d’invitation invalide" : "Invalid invitation link"}</h1><p>{fr ? "Ouvrez le lien complet reçu par e-mail ou demandez une nouvelle invitation." : "Open the full link from your email or ask an administrator to send a new invitation."}</p><Link className="button button-outline" href={fr ? "/fr" : "/"}>{fr ? "Retour à CYFER" : "Back to CYFER"}</Link></section></main>;
  if (!getSupabaseConfig()) return <main className="auth-page"><section className="auth-card"><h1>{fr ? "Invitation indisponible" : "Invitation setup is not connected"}</h1><p>{fr ? "La connexion au compte n’est pas encore configurée." : "Account sign-in is not configured yet."}</p></section></main>;
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (typeof userId !== "string") redirect((fr ? "/fr/login" : "/login") + `?invite=${token}`);
  const email = typeof data?.claims?.email === "string" ? data.claims.email : "";

  return <main className="auth-page">
    <section className="auth-card">
      <p className="eyebrow">CYFER / {fr ? "ÉQUIPE" : "TEAM"}</p>
      <h1>{fr ? "Rejoindre un espace CYFER" : "Join a CYFER workspace"}</h1>
      <p className="auth-subtitle">{fr ? `Vous êtes connecté en tant que ${email}. Vérifiez que cette adresse a reçu l’invitation.` : `You are signed in as ${email}. Confirm that this is the address that received the invitation.`}</p>
      <AcceptInviteForm token={token} locale={locale} />
      <form action={signOutAction} className="invite-switch-account">
        <input type="hidden" name="inviteToken" value={token} />
        <input type="hidden" name="locale" value={locale} />
        <button className="button button-outline" type="submit">{fr ? "Se connecter avec une autre adresse" : "Use a different email address"}</button>
      </form>
    </section>
  </main>;
}
