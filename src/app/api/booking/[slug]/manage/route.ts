import { NextResponse } from "next/server";
import { bookingManageTokenHash } from "@/lib/booking/core";
import { formatBookingDate, sendBookingEmail } from "@/lib/booking/email";
import { consumeBookingLimit, isCyferBookingOrigin } from "@/lib/booking/public";
import { publicBookingManageSchema } from "@/lib/booking/validation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { readBoundedJson } from "@/lib/bounded-json";

type Context = { params: Promise<{ slug: string }> };
type RpcResult = {
  appointment_id?: unknown; status?: unknown; customer_email?: unknown; customer_name?: unknown; customer_locale?: unknown;
  starts_at?: unknown; ends_at?: unknown; service_name?: unknown; business_name?: unknown; timezone?: unknown;
};
function reply(body: Record<string, unknown>, status: number) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request, context: Context) {
  const { slug } = await context.params;
  if (!/^[a-z0-9](?:[a-z0-9-]{1,48}[a-z0-9])$/.test(slug)) return reply({ error: "Booking page not found." }, 404);
  if (!isCyferBookingOrigin(request)) return reply({ error: "Booking requests must come from the CYFER booking page." }, 403);
  const body = await readBoundedJson(request, 2_000);
  if (!body.ok) return reply({ error: "Send a valid request." }, 400);
  const parsed = publicBookingManageSchema.safeParse(body.value);
  if (!parsed.success) return reply({ error: "This appointment link is invalid." }, 400);
  const admin = createSupabaseAdminClient();
  const appSecret = process.env.APP_SECRET;
  if (!admin || !appSecret || appSecret.length < 32) return reply({ error: "Booking is not configured." }, 503);
  const limited = await consumeBookingLimit(admin, slug, request, 8);
  if (limited === null) return reply({ error: "Booking is temporarily unavailable." }, 503);
  if (!limited) return reply({ error: "Please wait before trying again." }, 429);
  const { data, error } = await admin.rpc("manage_public_booking", {
    p_slug: slug, p_manage_token_hash: bookingManageTokenHash(parsed.data.token), p_action: parsed.data.action,
    p_starts_at: parsed.data.startsAt ?? null,
  });
  const record = Array.isArray(data) ? data[0] as RpcResult | undefined : data as RpcResult | null;
  if (error || !record) {
    if (error?.code === "P0002") return reply({ error: "This appointment can no longer be changed." }, 404);
    if (error?.code === "P0001") return reply({ error: "That time is no longer available." }, 409);
    console.error("public_booking_manage_failed", { code: error?.code });
    return reply({ error: "Could not update this appointment." }, 503);
  }
  const timezone = typeof record.timezone === "string" ? record.timezone : "Africa/Douala";
  const locale = record.customer_locale === "fr" ? "fr" : "en";
  const fr = locale === "fr";
  const when = typeof record.starts_at === "string" ? formatBookingDate(record.starts_at, locale, timezone) : "";
  const actionText = parsed.data.action === "cancel" ? (fr ? "a été annulé" : "was cancelled") : (fr ? "a été déplacé" : "has been rescheduled");
  const emailSent = typeof record.customer_email === "string" ? await sendBookingEmail({
    to: record.customer_email,
    subject: (typeof record.business_name === "string" ? record.business_name : "Booking") + (fr ? " · rendez-vous modifié" : " · appointment updated"),
    text: [
      (fr ? "Bonjour " : "Hello ") + (typeof record.customer_name === "string" ? record.customer_name : "") + ",",
      "",
      (fr ? "Votre rendez-vous " : "Your appointment ") + actionText + (when ? (fr ? " pour le " : " to ") + when : "") + ".",
      (fr ? "Service : " : "Service: ") + (typeof record.service_name === "string" ? record.service_name : "Booking") + ".",
      "",
      fr ? "Contactez l’entreprise en cas de besoin." : "Contact the business if you need help.",
    ].join("\n"),
  }) : false;
  return reply({ appointmentId: record.appointment_id, status: record.status, emailSent }, 200);
}
