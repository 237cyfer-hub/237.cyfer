import "server-only";

import { getSupabaseConfig } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function getBookingOrganizationContext(organizationId: string, requireManager = false) {
  if (!getSupabaseConfig()) return null;
  const supabase = await createSupabaseServerClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (authError || typeof userId !== "string") return null;
  const { data: member, error: memberError } = await supabase.from("organization_members")
    .select("organization_id,role").eq("organization_id", organizationId).eq("user_id", userId).maybeSingle();
  if (memberError || !member || (requireManager && member.role !== "owner" && member.role !== "admin")) return null;
  const { data: access, error: accessError } = await supabase.rpc("has_product_access", { p_organization_id: organizationId, p_product_id: "booking" });
  if (accessError || access !== true) return null;
  return { supabase, userId, member };
}

export async function getBookingAppointmentContext(appointmentId: string, requireManager = true) {
  if (!getSupabaseConfig()) return null;
  const supabase = await createSupabaseServerClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || typeof claims?.claims?.sub !== "string") return null;
  const { data: appointment, error } = await supabase.from("appointments")
    .select("id,organization_id,status,starts_at,ends_at").eq("id", appointmentId).maybeSingle();
  if (error || !appointment) return null;
  const context = await getBookingOrganizationContext(appointment.organization_id, requireManager);
  if (!context) return null;
  return { ...context, appointment };
}
