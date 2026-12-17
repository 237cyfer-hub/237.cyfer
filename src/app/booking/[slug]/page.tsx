import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublicBookingForm } from "@/components/booking-forms";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Book an appointment", robots: { index: false, follow: false } };
type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ lang?: string }> };
type Profile = { organization_id: string; public_slug: string; timezone: string; currency: string };
type Service = { id: string; name: string; description: string; duration_minutes: number; price_minor: number | string; currency: string };

function localDate(now: Date, timezone: string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(now).map(item => [item.type, item.value]));
  return String(parts.year) + "-" + String(parts.month) + "-" + String(parts.day);
}

function addDays(date: string, count: number) {
  const value = new Date(date + "T00:00:00.000Z");
  value.setUTCDate(value.getUTCDate() + count);
  return value.toISOString().slice(0, 10);
}

export default async function PublicBookingPage({ params, searchParams }: Props) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  if (!/^[a-z0-9](?:[a-z0-9-]{1,48}[a-z0-9])$/.test(slug)) notFound();
  const admin = createSupabaseAdminClient();
  if (!admin) return <main className="booking-public-shell"><section className="booking-public-card"><h1>Booking is temporarily unavailable</h1><p>Please contact the business directly.</p></section></main>;
  const { data: profile, error: profileError } = await admin.from("booking_profiles")
    .select("organization_id,public_slug,timezone,currency").eq("public_slug", slug).maybeSingle();
  if (profileError || !profile) notFound();
  const typedProfile = profile as Profile;
  const [{ data: organization }, { data: services }, { data: subscriptions }, { data: product }] = await Promise.all([
    admin.from("organizations").select("name,status").eq("id", typedProfile.organization_id).maybeSingle(),
    admin.from("services").select("id,name,description,duration_minutes,price_minor,currency").eq("organization_id", typedProfile.organization_id).eq("active", true).order("name").limit(50),
    admin.from("subscriptions").select("period_ends_at").eq("organization_id", typedProfile.organization_id).eq("product_id", "booking").in("status", ["active", "trialing"]).limit(10),
    admin.from("products").select("enabled").eq("id", "booking").maybeSingle(),
  ]);
  const allowed = organization?.status === "active" && product?.enabled === true
    && subscriptions?.some(subscription => !subscription.period_ends_at || new Date(subscription.period_ends_at) > new Date());
  if (!allowed) notFound();
  const serviceRows = (services ?? []) as Service[];
  const locale = query.lang === "fr" ? "fr" : "en";
  const today = localDate(new Date(), typedProfile.timezone);
  const money = (minor: number | string, currency: string) => new Intl.NumberFormat(locale === "fr" ? "fr-FR" : "en-US", {
    style: "currency", currency, maximumFractionDigits: currency === "XAF" ? 0 : 2,
  }).format(Number(minor) / (currency === "XAF" ? 1 : 100));
  return <main className="booking-public-shell">
    <header className="booking-public-header"><Link href={locale === "fr" ? "/fr" : "/"}><Image src="/brand/cyfer-logo-original.png" alt="CYFER — Your Technological Secret Weapon" width={1536} height={1024} priority /></Link><span>CYFER BOOKING</span></header>
    <section className="booking-public-card">
      <p className="eyebrow">{locale === "fr" ? "PRENDRE RENDEZ-VOUS" : "BOOK AN APPOINTMENT"}</p>
      <h1>{organization?.name}</h1>
      <p>{locale === "fr" ? "Choisissez un service et un horaire disponible." : "Choose a service and an available time."}</p>
      {serviceRows.length ? <PublicBookingForm slug={slug} services={serviceRows} timezone={typedProfile.timezone} locale={locale} minDate={today} maxDate={addDays(today, 90)} /> : <p className="booking-empty">{locale === "fr" ? "Aucun service n’est disponible pour le moment." : "No services are available right now."}</p>}
      {serviceRows.length > 0 && <div className="booking-public-services">{serviceRows.map(service => <article key={service.id}><strong>{service.name}</strong><span>{service.duration_minutes} min · {money(service.price_minor, service.currency)}</span>{service.description && <p>{service.description}</p>}</article>)}</div>}
      <footer>{locale === "fr" ? "Réservation sécurisée par CYFER." : "Secure booking powered by CYFER."}</footer>
    </section>
  </main>;
}
