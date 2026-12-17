import { AuthPage } from "@/components/auth-page";
import { isInviteToken } from "@/lib/team/invite-token";
export const metadata = { title: "Créer un compte" };
export default async function FrenchRegisterPage({ searchParams }: { searchParams: Promise<{ invite?: string }> }) {
  const query = await searchParams;
  return <AuthPage mode="register" locale="fr" inviteToken={isInviteToken(query.invite) ? query.invite : undefined} />;
}
