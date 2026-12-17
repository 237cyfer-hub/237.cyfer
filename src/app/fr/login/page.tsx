import { AuthPage } from "@/components/auth-page";
import { isInviteToken } from "@/lib/team/invite-token";
export const metadata = { title: "Connexion" };
export default async function FrenchLoginPage({ searchParams }: { searchParams: Promise<{ invite?: string }> }) {
  const query = await searchParams;
  return <AuthPage mode="login" locale="fr" inviteToken={isInviteToken(query.invite) ? query.invite : undefined} />;
}
