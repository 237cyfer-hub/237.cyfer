import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import { PublicBookingManageForm } from "@/components/booking-forms";
import { bookingManageTokenHash } from "@/lib/booking/core";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Manage your appointment", robots: { index: false, follow: false } };
type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ token?: string; lang?: string }> };
type Profile = { organization_id: string; timezone: string };
type Appointment = { organization_id: string; service_id: string; starts_at: string; status: string };

export default async function ManageBookingPage({ params, searchParams }: Props) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const fr = query.lang === "fr";
  const token = query.token ?? "";
  const admin = createSupabaseAdminClient();
  let appointment: Appointment | null = null;
  let timezone = "Africa/Douala";
  if (admin && /^[a-z0-9](?:[a-z0-9-]{1,48}[a-z0-9])$/.test(slug) && /^[a-f0-9]{64}$/.test(token)) {
    const { data } = await admin.from("appointments").select("organization_id,service_id,starts_at,status")
      .eq("booking_slug", slug).eq("manage_token_hash", bookingManageTokenHash(token)).maybeSingle();
    if (data) {
      const { data: profile } = await admin.from("booking_profiles").select("organization_id,timezone").eq("organization_id", data.organization_id).maybeSingle();
      timezone = (profile as Profile | null)?.timezone ?? timezone;
      if (data.status === "confirmed" && new Date(data.starts_at) > new Date()) appointment = data as Appointment;
    }
  }
  return <main className="booking-public-shell">
    <header className="booking-public-header"><Link href={fr ? "/fr" : "/"}><Image src="/brand/cyfer-logo-original.png" alt="CYFER — Your Technological Secret Weapon" width={1536} height={1024} priority /></Link><span>CYFER BOOKING</span></header>
    <section className="booking-public-card">
      <p className="eyebrow">{fr ? "GÉRER MON RENDEZ-VOUS" : "MANAGE YOUR APPOINTMENT"}</p>
      <h1>{fr ? "Modifier ou annuler" : "Change or cancel"}</h1>
      {appointment ? <PublicBookingManageForm slug={slug} token={token} serviceId={appointment.service_id} currentStart={appointment.starts_at} timezone={timezone} locale={fr ? "fr" : "en"} />
        : <p className="form-error" role="status">{fr ? "Ce lien a expiré ou le rendez-vous a déjà été modifié." : "This link has expired or the appointment has already changed."}</p>}
    </section>
  </main>;
}
