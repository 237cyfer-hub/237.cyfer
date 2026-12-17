"use server";

import { revalidatePath } from "next/cache";
import { majorToMinor } from "@/lib/business-desk-validation";
import { getBookingOrganizationContext } from "@/lib/booking/access";
import { availabilityRulesSchema, bookingProfileSchema, bookingServiceSchema } from "@/lib/booking/validation";

export type BookingActionState = { message?: string; success?: boolean };
function isFrench(data: FormData) { return data.get("locale") === "fr"; }
function invalid(fr: boolean) { return { message: fr ? "Vérifiez les champs et réessayez." : "Check the fields and try again." }; }
function noAccess(fr: boolean) { return { message: fr ? "Un forfait Booking actif et un rôle administrateur sont requis." : "An active Booking plan and workspace administrator role are required." }; }
function refresh(fr: boolean) { revalidatePath(fr ? "/fr/booking/app" : "/booking/app"); }

export async function saveBookingProfileAction(_previous: BookingActionState | undefined, data: FormData): Promise<BookingActionState> {
  const fr = isFrench(data);
  const parsed = bookingProfileSchema.safeParse({ organizationId: data.get("organizationId"), slug: data.get("slug"), timezone: data.get("timezone"), currency: data.get("currency") });
  if (!parsed.success) return invalid(fr);
  const context = await getBookingOrganizationContext(parsed.data.organizationId, true);
  if (!context) return noAccess(fr);
  const { error } = await context.supabase.rpc("save_booking_profile", {
    p_organization_id: parsed.data.organizationId, p_slug: parsed.data.slug,
    p_timezone: parsed.data.timezone, p_currency: parsed.data.currency,
  });
  if (error) {
    console.error("booking_profile_save_failed", { code: error.code });
    return { message: error.code === "23505" ? (fr ? "Cette adresse est déjà utilisée." : "That public address is already in use.") : invalid(fr).message };
  }
  refresh(fr);
  return { message: fr ? "Profil de réservation enregistré." : "Booking profile saved.", success: true };
}

export async function saveBookingServiceAction(_previous: BookingActionState | undefined, data: FormData): Promise<BookingActionState> {
  const fr = isFrench(data);
  const rawServiceId = String(data.get("serviceId") ?? "");
  const currency = String(data.get("currency") ?? "XAF");
  const priceMinor = majorToMinor(Number(data.get("priceMajor")), currency);
  const parsed = bookingServiceSchema.safeParse({
    organizationId: data.get("organizationId"), serviceId: rawServiceId || undefined,
    name: data.get("name"), description: data.get("description") || "",
    durationMinutes: Number(data.get("durationMinutes")), priceMinor, currency,
    active: data.getAll("active").includes("true"),
  });
  if (!parsed.success) return invalid(fr);
  const context = await getBookingOrganizationContext(parsed.data.organizationId, true);
  if (!context) return noAccess(fr);
  const { error } = await context.supabase.rpc("save_booking_service", {
    p_organization_id: parsed.data.organizationId, p_service_id: parsed.data.serviceId ?? null,
    p_name: parsed.data.name, p_description: parsed.data.description,
    p_duration_minutes: parsed.data.durationMinutes, p_price_minor: parsed.data.priceMinor,
    p_currency: parsed.data.currency, p_active: parsed.data.active,
  });
  if (error) {
    console.error("booking_service_save_failed", { code: error.code });
    return invalid(fr);
  }
  refresh(fr);
  return { message: fr ? "Service enregistré." : "Service saved.", success: true };
}

export async function replaceBookingAvailabilityAction(_previous: BookingActionState | undefined, data: FormData): Promise<BookingActionState> {
  const fr = isFrench(data);
  let rules: unknown;
  try { rules = JSON.parse(String(data.get("rules") ?? "[]")); } catch { return invalid(fr); }
  const parsed = availabilityRulesSchema.safeParse({ organizationId: data.get("organizationId"), rules });
  if (!parsed.success) return invalid(fr);
  const context = await getBookingOrganizationContext(parsed.data.organizationId, true);
  if (!context) return noAccess(fr);
  const dbRules = parsed.data.rules.map(rule => ({ weekday: rule.weekday, starts_local: rule.startsLocal, ends_local: rule.endsLocal }));
  const { error } = await context.supabase.rpc("replace_booking_availability", { p_organization_id: parsed.data.organizationId, p_rules: dbRules });
  if (error) {
    console.error("booking_availability_save_failed", { code: error.code });
    return invalid(fr);
  }
  refresh(fr);
  return { message: fr ? "Horaires enregistrés." : "Availability saved.", success: true };
}

export async function setBookingAppointmentStatusAction(_previous: BookingActionState | undefined, data: FormData): Promise<BookingActionState> {
  const fr = isFrench(data);
  const organizationId = String(data.get("organizationId") ?? "");
  const appointmentId = String(data.get("appointmentId") ?? "");
  const status = String(data.get("status") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(appointmentId) || !["confirmed", "cancelled", "completed", "no_show"].includes(status)) return invalid(fr);
  const context = await getBookingOrganizationContext(organizationId, true);
  if (!context) return noAccess(fr);
  const { error } = await context.supabase.rpc("set_booking_appointment_status", { p_organization_id: organizationId, p_appointment_id: appointmentId, p_status: status });
  if (error) {
    console.error("booking_status_change_failed", { code: error.code });
    return { message: fr ? "Impossible de modifier le rendez-vous." : "Could not update the appointment." };
  }
  refresh(fr);
  return { message: fr ? "Rendez-vous mis à jour." : "Appointment updated.", success: true };
}
