import type { NextRequest } from "next/server";
import { refreshSupabaseSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  const response = await refreshSupabaseSession(request);
  if (request.nextUrl.pathname.startsWith("/booking/")) response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

export const config = {
  matcher: ["/dashboard/:path*", "/onboarding/:path*", "/admin/:path*", "/billing/:path*", "/api/billing/:path*", "/api/assistant/documents/:path*", "/assistant/app/:path*", "/business-desk/app/:path*", "/flow/app/:path*", "/booking/:path*", "/marketing-ai/app/:path*", "/reset-password", "/fr/reset-password", "/fr/dashboard/:path*", "/fr/onboarding/:path*", "/fr/admin/:path*", "/fr/business-desk/:path*", "/fr/assistant/app/:path*", "/fr/flow/app/:path*", "/fr/booking/app/:path*", "/fr/marketing-ai/app/:path*"],
};
