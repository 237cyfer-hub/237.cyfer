import { AuthPage } from "@/components/auth-page";
import { isInviteToken } from "@/lib/team/invite-token";
export const metadata = { title: "Password recovery" };
export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<{ invite?: string }> }) {
  const query = await searchParams;
  return <AuthPage mode="forgot-password" inviteToken={isInviteToken(query.invite) ? query.invite : undefined} />;
}
