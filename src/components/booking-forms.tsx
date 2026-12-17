"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  replaceBookingAvailabilityAction, saveBookingProfileAction, saveBookingServiceAction,
  setBookingAppointmentStatusAction, type BookingActionState,
} from "@/app/actions/booking";

type Locale = "en" | "fr";
const weekdays = [
  ["Sunday", "Dimanche"], ["Monday", "Lundi"], ["Tuesday", "Mardi"], ["Wednesday", "Mercredi"],
  ["Thursday", "Jeudi"], ["Friday", "Vendredi"], ["Saturday", "Samedi"],
] as const;
type Service = { id: string; name: string; description: string; duration_minutes: number; price_minor: number | string; currency: string; active: boolean };
type Rule = { weekday: number; starts_local: string; ends_local: string };

function Message({ state }: { state: BookingActionState }) {
  return state.message ? <p className={state.success ? "form-success" : "form-error"} role="status">{state.message}</p> : null;
}

export function BookingProfileForm({ organizationId, orgSlug, slug, timezone, currency, locale }: {
  organizationId: string; orgSlug: string; slug: string; timezone: string; currency: string; locale: Locale;
}) {
  const [state, action, pending] = useActionState(saveBookingProfileAction, {});
  const fr = locale === "fr";
  return <form action={action} className="booking-settings-form">
    <input type="hidden" name="organizationId" value={organizationId} /><input type="hidden" name="locale" value={locale} />
    <label>{fr ? "Adresse publique" : "Public address"}<span className="booking-slug-field"><b>/booking/</b><input name="slug" required minLength={3} maxLength={50} pattern="[a-z0-9][a-z0-9-]*[a-z0-9]" defaultValue={slug || orgSlug} /></span></label>
    <label>{fr ? "Fuseau horaire" : "Timezone"}<input name="timezone" required maxLength={80} defaultValue={timezone || "Africa/Douala"} placeholder="Africa/Douala" /></label>
    <label>{fr ? "Devise" : "Currency"}<select name="currency" defaultValue={currency || "XAF"}><option value="XAF">XAF</option><option value="EUR">EUR</option><option value="USD">USD</option></select></label>
    <button className="button button-primary" disabled={pending}>{pending ? (fr ? "Enregistrement…" : "Saving…") : (fr ? "Enregistrer le profil" : "Save profile")}</button>
    <Message state={state} />
  </form>;
}

export function BookingServiceForm({ organizationId, currency, locale, service }: {
  organizationId: string; currency: string; locale: Locale; service?: Service;
}) {
  const [state, action, pending] = useActionState(saveBookingServiceAction, {});
  const [selectedCurrency, setSelectedCurrency] = useState(service?.currency ?? currency);
  const fr = locale === "fr";
  const amount = Number(service?.price_minor ?? 0) / ((service?.currency ?? currency) === "XAF" ? 1 : 100);
  return <form action={action} className="booking-service-form">
    <input type="hidden" name="organizationId" value={organizationId} /><input type="hidden" name="locale" value={locale} />
    <input type="hidden" name="serviceId" value={service?.id ?? ""} />
    <label>{fr ? "Nom du service" : "Service name"}<input name="name" required minLength={2} maxLength={120} defaultValue={service?.name ?? ""} /></label>
    <label>{fr ? "Description" : "Description"}<input name="description" maxLength={500} defaultValue={service?.description ?? ""} /></label>
    <div className="booking-form-row">
      <label>{fr ? "Durée" : "Duration"}<select name="durationMinutes" defaultValue={service?.duration_minutes ?? 30}>{[15, 30, 45, 60, 90, 120, 180, 240, 480].map(n => <option value={n} key={n}>{n} min</option>)}</select></label>
      <label>{fr ? "Prix" : "Price"}<input name="priceMajor" type="number" min="0" step={selectedCurrency === "XAF" ? "1" : "0.01"} defaultValue={amount} required /></label>
      <label>{fr ? "Devise" : "Currency"}<select name="currency" value={selectedCurrency} onChange={event => setSelectedCurrency(event.target.value)}>{["XAF", "EUR", "USD"].map(item => <option key={item}>{item}</option>)}</select></label>
    </div>
    <input type="hidden" name="active" value="false" /><label className="booking-inline-check"><input type="checkbox" name="active" value="true" defaultChecked={service?.active ?? true} />{fr ? "Service visible aux clients" : "Show this service to customers"}</label>
    <button className="button button-outline" disabled={pending}>{pending ? (fr ? "Enregistrement…" : "Saving…") : (service ? (fr ? "Mettre à jour" : "Update service") : (fr ? "Ajouter le service" : "Add service"))}</button>
    <Message state={state} />
  </form>;
}

