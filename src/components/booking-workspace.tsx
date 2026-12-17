import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CheckoutButton } from "@/components/checkout-button";
import { BookingAppointmentStatusForm, BookingAvailabilityForm, BookingProfileForm, BookingServiceForm } from "@/components/booking-forms";
import { signOutAction } from "@/app/actions/auth";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Locale = "en" | "fr";
type Profile = { public_slug: string; timezone: string; currency: string };
type Service = { id: string; name: string; description: string; duration_minutes: number; price_minor: number | string; currency: string; active: boolean };
type Rule = { weekday: number; starts_local: string; ends_local: string };
type Appointment = { id: string; service_id: string; customer_name: string; customer_email: string; customer_phone: string | null; starts_at: string; ends_at: string; status: string; customer_note: string | null };

const text = {
  en: { setup: "Booking AI is not connected", setupText: "Configure Supabase and apply migrations 0001–0007 to manage appointments.", unavailable: "Booking workspace unavailable", error: "Confirm your workspace and Booking subscription, then reload.", back: "Back to CYFER", name: "CYFER Booking AI", subtitle: "Services, availability and appointments in one place.", home: "CYFER home", dashboard: "Customer workspace", signOut: "Sign out", setupTitle: "Publish your booking page", setupHint: "Set a public address and timezone before customers can choose appointments.", services: "Services", addService: "Add a service", hours: "Weekly availability", appointments: "Appointments · recent and upcoming", profile: "Booking page settings", publicPage: "Open public page", embed: "Embed this page", embedHint: "Add this responsive frame to your website.", noAppointments: "No appointments in this view yet.", noServices: "Create a service and add business hours to publish your page.", bookings: "Upcoming bookings", scheduled: "Upcoming confirmed", reminders: "Email confirmations and 24-hour reminders use your configured Resend sender.", plan: "Subscribe to unlock Booking AI", planText: "The public booking page requires an active Booking AI plan. Checkout currently accepts XAF.", noPlan: "No active Booking AI subscription.", startPlan: "Start Starter plan", billing: "XAF monthly Starter plan",
  },
  fr: { setup: "Booking AI n’est pas connecté", setupText: "Configurez Supabase et appliquez les migrations 0001 à 0007 pour gérer les rendez-vous.", unavailable: "Espace Booking indisponible", error: "Vérifiez l’espace et l’abonnement Booking, puis rechargez.", back: "Retour à CYFER", name: "CYFER Booking AI", subtitle: "Services, horaires et rendez-vous au même endroit.", home: "Accueil CYFER", dashboard: "Espace client", signOut: "Déconnexion", setupTitle: "Publiez votre page de réservation", setupHint: "Choisissez une adresse publique et un fuseau avant d’ouvrir les rendez-vous.", services: "Services", addService: "Ajouter un service", hours: "Disponibilités hebdomadaires", appointments: "Rendez-vous récents et à venir", profile: "Paramètres de réservation", publicPage: "Ouvrir la page publique", embed: "Intégrer cette page", embedHint: "Ajoutez ce cadre adaptatif à votre site.", noAppointments: "Aucun rendez-vous dans cette période.", noServices: "Créez un service et définissez vos horaires pour publier la page.", bookings: "Réservations à venir", scheduled: "Confirmés à venir", reminders: "Les confirmations et rappels à 24 heures nécessitent un expéditeur Resend configuré.", plan: "Abonnez-vous pour activer Booking AI", planText: "La page publique exige un forfait Booking AI actif. Le paiement actuel accepte le XAF.", noPlan: "Aucun abonnement Booking AI actif.", startPlan: "Choisir le forfait Starter", billing: "Forfait Starter mensuel en XAF",
  },
} as const;

function dateLabel(value: string, locale: Locale, timezone: string) {
  return new Intl.DateTimeFormat(locale === "fr" ? "fr-FR" : "en-US", { dateStyle: "medium", timeStyle: "short", timeZone: timezone }).format(new Date(value));
}

