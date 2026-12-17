import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { safePostAuthPath } from "@/lib/auth-routing";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const safePath = safePostAuthPath(request.nextUrl.searchParams.get("next"));
  const loginUrl = new URL("/login?error=confirmation", request.url);

  if (!code || !getSupabaseConfig()) return NextResponse.redirect(loginUrl);

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return NextResponse.redirect(loginUrl);
  return NextResponse.redirect(new URL(safePath, request.url));
}
