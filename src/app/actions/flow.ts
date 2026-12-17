"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { flowWebhookSecretHash } from "@/lib/flow/core";
import { getFlowOrganizationContext, getFlowWorkflowContext } from "@/lib/flow/access";
import { parseFlowDefinition, sanitizeFlowPayload } from "@/lib/flow/validation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export type FlowActionState = { message?: string; success?: boolean; webhookSecret?: string; publicKey?: string; runStatus?: string };

function isFrench(formData: FormData) { return formData.get("locale") === "fr"; }

function unpackRpcRow(value: unknown) {
  if (Array.isArray(value)) return value[0] as Record<string, unknown> | undefined;
  return value && typeof value === "object" ? value as Record<string, unknown> : undefined;
}

export async function saveFlowWorkflowAction(_previous: FlowActionState | undefined, formData: FormData): Promise<FlowActionState> {
  const fr = isFrench(formData);
  const definition = parseFlowDefinition(formData);
  if (!definition) return { message: fr ? "Vérifiez le déclencheur et les étapes du flux." : "Check the workflow trigger and steps." };
  const context = await getFlowOrganizationContext(definition.organizationId, true);
  if (!context) return { message: fr ? "Un forfait Flow actif et un rôle administrateur sont requis." : "An active Flow subscription and workspace administrator role are required." };

  let oneTimeSecret: string | undefined;
  let secretHash: string | null = null;
  if (definition.triggerType === "webhook" && !definition.workflowId) {
    const appSecret = process.env.APP_SECRET;
    if (!appSecret || appSecret.length < 32) return { message: fr ? "Le secret serveur Flow n’est pas configuré." : "The server-side Flow secret is not configured." };
    oneTimeSecret = randomBytes(32).toString("base64url");
    secretHash = flowWebhookSecretHash(oneTimeSecret, appSecret);
  }
  const { data, error } = await context.supabase.rpc("save_flow_workflow", {
    p_organization_id: definition.organizationId,
    p_workflow_id: definition.workflowId,
    p_name: definition.name,
    p_description: definition.description,
    p_trigger_type: definition.triggerType,
    p_trigger_config: definition.triggerConfig,
    p_webhook_secret_hash: secretHash,
    p_enabled: definition.enabled,
    p_steps: definition.steps,
  });
  if (error) {
    console.error("flow_workflow_save_failed", { code: error.code });
    if (error.code === "P0001") return { message: fr ? "La limite de flux de votre forfait est atteinte." : "Your plan has reached its workflow limit." };
    return { message: fr ? "Impossible d’enregistrer ce flux. Vérifiez les données puis réessayez." : "Could not save this workflow. Check its configuration and try again." };
  }
  const row = unpackRpcRow(data);
  if (!row || typeof row.workflow_id !== "string" || typeof row.public_key !== "string") return { message: fr ? "Le flux a été enregistré, mais son identifiant est indisponible." : "The workflow was saved, but its identifier could not be returned." };
  revalidatePath(fr ? "/fr/flow/app" : "/flow/app");
  return {
    message: fr ? "Flux enregistré." : "Workflow saved.",
    success: true,
    ...(!definition.workflowId ? { publicKey: row.public_key } : {}),
    ...(oneTimeSecret ? { webhookSecret: oneTimeSecret } : {}),
  };
}

export async function setFlowEnabledAction(_previous: FlowActionState | undefined, formData: FormData): Promise<FlowActionState> {
  const fr = isFrench(formData);
  const organizationId = String(formData.get("organizationId") ?? "");
  const workflowId = String(formData.get("workflowId") ?? "");
  const enabled = formData.get("enabled") === "true";
  const context = await getFlowOrganizationContext(organizationId, true);
  if (!context || !/^[0-9a-f-]{36}$/i.test(workflowId)) return { message: fr ? "Accès administrateur Flow requis." : "Flow administrator access is required." };
  const { error } = await context.supabase.rpc("set_flow_workflow_enabled", { p_organization_id: organizationId, p_workflow_id: workflowId, p_enabled: enabled });
  if (error) return { message: fr ? "Impossible de modifier cet état." : "Could not update the workflow state." };
  revalidatePath(fr ? "/fr/flow/app" : "/flow/app");
  return { message: fr ? (enabled ? "Flux activé." : "Flux mis en pause.") : (enabled ? "Workflow enabled." : "Workflow paused."), success: true };
}

export async function archiveFlowWorkflowAction(_previous: FlowActionState | undefined, formData: FormData): Promise<FlowActionState> {
  const fr = isFrench(formData);
  const organizationId = String(formData.get("organizationId") ?? "");
  const workflowId = String(formData.get("workflowId") ?? "");
  const context = await getFlowOrganizationContext(organizationId, true);
  if (!context || !/^[0-9a-f-]{36}$/i.test(workflowId)) return { message: fr ? "Accès administrateur Flow requis." : "Flow administrator access is required." };
  const { error } = await context.supabase.rpc("archive_flow_workflow", { p_organization_id: organizationId, p_workflow_id: workflowId });
  if (error) return { message: fr ? "Impossible d’archiver ce flux." : "Could not archive this workflow." };
  revalidatePath(fr ? "/fr/flow/app" : "/flow/app");
  return { message: fr ? "Flux archivé; son historique est conservé." : "Workflow archived; its history is retained.", success: true };
}

export async function runFlowNowAction(_previous: FlowActionState | undefined, formData: FormData): Promise<FlowActionState> {
  const fr = isFrench(formData);
  const workflowId = String(formData.get("workflowId") ?? "");
  const context = await getFlowWorkflowContext(workflowId, true);
  if (!context || context.workflow.archived_at) return { message: fr ? "Flux introuvable ou accès refusé." : "Workflow not found or access denied." };
  const rawPayload = String(formData.get("testPayload") ?? "{}");
  if (Buffer.byteLength(rawPayload, "utf8") > 8_000) return { message: fr ? "Le contenu de test doit faire moins de 8 Ko." : "The test payload must be smaller than 8 KB." };
  let parsedPayload: unknown;
  try { parsedPayload = JSON.parse(rawPayload); } catch { return { message: fr ? "Le contenu de test n’est pas un JSON valide." : "The test payload is not valid JSON." }; }
  const payload = sanitizeFlowPayload(parsedPayload);
  if (!payload) return { message: fr ? "Utilisez un objet JSON simple de moins de 8 Ko." : "Use a simple JSON object smaller than 8 KB." };
  const admin = createSupabaseAdminClient();
  if (!admin) return { message: fr ? "L’exécution Flow n’est pas connectée." : "Flow execution is not connected." };
  const { data: runData, error: runError } = await admin.rpc("start_flow_run", {
    p_workflow_id: workflowId,
    p_idempotency_key: `manual:${crypto.randomUUID()}`,
    p_trigger_payload: payload,
  });
  const runInfo = unpackRpcRow(runData);
  const runId = runInfo?.run_id;
  if (runError || typeof runId !== "string") return { message: runError?.code === "P0001" ? (fr ? "La limite mensuelle d’exécutions est atteinte." : "The monthly workflow-run limit has been reached.") : (fr ? "Impossible de démarrer l’exécution." : "Could not start this workflow run.") };
  revalidatePath(fr ? "/fr/flow/app" : "/flow/app");
  return { message: fr ? "Exécution ajoutée à la file. Le planificateur la traitera sous peu." : "Run queued. The scheduler will process it shortly.", success: true, runStatus: "queued" };
}
