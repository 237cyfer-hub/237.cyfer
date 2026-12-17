import "server-only";

import { getSupabaseConfig } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function getMarketingOrganizationContext(organizationId: string, requireManager = false) {
  if (!getSupabaseConfig()) return null;
  const supabase = await createSupabaseServerClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (claimsError || typeof userId !== "string") return null;
  const { data: membership, error: memberError } = await supabase.from("organization_members")
    .select("organization_id, role").eq("organization_id", organizationId).eq("user_id", userId).maybeSingle();
  if (memberError || !membership || (requireManager && membership.role !== "owner" && membership.role !== "admin")) return null;
  const { data: allowed, error: accessError } = await supabase.rpc("has_product_access", {
    p_organization_id: organizationId, p_product_id: "marketing-ai",
  });
  if (accessError || allowed !== true) return null;
  return { supabase, userId, membership };
}
