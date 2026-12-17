import { NextResponse } from "next/server";
import { bookingManageToken, bookingManageTokenHash, bookingRequestKeyHash } from "@/lib/booking/core";
import { formatBookingDate, sendBookingEmail } from "@/lib/booking/email";
import { consumeBookingLimit, isCyferBookingOrigin } from "@/lib/booking/public";
import { parsePublicBooking } from "@/lib/booking/validation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { readBoundedJson } from "@/lib/bounded-json";

type Context = { params: Promise<{ slug: string }> };
type RpcBooking = {
  appointment_id?: unknown; starts_at?: unknown; ends_at?: unknown; created?: unknown;
  organization_name?: unknown; service_name?: unknown; timezone?: unknown; booking_slug?: unknown;
};
function reply(body: Record<string, unknown>, status: number) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request, context: Context) {
  const { slug } = await context.params;
  if (!/^[a-z0-9](?:[a-z0-9-]{1,48}[a-z0-9])$/.test(slug)) return reply({ error: "Booking page not found." }, 404);
  if (!isCyferBookingOrigin(request)) return reply({ error: "Booking requests must come from the CYFER booking page." }, 403);
  const requestKey = request.headers.get("idempotency-key") ?? "";
  if (!/^[A-Za-z0-9._:-]{16,128}$/.test(requestKey)) return reply({ error: "A valid Idempotency-Key is required." }, 400);
  const body = await readBoundedJson(request, 8_000);
  if (!body.ok) return reply({ error: body.reason === "too_large" ? "Booking details are too large." : "Send valid JSON." }, body.reason === "too_large" ? 413 : 400);
  const parsed = parsePublicBooking(body.value);
  if (!parsed.success) return reply({ error: "Check your name, email, selected time, and consent." }, 400);
  const appSecret = process.env.APP_SECRET;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  const admin = createSupabaseAdminClient();
  if (!admin || !appSecret || appSecret.length < 32 || !appUrl) return reply({ error: "Booking is not configured." }, 503);
  const limited = await consumeBookingLimit(admin, slug, request, 8);
  if (limited === null) return reply({ error: "Booking is temporarily unavailable." }, 503);
  if (!limited) return reply({ error: "Please wait before submitting another request." }, 429);

  const requestHash = bookingRequestKeyHash(requestKey, appSecret);
  const { data, error } = await admin.rpc("create_public_booking", {
    p_slug: slug, p_service_id: parsed.data.serviceId, p_starts_at: parsed.data.startsAt,
    p_name: parsed.data.name, p_email: parsed.data.email.toLowerCase(),
    p_phone: parsed.data.phone, p_note: parsed.data.note, p_locale: parsed.data.locale, p_consent: parsed.data.consent,
    p_manage_token_hash: bookingManageTokenHash(bookingManageToken(requestKey, slug, appSecret)), p_request_key_hash: requestHash,
  });
  const record = Array.isArray(data) ? data[0] as RpcBooking | undefined : data as RpcBooking | null;
  if (error || !record || typeof record.appointment_id !== "string" || typeof record.starts_at !== "string" || typeof record.ends_at !== "string") {
    if (error?.code === "P0001") return reply({ error: "That time was just booked. Choose another available time." }, 409);
    if (error?.code === "42501") return reply({ error: "This booking page is unavailable." }, 404);
    console.error("public_booking_create_failed", { code: error?.code, slug });
    return reply({ error: "Could not complete this booking." }, 503);
  }

  const bookingSlug = typeof record.booking_slug === "string" ? record.booking_slug : slug;
  const manageToken = bookingManageToken(requestKey, bookingSlug, appSecret);
  let emailSent: boolean | null = null;
  if (record.created === true) {
    const timezone = typeof record.timezone === "string" ? record.timezone : "Africa/Douala";
    const manageUrl = new URL("/booking/" + bookingSlug + "/manage?token=" + manageToken + "&lang=" + parsed.data.locale, appUrl).toString();
    const fr = parsed.data.locale === "fr";
    emailSent = await sendBookingEmail({
      to: parsed.data.email,
      subject: (typeof record.organization_name === "string" ? record.organization_name : "Booking") + (fr ? " · rendez-vous confirmé" : " · appointment confirmed"),
      text: [
        (fr ? "Bonjour " : "Hello ") + parsed.data.name + ",",
        "",
        fr ? "Votre rendez-vous pour " + (typeof record.service_name === "string" ? record.service_name : "le service choisi") + " est confirmé."
          : "Your appointment for " + (typeof record.service_name === "string" ? record.service_name : "the selected service") + " is confirmed.",
        (fr ? "Date : " : "When: ") + formatBookingDate(record.starts_at, parsed.data.locale, timezone),
        (fr ? "Gérer ou annuler : " : "Manage or cancel: ") + manageUrl,
        "",
        fr ? "Si vous n’avez pas demandé ce rendez-vous, contactez l’entreprise." : "If you did not request this appointment, contact the business.",
      ].join("\n"),
    });
  }
  return reply({
    appointmentId: record.appointment_id, startsAt: record.starts_at, endsAt: record.ends_at,
    manageUrl: new URL("/booking/" + bookingSlug + "/manage?token=" + manageToken + "&lang=" + parsed.data.locale, appUrl).toString(),
    emailSent,
  }, 201);
}
