import { createClient } from "@supabase/supabase-js";
import { readBoundedJson } from "@/lib/bounded-json";
import { leadRateLimitKeys, leadSchema, resolveClientIpHeader } from "@/lib/lead-validation";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const boundedBody = await readBoundedJson(request, 16 * 1024);
  if (!boundedBody.ok) return Response.json({ error: boundedBody.reason === "too_large" ? "Request is too large." : boundedBody.reason === "invalid_content_type" ? "Send a JSON request." : "Invalid JSON." }, { status: boundedBody.reason === "too_large" ? 413 : boundedBody.reason === "invalid_content_type" ? 415 : 400 });
  const parsed = leadSchema.safeParse(boundedBody.value);
  if (!parsed.success) return Response.json({ error: "Please check the required fields and try again." }, { status: 400 });
  if (parsed.data.website) return Response.json({ ok: true });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const appSecret = process.env.APP_SECRET;
  if (!supabaseUrl || !serviceKey || !appSecret) {
    return Response.json({ error: "The audit form is not connected yet. Please contact CYFER directly." }, { status: 503 });
  }

  const supabase = createClient(supabaseUrl, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const { emailDigest, ipDigest } = leadRateLimitKeys({
    email: parsed.data.email,
    clientAddress: resolveClientIpHeader(
      request.headers.get("x-vercel-forwarded-for"),
      request.headers.get("x-real-ip"),
    ),
    secret: appSecret,
  });
  if (ipDigest) {
    const { data: ipAllowed, error: ipLimitError } = await supabase.rpc("consume_public_request_limit", {
      p_key_digest: ipDigest,
      p_limit: 5,
      p_window_seconds: 900,
    });
    if (ipLimitError) {
      console.error("lead_rate_limit_failed", { code: ipLimitError.code });
      return Response.json({ error: "We could not accept this request right now. Please try again later." }, { status: 503 });
    }
    if (!ipAllowed) return Response.json({ error: "Please wait a little before submitting another request." }, { status: 429 });
  }
  const { data: emailAllowed, error: emailLimitError } = await supabase.rpc("consume_public_request_limit", {
    p_key_digest: emailDigest,
    p_limit: 3,
    p_window_seconds: 3600,
  });
  if (emailLimitError) {
    console.error("lead_rate_limit_failed", { code: emailLimitError.code });
    return Response.json({ error: "We could not accept this request right now. Please try again later." }, { status: 503 });
  }
  if (!emailAllowed) return Response.json({ error: "Please wait a little before submitting another request." }, { status: 429 });

  const { error } = await supabase.from("leads").insert({
    name: parsed.data.name,
    company: parsed.data.company,
    email: parsed.data.email,
    phone: parsed.data.phone || null,
    industry: parsed.data.industry || null,
    business_challenges: parsed.data.business_challenges,
    desired_automation: parsed.data.desired_automation,
    locale: parsed.data.locale,
  });
  if (error) {
    console.error("lead_insert_failed", { code: error.code });
    return Response.json({ error: "We could not save your request. Please try again later." }, { status: 503 });
  }
  return Response.json({ ok: true }, { status: 201 });
}