export function BookingAvailabilityForm({ organizationId, rules, locale }: {
  organizationId: string; rules: Rule[]; locale: Locale;
}) {
  const [state, action, pending] = useActionState(replaceBookingAvailabilityAction, {});
  const active = new Map(rules.map(rule => [rule.weekday, rule]));
  const [enabled, setEnabled] = useState(() => new Set(active.keys()));
  const [hours, setHours] = useState(() => Object.fromEntries(weekdays.map((_, day) => {
    const rule = active.get(day);
    return [day, { starts: rule?.starts_local ?? "09:00", ends: rule?.ends_local ?? "17:00" }];
  })));
  const fr = locale === "fr";
  const serialized = JSON.stringify(weekdays.flatMap((_, weekday) => enabled.has(weekday) ? [{
    weekday, startsLocal: hours[weekday as keyof typeof hours].starts, endsLocal: hours[weekday as keyof typeof hours].ends,
  }] : []));
  function toggle(day: number, checked: boolean) {
    setEnabled(current => { const next = new Set(current); if (checked) next.add(day); else next.delete(day); return next; });
  }
  function update(day: number, field: "starts" | "ends", value: string) {
    setHours(current => ({ ...current, [day]: { ...current[day as keyof typeof current], [field]: value } }));
  }
  return <form action={action} className="booking-hours-form">
    <input type="hidden" name="organizationId" value={organizationId} /><input type="hidden" name="locale" value={locale} />
    <input type="hidden" name="rules" value={serialized} />
    <div className="booking-weekly-hours">{weekdays.map(([en, french], weekday) => {
      const dayHours = hours[weekday as keyof typeof hours];
      return <div className="booking-weekday" key={en}>
        <label className="booking-inline-check"><input type="checkbox" checked={enabled.has(weekday)} onChange={event => toggle(weekday, event.target.checked)} />{fr ? french : en}</label>
        <label>{fr ? "De" : "From"}<input type="time" step={900} disabled={!enabled.has(weekday)} value={dayHours.starts} onChange={event => update(weekday, "starts", event.target.value)} /></label>
        <label>{fr ? "À" : "To"}<input type="time" step={900} disabled={!enabled.has(weekday)} value={dayHours.ends} onChange={event => update(weekday, "ends", event.target.value)} /></label>
      </div>;
    })}</div>
    <button className="button button-primary" disabled={pending}>{pending ? (fr ? "Enregistrement…" : "Saving…") : (fr ? "Enregistrer les horaires" : "Save weekly hours")}</button>
    <Message state={state} />
  </form>;
}

