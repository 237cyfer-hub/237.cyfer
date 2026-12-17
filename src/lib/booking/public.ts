import type { SupabaseClient } from "@supabase/supabase-js";
import { bookingRateLimitDigest } from "@/lib/booking/core";
import { trustedClientIpFromRequest } from "@/lib/request-ip";

export function isCyferBookingOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const base = process.env.NEXT_PUBLIC_APP_URL;
  if (!origin || !base) return false;
  try { return new URL(origin).origin === new URL(base).origin; } catch { return false; }
}

export async function consumeBookingLimit(admin: SupabaseClient, slug: string, request: Request, limit: number) {
  const appSecret = process.env.APP_SECRET;
  if (!appSecret || appSecret.length < 32) return null;
  const address = trustedClientIpFromRequest(request) ?? "unknown-client";
  const digest = bookingRateLimitDigest(slug, address, appSecret);
  const { data, error } = await admin.rpc("consume_public_request_limit", {
    p_key_digest: digest, p_limit: limit, p_window_seconds: 300,
  });
  return error ? null : data === true;
}
