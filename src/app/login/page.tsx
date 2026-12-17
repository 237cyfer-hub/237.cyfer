import { AuthPage } from "@/components/auth-page";
import { isInviteToken } from "@/lib/team/invite-token";
export const metadata = { title: "Log in" };
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ invite?: string }> }) {
  const query = await searchParams;
  return <AuthPage mode="login" inviteToken={isInviteToken(query.invite) ? query.invite : undefined} />;
}