export function BookingAppointmentStatusForm({ organizationId, appointmentId, status, locale }: {
  organizationId: string; appointmentId: string; status: string; locale: Locale;
}) {
  const [state, action, pending] = useActionState(setBookingAppointmentStatusAction, {});
  const fr = locale === "fr";
  const statusText: Record<string, string> = fr
    ? { confirmed: "Confirmé", cancelled: "Annulé", completed: "Terminé", no_show: "Absent" }
    : { confirmed: "Confirmed", cancelled: "Cancelled", completed: "Completed", no_show: "No show" };
  return <form action={action} className="booking-status-form">
    <input type="hidden" name="organizationId" value={organizationId} /><input type="hidden" name="appointmentId" value={appointmentId} /><input type="hidden" name="locale" value={locale} />
    <select name="status" defaultValue={status}>{Object.entries(statusText).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
    <button className="button button-small button-outline" disabled={pending}>{fr ? "Enregistrer" : "Save"}</button>
    <Message state={state} />
  </form>;
}

type PublicService = { id: string; name: string; description: string; duration_minutes: number; price_minor: number | string; currency: string };
type PublicSlot = { starts_at: string; ends_at: string };

export function PublicBookingForm({ slug, services, timezone, locale, minDate, maxDate }: {
  slug: string; services: PublicService[]; timezone: string; locale: Locale; minDate: string; maxDate: string;
}) {
  const router = useRouter();
  const [serviceId, setServiceId] = useState(services[0]?.id ?? "");
  const [date, setDate] = useState(minDate);
  const [availability, setAvailability] = useState<{ key: string; slots: PublicSlot[]; error: string } | null>(null);
  const [slotStart, setSlotStart] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState<{ manageUrl: string; emailSent: boolean | null } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const requestKey = useRef<string | null>(null);
  const fr = locale === "fr";
  const availabilityKey = serviceId + ":" + date;
  const currentAvailability = availability?.key === availabilityKey ? availability : null;
  const slots = currentAvailability?.slots ?? [];
  const loadingSlots = !currentAvailability;

  useEffect(() => {
    if (!serviceId || !date) return;
    let cancelled = false;
    fetch("/api/booking/" + encodeURIComponent(slug) + "/availability?serviceId=" + encodeURIComponent(serviceId) + "&date=" + encodeURIComponent(date), { cache: "no-store" })
      .then(async response => {
        const payload = await response.json() as { slots?: PublicSlot[]; error?: string };
        if (!response.ok) throw new Error(payload.error || "Could not load available times.");
        if (!cancelled) setAvailability({ key: availabilityKey, slots: payload.slots ?? [], error: "" });
      })
      .catch(reason => { if (!cancelled) setAvailability({ key: availabilityKey, slots: [], error: reason instanceof Error ? reason.message : "Could not load available times." }); });
    return () => { cancelled = true; };
  }, [slug, serviceId, date, availabilityKey]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || !slotStart || !slots.some(slot => slot.starts_at === slotStart)) return;
    const form = new FormData(event.currentTarget);
    setSubmitting(true); setError("");
    requestKey.current ??= window.crypto.randomUUID();
    try {
      const response = await fetch("/api/booking/" + encodeURIComponent(slug) + "/appointments", {
        method: "POST", headers: { "content-type": "application/json", "idempotency-key": requestKey.current },
        body: JSON.stringify({
          serviceId, startsAt: slotStart, name: String(form.get("name") ?? ""), email: String(form.get("email") ?? ""),
          phone: String(form.get("phone") ?? ""), note: String(form.get("note") ?? ""), website: String(form.get("website") ?? ""), consent: form.get("consent") === "on", locale,
        }),
      });
      const payload = await response.json() as { manageUrl?: string; emailSent?: boolean | null; error?: string };
      if (!response.ok || !payload.manageUrl) throw new Error(payload.error || "Could not complete this booking.");
      setSuccess({ manageUrl: payload.manageUrl, emailSent: payload.emailSent ?? null });
      requestKey.current = null;
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not complete this booking.");
    } finally { setSubmitting(false); }
  }
  function money(value: number | string, currency: string) {
    const major = Number(value) / (currency === "XAF" ? 1 : 100);
    return new Intl.NumberFormat(fr ? "fr-FR" : "en-US", { style: "currency", currency, maximumFractionDigits: currency === "XAF" ? 0 : 2 }).format(major);
  }
  function slotLabel(value: string) {
    return new Intl.DateTimeFormat(fr ? "fr-FR" : "en-US", { timeStyle: "short", timeZone: timezone }).format(new Date(value));
  }
  if (success) return <section className="booking-success" role="status">
    <span className="booking-success-check">✓</span><h2>{fr ? "Votre rendez-vous est confirmé" : "Your appointment is confirmed"}</h2>
    <p>{success.emailSent === true ? (fr ? "Un e-mail de confirmation vous a été envoyé." : "A confirmation email has been sent.") : (fr ? "Gardez ce lien privé pour modifier ou annuler votre rendez-vous." : "Keep this private link to change or cancel your appointment.")}</p>
    <a className="button button-primary" href={success.manageUrl}>{fr ? "Gérer mon rendez-vous" : "Manage my appointment"}</a>
  </section>;

  return <form className="booking-public-form" onSubmit={submit}>
    <div className="booking-form-row">
      <label>{fr ? "Service" : "Service"}<select required value={serviceId} onChange={event => { setServiceId(event.target.value); setSlotStart(""); }} >{services.map(service => <option value={service.id} key={service.id}>{service.name} · {service.duration_minutes} min · {money(service.price_minor, service.currency)}</option>)}</select></label>
      <label>{fr ? "Date" : "Date"}<input type="date" required min={minDate} max={maxDate} value={date} onChange={event => { setDate(event.target.value); setSlotStart(""); }} /></label>
    </div>
    <fieldset className="booking-slot-fieldset"><legend>{fr ? "Heure disponible" : "Available time"}</legend>
      {loadingSlots ? <p>{fr ? "Recherche des horaires…" : "Checking available times…"}</p> : currentAvailability?.error ? <p className="form-error">{currentAvailability.error}</p> : !slots.length ? <p>{fr ? "Aucun horaire disponible ce jour-là." : "No available times on this date."}</p> : <div className="booking-slot-grid">{slots.map(slot => <label key={slot.starts_at} className="booking-slot-choice"><input type="radio" name="slot" value={slot.starts_at} checked={slotStart === slot.starts_at} onChange={() => setSlotStart(slot.starts_at)} /><span>{slotLabel(slot.starts_at)}</span></label>)}</div>}
    </fieldset>
    <div className="booking-form-row">
      <label>{fr ? "Votre nom" : "Your name"}<input name="name" required minLength={2} maxLength={160} autoComplete="name" /></label>
      <label>{fr ? "E-mail" : "Email"}<input name="email" type="email" required maxLength={254} autoComplete="email" /></label>
    </div>
    <div className="booking-form-row">
      <label>{fr ? "Téléphone (facultatif)" : "Phone (optional)"}<input name="phone" type="tel" maxLength={50} autoComplete="tel" /></label>
      <label>{fr ? "Note (facultatif)" : "Note (optional)"}<input name="note" maxLength={1000} /></label>
    </div>
    <label className="booking-honeypot" aria-hidden="true">Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
    <label className="booking-consent"><input name="consent" type="checkbox" required />{fr ? "J’accepte que ces informations soient utilisées pour organiser et confirmer ce rendez-vous." : "I agree that this information may be used to arrange and confirm this appointment."}</label>
    {error && <p className="form-error" role="alert">{error}</p>}
    <button className="button button-primary" disabled={submitting || !slotStart || loadingSlots}>{submitting ? (fr ? "Réservation…" : "Booking…") : (fr ? "Confirmer le rendez-vous" : "Confirm appointment")}</button>
  </form>;
}

