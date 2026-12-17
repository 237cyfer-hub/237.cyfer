import { AuthPage } from "@/components/auth-page";
import { isInviteToken } from "@/lib/team/invite-token";
export const metadata = { title: "Create your account" };
export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ invite?: string }> }) {
  const query = await searchParams;
  return <AuthPage mode="register" inviteToken={isInviteToken(query.invite) ? query.invite : undefined} />;
}
