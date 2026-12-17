import Link from "next/link";
import { AuthForm } from "@/components/auth-form";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isInviteToken } from "@/lib/team/invite-token";

export const dynamic = "force-dynamic";
export const metadata = { title: "Set a new password" };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ invite?: string }> }) {
  const query = await searchParams;
  const inviteToken = isInviteToken(query.invite) ? query.invite : undefined;
  if (!getSupabaseConfig()) return <main className="auth-page"><section className="auth-card"><h1>Password recovery is not connected</h1><p>Add the Supabase project settings to enable account recovery.</p></section></main>;
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  if (typeof data?.claims?.sub !== "string") return <main className="auth-page"><section className="auth-card"><h1>Reset link expired</h1><p>Request a new password reset email to continue.</p><Link className="button button-primary" href="/forgot-password">Request a new link</Link></section></main>;
  return <main className="auth-page"><section className="auth-card"><p className="eyebrow">CYFER / ACCOUNT</p><h1>Choose a new password</h1><p className="auth-subtitle">Use a unique password with at least 12 characters.</p><AuthForm mode="reset-password" inviteToken={inviteToken} /></section></main>;
}
