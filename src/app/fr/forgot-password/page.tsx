import { AuthPage } from "@/components/auth-page";
import { isInviteToken } from "@/lib/team/invite-token";
export const metadata = { title: "Récupération du mot de passe" };
export default async function FrenchForgotPasswordPage({ searchParams }: { searchParams: Promise<{ invite?: string }> }) {
  const query = await searchParams;
  return <AuthPage mode="forgot-password" locale="fr" inviteToken={isInviteToken(query.invite) ? query.invite : undefined} />;
}
