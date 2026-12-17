import "server-only";

import { getSupabaseConfig } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function getAssistantOrganizationContext(organizationId: string, requireManager = false) {
  if (!getSupabaseConfig()) return null;
  const supabase = await createSupabaseServerClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (claimsError || typeof userId !== "string") return null;
  const { data: membership, error: membershipError } = await supabase.from("organization_members")
    .select("organization_id, role")
    .eq("organization_id", organizationId)
    .eq("user_id", userId)
    .maybeSingle();
  if (membershipError || !membership || (requireManager && membership.role !== "owner" && membership.role !== "admin")) return null;
  const { data: allowed, error: accessError } = await supabase.rpc("has_product_access", {
    p_organization_id: organizationId,
    p_product_id: "assistant",
  });
  if (accessError || allowed !== true) return null;
  return { supabase, userId, membership };
}

export async function getAssistantRecordContext(assistantId: string, requireManager = false) {
  if (!getSupabaseConfig()) return null;
  const supabase = await createSupabaseServerClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (claimsError || typeof userId !== "string") return null;
  const { data: assistant, error: assistantError } = await supabase.from("assistants")
    .select("id, organization_id, status, public_key, name, allowed_domains")
    .eq("id", assistantId)
    .maybeSingle();
  if (assistantError || !assistant) return null;
  const context = await getAssistantOrganizationContext(assistant.organization_id, requireManager);
  if (!context) return null;
  return { ...context, assistant };
}
