import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { formatBookingDate, sendBookingEmail } from "@/lib/booking/email";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const maxDuration = 60;
type Reminder = {
  appointment_id: string; customer_email: string; customer_name: string; starts_at: string;
  customer_locale: string; timezone: string; service_name: string; business_name: string;
};

function authorized(request: Request) {
  const expected = process.env.CRON_SECRET;
  const supplied = /^Bearer (.+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!expected || expected.length < 16 || !supplied) return false;
  const left = Buffer.from(expected); const right = Buffer.from(supplied);
  return left.length === right.length && timingSafeEqual(left, right);
}

export async function GET(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const admin = createSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Booking reminders are not configured." }, { status: 503 });
  const { data, error } = await admin.rpc("claim_booking_reminders", { p_limit: 20 });
  if (error) {
    console.error("booking_reminder_claim_failed", { code: error.code });
    return NextResponse.json({ error: "Could not load Booking reminders." }, { status: 503 });
  }
  const reminders = (data ?? []) as Reminder[];
  let sent = 0; let failed = 0;
  for (let offset = 0; offset < reminders.length; offset += 4) {
    const batch = reminders.slice(offset, offset + 4);
    const results = await Promise.all(batch.map(async reminder => {
      const locale = reminder.customer_locale === "fr" ? "fr" : "en";
      const fr = locale === "fr";
      const emailSent = await sendBookingEmail({
        to: reminder.customer_email,
        subject: reminder.business_name + (fr ? " · rappel de rendez-vous" : " · appointment reminder"),
        text: [
          (fr ? "Bonjour " : "Hello ") + reminder.customer_name + ",",
          "",
          fr ? "Rappel : votre rendez-vous approche." : "A reminder that your appointment is coming up.",
          (fr ? "Service : " : "Service: ") + reminder.service_name,
          (fr ? "Date : " : "When: ") + formatBookingDate(reminder.starts_at, locale, reminder.timezone),
          "",
          fr ? "Contactez l’entreprise si vous devez modifier votre rendez-vous." : "Contact the business if you need to change your appointment.",
        ].join("\n"),
      });
      const { error: finishError } = await admin.rpc("finish_booking_reminder", { p_appointment_id: reminder.appointment_id, p_sent: emailSent });
      if (finishError) console.error("booking_reminder_finish_failed", { code: finishError.code });
      return emailSent && !finishError;
    }));
    sent += results.filter(Boolean).length;
    failed += results.length - results.filter(Boolean).length;
  }
  return NextResponse.json({ claimed: reminders.length, sent, failed }, { headers: { "Cache-Control": "no-store" } });
}