function businessDate(value: Date, timezone: string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(value).map(part => [part.type, part.value]));
  return String(parts.year) + "-" + String(parts.month) + "-" + String(parts.day);
}

export async function BookingWorkspace({ locale = "en" }: { locale?: Locale }) {
  const fr = locale === "fr";
  const t = text[locale];
  if (!getSupabaseConfig()) return <main className="auth-page"><section className="auth-card"><p className="eyebrow">CYFER / BOOKING AI</p><h1>{t.setup}</h1><p>{t.setupText}</p><Link className="button button-outline" href={fr ? "/fr" : "/"}>{t.back}</Link></section></main>;
  const supabase = await createSupabaseServerClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (authError || typeof userId !== "string") redirect(fr ? "/fr/login" : "/login");
  const { data: memberships, error: memberError } = await supabase.from("organization_members").select("organization_id,role").eq("user_id", userId).limit(1);
  if (memberError) return <main className="auth-page"><section className="auth-card"><h1>{t.unavailable}</h1><p>{t.error}</p></section></main>;
  const membership = memberships?.[0];
  if (!membership) redirect(fr ? "/fr/onboarding" : "/onboarding");
  const [{ data: organization, error: orgError }, { data: access, error: accessError }] = await Promise.all([
    supabase.from("organizations").select("id,name,slug,default_currency,status").eq("id", membership.organization_id).maybeSingle(),
    supabase.rpc("has_product_access", { p_organization_id: membership.organization_id, p_product_id: "booking" }),
  ]);
  if (orgError || accessError || !organization) return <main className="auth-page"><section className="auth-card"><h1>{t.unavailable}</h1><p>{t.error}</p></section></main>;
  const canManage = membership.role === "owner" || membership.role === "admin";
  const { data: starter } = access === true ? { data: null } : await supabase.from("plans").select("id,amount_minor").eq("product_id", "booking").eq("tier", "starter").eq("currency", "XAF").eq("cadence", "monthly").eq("is_active", true).maybeSingle();
  if (access !== true) return <main className="auth-page"><section className="auth-card"><p className="eyebrow">CYFER / BOOKING AI</p><h1>{t.plan}</h1><p>{t.planText}</p>{starter && canManage && <p className="desk-price">{t.billing}: {new Intl.NumberFormat(fr ? "fr-FR" : "en-US", { style: "currency", currency: "XAF", maximumFractionDigits: 0 }).format(Number(starter.amount_minor))}</p>}{starter && canManage && <CheckoutButton organizationId={membership.organization_id} planId={starter.id} locale={locale}>{t.startPlan}</CheckoutButton>}<p>{t.noPlan}</p><Link className="button button-outline" href={fr ? "/fr/dashboard" : "/dashboard"}>{t.dashboard}</Link></section></main>;

  const currentTime = new Date();
  const currentIso = currentTime.toISOString();
  const calendarLimit = new Date(currentTime.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const [{ data: profile }, { data: services }, { data: rules }, { data: appointments }, { count: upcomingCount }, { data: calendarAppointments }, { count: confirmedCount }] = await Promise.all([
    supabase.from("booking_profiles").select("public_slug,timezone,currency").eq("organization_id", membership.organization_id).maybeSingle(),
    supabase.from("services").select("id,name,description,duration_minutes,price_minor,currency,active").eq("organization_id", membership.organization_id).order("created_at", { ascending: false }).limit(50),
    supabase.from("availability_rules").select("weekday,starts_local,ends_local").eq("organization_id", membership.organization_id).eq("active", true).order("weekday"),
    supabase.from("appointments").select("id,service_id,customer_name,customer_email,customer_phone,starts_at,ends_at,status,customer_note").eq("organization_id", membership.organization_id).gte("starts_at", new Date(currentTime.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString()).order("starts_at").limit(100),
    supabase.from("appointments").select("id", { count: "exact", head: true }).eq("organization_id", membership.organization_id).gte("starts_at", currentIso).in("status", ["confirmed", "pending"]),
    supabase.from("appointments").select("id,service_id,customer_name,starts_at", { count: "exact" }).eq("organization_id", membership.organization_id).eq("status", "confirmed").gte("starts_at", currentIso).lt("starts_at", calendarLimit).order("starts_at").limit(200),
    supabase.from("appointments").select("id", { count: "exact", head: true }).eq("organization_id", membership.organization_id).eq("status", "confirmed").gte("starts_at", currentIso),
  ]);
  const bookingProfile = profile as Profile | null;
  const serviceRows = (services ?? []) as Service[];
  const ruleRows = ((rules ?? []) as Rule[]).map(rule => ({ ...rule, starts_local: rule.starts_local.slice(0, 5), ends_local: rule.ends_local.slice(0, 5) }));
  const appointmentRows = (appointments ?? []) as Appointment[];
  const timezone = bookingProfile?.timezone ?? "Africa/Douala";
  const today = businessDate(new Date(), timezone);
  const calendarDays = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(today + "T00:00:00.000Z");
    date.setUTCDate(date.getUTCDate() + index);
    return date.toISOString().slice(0, 10);
  });
  const appointmentsByDate = new Map(calendarDays.map(day => [day, (calendarAppointments ?? []).filter(item => businessDate(new Date(item.starts_at), timezone) === day)]));
  const publicUrl = bookingProfile ? (process.env.NEXT_PUBLIC_APP_URL ?? "") + "/booking/" + bookingProfile.public_slug + (fr ? "?lang=fr" : "") : "";
  const serviceNames = new Map(serviceRows.map(service => [service.id, service.name]));

  return <main className="booking-workspace">
    <header className="booking-workspace-header"><Link href={fr ? "/fr" : "/"}><Image src="/brand/cyfer-logo-original.png" alt="CYFER — Your Technological Secret Weapon" width={1536} height={1024} priority /></Link><div><Link href={fr ? "/fr/dashboard" : "/dashboard"}>{t.dashboard}</Link><form action={signOutAction}><button>{t.signOut}</button></form></div></header>
    <div className="booking-workspace-content">
      <section className="booking-workspace-hero"><div><p className="eyebrow">CYFER / BOOKING AI</p><h1>{t.name}</h1><p>{t.subtitle}</p></div><Link className="button button-outline" href={fr ? "/fr" : "/"}>{t.home}</Link></section>
      <section className="booking-metrics"><article><span>{t.bookings}</span><strong>{upcomingCount ?? 0}</strong></article><article><span>{t.services}</span><strong>{serviceRows.filter(service => service.active).length}</strong></article><article><span>{t.scheduled}</span><strong>{confirmedCount ?? 0}</strong></article></section>
      <section className="booking-panel"><div className="booking-panel-heading"><div><p className="eyebrow">{t.profile.toUpperCase()}</p><h2>{t.setupTitle}</h2></div>{bookingProfile && <a className="button button-small button-outline" href={publicUrl} target="_blank" rel="noreferrer">{t.publicPage} ↗</a>}</div><p>{t.setupHint}</p>{canManage && <BookingProfileForm key={bookingProfile?.public_slug ?? "new"} organizationId={membership.organization_id} orgSlug={organization.slug} slug={bookingProfile?.public_slug ?? ""} timezone={bookingProfile?.timezone ?? "Africa/Douala"} currency={bookingProfile?.currency ?? organization.default_currency} locale={locale} />}</section>
      <div className="booking-two-column">
        <section className="booking-panel"><div className="booking-panel-heading"><div><p className="eyebrow">{t.services.toUpperCase()}</p><h2>{t.services}</h2></div><span>{serviceRows.length}</span></div>{canManage && bookingProfile && <details className="booking-create"><summary>{t.addService}</summary><BookingServiceForm organizationId={membership.organization_id} currency={bookingProfile.currency} locale={locale} /> </details>}{!bookingProfile && <p className="booking-empty">{t.setupHint}</p>}<div className="booking-service-list">{serviceRows.map(service => <article key={service.id} className={!service.active ? "booking-service-inactive" : ""}><div><strong>{service.name}</strong><p>{service.description || (service.duration_minutes + " min")}</p></div><div><b>{new Intl.NumberFormat(fr ? "fr-FR" : "en-US", { style: "currency", currency: service.currency, maximumFractionDigits: service.currency === "XAF" ? 0 : 2 }).format(Number(service.price_minor) / (service.currency === "XAF" ? 1 : 100))}</b><small>{service.active ? (fr ? "Visible" : "Published") : (fr ? "Masqué" : "Hidden")}</small></div></article>)}{!serviceRows.length && <p className="booking-empty">{t.noServices}</p>}</div></section>
        <section className="booking-panel"><div className="booking-panel-heading"><div><p className="eyebrow">{t.hours.toUpperCase()}</p><h2>{t.hours}</h2></div></div>{canManage && bookingProfile && <BookingAvailabilityForm key={JSON.stringify(ruleRows)} organizationId={membership.organization_id} rules={ruleRows} locale={locale} />}{!bookingProfile && <p className="booking-empty">{t.setupHint}</p>}</section>
      </div>
      {bookingProfile && <section className="booking-panel"><div className="booking-panel-heading"><div><p className="eyebrow">{t.embed.toUpperCase()}</p><h2>{t.embed}</h2></div></div><p>{t.embedHint}</p><pre className="booking-embed-code">{"<iframe src=\"" + publicUrl + "\" title=\"CYFER Booking\" loading=\"lazy\" style=\"width:100%;min-height:760px;border:0;border-radius:16px\"></iframe>"}</pre><a className="booking-public-link" href={publicUrl} target="_blank" rel="noreferrer">{publicUrl}</a></section>}
      <section className="booking-panel"><div className="booking-panel-heading"><div><p className="eyebrow">{(fr ? "CALENDRIER" : "CALENDAR")}</p><h2>{fr ? "Les sept prochains jours" : "Next seven days"}</h2></div></div><div className="booking-calendar">{calendarDays.map(day => <article className="booking-calendar-day" key={day}><h3>{new Intl.DateTimeFormat(fr ? "fr-FR" : "en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(day + "T12:00:00Z"))}</h3>{(appointmentsByDate.get(day) ?? []).map(item => <div className="booking-calendar-event" key={item.id}><strong>{new Intl.DateTimeFormat(fr ? "fr-FR" : "en-US", { timeStyle: "short", timeZone: timezone }).format(new Date(item.starts_at))} · {item.customer_name}</strong><small>{serviceNames.get(item.service_id) ?? "—"}</small></div>)}{!(appointmentsByDate.get(day) ?? []).length && <p>—</p>}</article>)}</div></section>
      <section className="booking-panel"><div className="booking-panel-heading"><div><p className="eyebrow">{t.appointments.toUpperCase()}</p><h2>{t.appointments}</h2></div></div><div className="booking-appointment-list">{appointmentRows.map(appointment => <article className="booking-appointment-card" key={appointment.id}><div className="booking-appointment-main"><div><strong>{appointment.customer_name}</strong><small>{appointment.customer_email}{appointment.customer_phone ? " · " + appointment.customer_phone : ""}</small></div><div><strong>{serviceNames.get(appointment.service_id) ?? "—"}</strong><small>{dateLabel(appointment.starts_at, locale, timezone)} – {new Intl.DateTimeFormat(fr ? "fr-FR" : "en-US", { timeStyle: "short", timeZone: timezone }).format(new Date(appointment.ends_at))}</small></div></div>{appointment.customer_note && <p>{appointment.customer_note}</p>}<span className={"booking-appointment-status status-" + appointment.status}>{appointment.status}</span>{canManage && ["pending", "confirmed"].includes(appointment.status) && <BookingAppointmentStatusForm organizationId={membership.organization_id} appointmentId={appointment.id} status={appointment.status} locale={locale} />}</article>)}{!appointmentRows.length && <p className="booking-empty">{t.noAppointments}</p>}</div></section>
      <p className="booking-footnote">{t.reminders}</p>
    </div>
  </main>;
}
