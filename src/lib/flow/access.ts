import "server-only";

import { getSupabaseConfig } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function getFlowOrganizationContext(organizationId: string, requireManager = false) {
  if (!getSupabaseConfig()) return null;
  const supabase = await createSupabaseServerClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (claimsError || typeof userId !== "string") return null;
  const { data: membership, error: memberError } = await supabase.from("organization_members")
    .select("organization_id,role").eq("organization_id", organizationId).eq("user_id", userId).maybeSingle();
  if (memberError || !membership || (requireManager && membership.role !== "owner" && membership.role !== "admin")) return null;
  const { data: access, error: accessError } = await supabase.rpc("has_product_access", { p_organization_id: organizationId, p_product_id: "flow" });
  if (accessError || access !== true) return null;
  return { supabase, userId, membership };
}

export async function getFlowWorkflowContext(workflowId: string, requireManager = true) {
  if (!getSupabaseConfig()) return null;
  const supabase = await createSupabaseServerClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (claimsError || typeof userId !== "string") return null;
  const { data: workflow, error: workflowError } = await supabase.from("workflows")
    .select("id,organization_id,enabled,trigger_type,public_key,trigger_config,revision,archived_at")
    .eq("id", workflowId).maybeSingle();
  if (workflowError || !workflow) return null;
  const context = await getFlowOrganizationContext(workflow.organization_id, requireManager);
  if (!context) return null;
  return { ...context, workflow, userId };
}
