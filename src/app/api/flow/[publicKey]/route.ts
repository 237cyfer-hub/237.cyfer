import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { allowedFlowOrigin, sanitizeFlowPayload } from "@/lib/flow/validation";
import { flowIdempotencyKey, flowRateLimitDigest, flowWebhookSecretHash } from "@/lib/flow/core";
import { executeFlowRun } from "@/lib/flow/runtime";
import { trustedClientIpFromRequest } from "@/lib/request-ip";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { readBoundedJson } from "@/lib/bounded-json";

type RouteContext = { params: Promise<{ publicKey: string }> };
type PublicWorkflow = {
  id: string;
  organization_id: string;
  trigger_type: string;
  trigger_config: { allowed_domains?: string[] } | null;
  webhook_secret_hash: string | null;
};

export const maxDuration = 60;

function cors(origin: string) {
  return { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, Idempotency-Key", "Access-Control-Max-Age": "600", Vary: "Origin" };
}

function response(body: Record<string, unknown>, status: number, origin = "") {
  return NextResponse.json(body, { status, headers: origin ? cors(origin) : { "Cache-Control": "no-store" } });
}

async function getPublicWorkflow(publicKey: string) {
  const admin = createSupabaseAdminClient();
  if (!admin || !/^[a-f0-9]{48}$/.test(publicKey)) return null;
  const { data: workflow, error } = await admin.from("workflows")
    .select("id,organization_id,trigger_type,trigger_config,webhook_secret_hash")
    .eq("public_key", publicKey).eq("enabled", true).is("archived_at", null).maybeSingle();
  if (error || !workflow) return null;
  const { data: organization } = await admin.from("organizations").select("status").eq("id", workflow.organization_id).maybeSingle();
  if (organization?.status !== "active") return null;
  const { data: subscriptions, error: subscriptionError } = await admin.from("subscriptions").select("period_ends_at")
    .eq("organization_id", workflow.organization_id).eq("product_id", "flow").in("status", ["trialing", "active"]).limit(10);
  if (subscriptionError || !subscriptions?.some(item => !item.period_ends_at || new Date(item.period_ends_at) > new Date())) return null;
  return { admin, workflow: workflow as PublicWorkflow };
}

async function requestAllowed(admin: NonNullable<ReturnType<typeof createSupabaseAdminClient>>, workflowId: string, request: Request) {
  const appSecret = process.env.APP_SECRET;
  if (!appSecret || appSecret.length < 32) return null;
  const address = trustedClientIpFromRequest(request) ?? "unknown-client";
  const digest = flowRateLimitDigest(workflowId, address, appSecret);
  const { data, error } = await admin.rpc("consume_public_request_limit", { p_key_digest: digest, p_limit: 20, p_window_seconds: 300 });
  if (error) return null;
  return data === true;
}

async function triggerFlow(workflow: PublicWorkflow, admin: NonNullable<ReturnType<typeof createSupabaseAdminClient>>, request: Request, payload: Record<string, unknown>, idempotencyKey: string, origin: string) {
  const allowed = await requestAllowed(admin, workflow.id, request);
  if (allowed === null) return response({ error: "Flow trigger is unavailable." }, 503, origin);
  if (!allowed) return response({ error: "Please wait a few minutes before submitting again." }, 429, origin);
  const { data, error } = await admin.rpc("start_flow_run", { p_workflow_id: workflow.id, p_idempotency_key: idempotencyKey, p_trigger_payload: payload });
  const runResult = Array.isArray(data) ? data[0] : data;
  const runId = runResult && typeof runResult === "object" ? (runResult as { run_id?: unknown }).run_id : undefined;
  if (error || typeof runId !== "string") {
    if (error?.code === "P0001") return response({ error: "The monthly Flow run limit has been reached." }, 429, origin);
    if (error?.code === "42501") return response({ error: "An active Flow subscription is required." }, 403, origin);
    console.error("flow_run_start_failed", { code: error?.code, workflowId: workflow.id });
    return response({ error: "Flow execution is unavailable." }, 503, origin);
  }
  const execution = await executeFlowRun(admin, runId);
  return response({ runId, status: execution.status }, 200, origin);
}

export async function OPTIONS(request: Request, context: RouteContext) {
  const { publicKey } = await context.params;
  const found = await getPublicWorkflow(publicKey);
  const origin = request.headers.get("origin") ?? "";
  if (!found || found.workflow.trigger_type !== "form_submission"
    || !allowedFlowOrigin(origin, found.workflow.trigger_config?.allowed_domains ?? [])) {
    return new Response(null, { status: 404, headers: { Vary: "Origin" } });
  }
  return new Response(null, { status: 204, headers: cors(origin) });
}

export async function POST(request: Request, context: RouteContext) {
  const { publicKey } = await context.params;
  const found = await getPublicWorkflow(publicKey);
  if (!found) return response({ error: "Flow trigger not found." }, 404);
  const { admin, workflow } = found;
  const origin = request.headers.get("origin") ?? "";
  if (workflow.trigger_type === "form_submission") {
    if (!allowedFlowOrigin(origin, workflow.trigger_config?.allowed_domains ?? [])) return response({ error: "This website is not allowed to submit to this Flow." }, 403);
  } else if (workflow.trigger_type === "webhook") {
    const appSecret = process.env.APP_SECRET;
    const auth = request.headers.get("authorization") ?? "";
    const suppliedSecret = /^Bearer ([A-Za-z0-9_-]{40,60})$/.exec(auth)?.[1];
    const storedDigest = workflow.webhook_secret_hash;
    if (!appSecret || appSecret.length < 32 || !suppliedSecret || !storedDigest || !/^[a-f0-9]{64}$/.test(storedDigest)) return response({ error: "Invalid Flow webhook credentials." }, 401);
    const expected = Buffer.from(storedDigest, "hex");
    const actual = Buffer.from(flowWebhookSecretHash(suppliedSecret, appSecret), "hex");
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return response({ error: "Invalid Flow webhook credentials." }, 401);
  } else {
    return response({ error: "This workflow does not accept public triggers." }, 404);
  }

  const body = await readBoundedJson(request, 8_000);
  if (!body.ok) return response({ error: body.reason === "too_large" ? "Payload is too large." : "Send a valid JSON object." }, body.reason === "too_large" ? 413 : 400, workflow.trigger_type === "form_submission" ? origin : "");
  const payload = sanitizeFlowPayload(body.value);
  if (!payload) return response({ error: "Send a simple JSON object with up to 40 scalar fields." }, 400, workflow.trigger_type === "form_submission" ? origin : "");
  const idempotencyHeader = request.headers.get("idempotency-key");
  if (workflow.trigger_type === "webhook" && (!idempotencyHeader || !/^[A-Za-z0-9._:-]{8,128}$/.test(idempotencyHeader))) {
    return response({ error: "Webhooks must include an Idempotency-Key header." }, 400);
  }
  return triggerFlow(workflow, admin, request, payload, flowIdempotencyKey(idempotencyHeader), workflow.trigger_type === "form_submission" ? origin : "");
}
