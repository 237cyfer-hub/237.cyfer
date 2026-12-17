import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { consumeBookingLimit } from "@/lib/booking/public";
import { parseBookingDate } from "@/lib/booking/validation";

type Context = { params: Promise<{ slug: string }> };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: Request, context: Context) {
  const { slug } = await context.params;
  if (!/^[a-z0-9](?:[a-z0-9-]{1,48}[a-z0-9])$/.test(slug)) return NextResponse.json({ error: "Booking page not found." }, { status: 404 });
  const url = new URL(request.url);
  const serviceId = url.searchParams.get("serviceId") ?? "";
  const date = parseBookingDate(url.searchParams.get("date"));
  if (!uuid.test(serviceId) || !date) return NextResponse.json({ error: "Choose a service and a valid date." }, { status: 400 });
  const admin = createSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Booking is not configured." }, { status: 503 });
  const limited = await consumeBookingLimit(admin, slug, request, 60);
  if (limited === null) return NextResponse.json({ error: "Booking is temporarily unavailable." }, { status: 503 });
  if (!limited) return NextResponse.json({ error: "Please wait before refreshing availability." }, { status: 429 });
  const { data, error } = await admin.rpc("get_booking_slots", { p_slug: slug, p_service_id: serviceId, p_date: date });
  if (error) {
    console.error("booking_availability_read_failed", { code: error.code });
    return NextResponse.json({ error: "Could not load availability." }, { status: 503 });
  }
  return NextResponse.json({ slots: data ?? [] }, { headers: { "Cache-Control": "private, no-store" } });
}