export function PublicBookingManageForm({ slug, token, serviceId, timezone, currentStart, locale }: {
  slug: string; token: string; serviceId: string; timezone: string; currentStart: string; locale: Locale;
}) {
  const [action, setAction] = useState<"cancel" | "reschedule">("cancel");
  const [date, setDate] = useState(() => new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(new Date(currentStart)));
  const [availability, setAvailability] = useState<{ key: string; slots: PublicSlot[]; error: string } | null>(null);
  const [newStart, setNewStart] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const fr = locale === "fr";
  const availabilityKey = action === "reschedule" ? serviceId + ":" + date : "";
  const currentAvailability = availability?.key === availabilityKey ? availability : null;
  const slots = currentAvailability?.slots ?? [];
  useEffect(() => {
    if (action !== "reschedule" || !date) return;
    let cancelled = false;
    fetch("/api/booking/" + encodeURIComponent(slug) + "/availability?serviceId=" + encodeURIComponent(serviceId) + "&date=" + encodeURIComponent(date), { cache: "no-store" })
      .then(async response => {
        const payload = await response.json() as { slots?: PublicSlot[]; error?: string };
        if (!response.ok) throw new Error(payload.error || "Could not load availability.");
        if (!cancelled) setAvailability({ key: availabilityKey, slots: payload.slots ?? [], error: "" });
      }).catch(reason => { if (!cancelled) setAvailability({ key: availabilityKey, slots: [], error: reason instanceof Error ? reason.message : "Could not load availability." }); });
    return () => { cancelled = true; };
  }, [action, date, serviceId, slug, availabilityKey]);
  async function send(actionValue: "cancel" | "reschedule") {
    if (actionValue === "cancel" && !window.confirm(fr ? "Annuler ce rendez-vous ?" : "Cancel this appointment?")) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/booking/" + encodeURIComponent(slug) + "/manage", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, action: actionValue, ...(actionValue === "reschedule" ? { startsAt: newStart } : {}) }),
      });
      const payload = await response.json() as { status?: string; error?: string };
      if (!response.ok) throw new Error(payload.error || "Could not update your appointment.");
      setMessage(actionValue === "cancel" ? (fr ? "Votre rendez-vous a été annulé." : "Your appointment has been cancelled.") : (fr ? "Votre rendez-vous a été déplacé." : "Your appointment has been rescheduled."));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update your appointment.");
    } finally { setBusy(false); }
  }
  const todayParts = Object.fromEntries(new Intl.DateTimeFormat("en", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date()).map(item => [item.type, item.value]));
  const minDate = String(todayParts.year) + "-" + String(todayParts.month) + "-" + String(todayParts.day);
  const slotLabel = (value: string) => new Intl.DateTimeFormat(fr ? "fr-FR" : "en-US", { dateStyle: "medium", timeStyle: "short", timeZone: timezone }).format(new Date(value));
  if (message) return <section className="booking-success" role="status"><span className="booking-success-check">✓</span><h2>{message}</h2><p>{fr ? "Un e-mail de mise à jour a été envoyé s’il est configuré." : "An update email was sent if delivery is configured."}</p></section>;
  return <section className="booking-manage-form">
    <p>{fr ? "Choisissez une modification. Les changements ne sont appliqués qu’après confirmation." : "Choose a change. It is applied only after you confirm."}</p>
    <label className="booking-manage-option"><input type="radio" checked={action === "cancel"} onChange={() => setAction("cancel")} />{fr ? "Annuler le rendez-vous" : "Cancel appointment"}</label>
    <label className="booking-manage-option"><input type="radio" checked={action === "reschedule"} onChange={() => setAction("reschedule")} />{fr ? "Choisir un autre horaire" : "Choose another time"}</label>
    {action === "reschedule" && <>
      <label>{fr ? "Nouvelle date" : "New date"}<input type="date" min={minDate} value={date} onChange={event => { setDate(event.target.value); setNewStart(""); }} /></label>
      {currentAvailability?.error && <p className="form-error">{currentAvailability.error}</p>}
      <div className="booking-slot-grid">{slots.map(slot => <label key={slot.starts_at} className="booking-slot-choice"><input type="radio" name="reschedule-slot" checked={newStart === slot.starts_at} onChange={() => setNewStart(slot.starts_at)} /><span>{slotLabel(slot.starts_at)}</span></label>)}</div>
    </>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <button className="button button-primary" disabled={busy || (action === "reschedule" && !newStart)} onClick={() => void send(action)}>{busy ? (fr ? "Mise à jour…" : "Updating…") : action === "cancel" ? (fr ? "Confirmer l’annulation" : "Confirm cancellation") : (fr ? "Confirmer le nouvel horaire" : "Confirm new time")}</button>
  </section>;
}
