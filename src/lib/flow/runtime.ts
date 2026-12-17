import "server-only";

import { lookup as dnsLookup } from "node:dns/promises";
import { isIP } from "node:net";
import { request as httpsRequest, type RequestOptions } from "node:https";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { evaluateFlowCondition, isPublicIpAddress, renderFlowTemplate } from "@/lib/flow/core";
import { parseFlowStepDefinition, type FlowStepDefinition } from "@/lib/flow/validation";

type FlowAdmin = NonNullable<ReturnType<typeof createSupabaseAdminClient>>;
type FlowRun = { id: string; workflow_id: string; organization_id: string; trigger_payload: Record<string, unknown> };
const MAX_ACTION_RESPONSE_BYTES = 4096;

async function sendFlowEmail(config: Extract<FlowStepDefinition, { type: "email" }>["config"], payload: Record<string, unknown>) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || !from || from.length > 254) throw new Error("email_not_configured");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
    headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      from,
      to: [config.to],
      subject: renderFlowTemplate(config.subject, payload).replace(/[\r\n]/g, " ").slice(0, 160),
      text: renderFlowTemplate(config.body, payload).slice(0, 6000),
    }),
  });
  if (!response.ok) throw new Error("email_delivery_failed");
  const result = await response.json() as { id?: unknown };
  return { provider: "resend", messageId: typeof result.id === "string" ? result.id : null };
}

async function requestPublicWebhook(urlValue: string, payload: Record<string, unknown>, runId: string) {
  const url = new URL(urlValue);
  if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443")) throw new Error("webhook_url_not_allowed");
  const addresses = isIP(url.hostname)
    ? [{ address: url.hostname, family: isIP(url.hostname) }]
    : await dnsLookup(url.hostname, { all: true, verbatim: true });
  if (!addresses.length || addresses.some(address => !isPublicIpAddress(address.address))) throw new Error("webhook_destination_not_allowed");
  const body = Buffer.from(JSON.stringify({ event: "flow.triggered", runId, payload }), "utf8");
  const pinnedLookup: NonNullable<RequestOptions["lookup"]> = (_hostname, options, callback) => {
    const validAddresses = addresses.map(address => ({ address: address.address, family: address.family }));
    if (options && typeof options === "object" && "all" in options && options.all) callback(null, validAddresses);
    else callback(null, validAddresses[0].address, validAddresses[0].family);
  };
  const responseCode = await new Promise<number>((resolve, reject) => {
    const request = httpsRequest({
      hostname: url.hostname,
      port: 443,
      path: `${url.pathname}${url.search}`,
      method: "POST",
      headers: { host: url.host, "content-type": "application/json", "content-length": body.length, "x-cyfer-flow-run": runId },
      lookup: pinnedLookup,
      servername: url.hostname,
      agent: false,
      signal: AbortSignal.timeout(8_000),
    }, response => {
      let received = 0;
      response.on("data", chunk => {
        received += Buffer.byteLength(chunk);
        if (received > MAX_ACTION_RESPONSE_BYTES) request.destroy(new Error("webhook_response_too_large"));
      });
      response.on("end", () => response.statusCode ? resolve(response.statusCode) : reject(new Error("webhook_delivery_failed")));
    });
    request.on("error", reject);
    request.end(body);
  });
  if (responseCode < 200 || responseCode >= 300) throw new Error("webhook_delivery_failed");
  return { status: responseCode };
}

function contactField(payload: Record<string, unknown>, key: string, maxLength: number) {
  const value = payload[key];
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

async function executeFlowStep(admin: FlowAdmin, step: FlowStepDefinition, run: FlowRun): Promise<{ output: Record<string, unknown>; conditionPassed?: boolean }> {
  if (step.type === "condition") return { conditionPassed: evaluateFlowCondition(run.trigger_payload, step.config), output: { condition: "evaluated" } };
  if (step.type === "delay") {
    await new Promise(resolve => setTimeout(resolve, step.config.seconds * 1000));
    return { output: { delayedSeconds: step.config.seconds } };
  }
  if (step.type === "email") return { output: await sendFlowEmail(step.config, run.trigger_payload) };
  if (step.type === "webhook") return { output: await requestPublicWebhook(step.config.url, run.trigger_payload, run.id) };
  if (run.trigger_payload.consent !== true) return { output: { contactCaptured: false, reason: "explicit_consent_missing" } };
  const email = contactField(run.trigger_payload, "email", 254).toLowerCase();
  const name = contactField(run.trigger_payload, "name", 160) || email;
  if (!name) throw new Error("lead_requires_name_or_email");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,63}$/.test(email)) throw new Error("lead_email_invalid");
  const { data, error } = await admin.from("workflow_contacts").insert({
    organization_id: run.organization_id,
    workflow_id: run.workflow_id,
    run_id: run.id,
    name,
    email: email || null,
    phone: contactField(run.trigger_payload, "phone", 50) || null,
    company: contactField(run.trigger_payload, "company", 160) || null,
    consented_at: new Date().toISOString(),
    source_payload: run.trigger_payload,
  }).select("id").maybeSingle();
  if (error || !data) throw new Error("lead_capture_failed");
  return { output: { contactId: data.id } };
}

export async function executeFlowRun(admin: FlowAdmin, runId: string) {
  const { data: run, error: claimError } = await admin.from("workflow_runs").update({ status: "running", started_at: new Date().toISOString() })
    .eq("id", runId).eq("status", "queued").select("id,workflow_id,organization_id,trigger_payload").maybeSingle();
  if (claimError || !run) return { claimed: false, status: claimError ? "unavailable" : "already_claimed" };
  const typedRun = run as FlowRun;
  const [{ data: workflow, error: workflowError }, { data: organization }, { data: subscriptions }, { data: product }] = await Promise.all([
    admin.from("workflows").select("revision,enabled,archived_at")
    .eq("id", typedRun.workflow_id).eq("organization_id", typedRun.organization_id).maybeSingle(),
    admin.from("organizations").select("status").eq("id", typedRun.organization_id).maybeSingle(),
    admin.from("subscriptions").select("period_ends_at").eq("organization_id", typedRun.organization_id).eq("product_id", "flow").in("status", ["active", "trialing"]).limit(10),
    admin.from("products").select("enabled").eq("id", "flow").maybeSingle(),
  ]);
  const hasEntitlement = subscriptions?.some(subscription => !subscription.period_ends_at || new Date(subscription.period_ends_at) > new Date());
  if (workflowError || !workflow) {
    await admin.from("workflow_runs").update({ status: "failed", finished_at: new Date().toISOString(), error_message: "Workflow configuration unavailable." }).eq("id", runId);
    return { claimed: true, status: "failed" };
  }
  if (!workflow.enabled || workflow.archived_at || organization?.status !== "active" || product?.enabled !== true || !hasEntitlement) {
    await admin.from("workflow_runs").update({ status: "cancelled", finished_at: new Date().toISOString(), error_message: "Workflow access is no longer active." }).eq("id", runId);
    return { claimed: true, status: "cancelled" };
  }
  const { data: steps, error: stepsError } = await admin.from("workflow_steps").select("id,position,step_type,config")
    .eq("workflow_id", typedRun.workflow_id).eq("organization_id", typedRun.organization_id).eq("revision", workflow.revision).order("position");
  if (stepsError || !steps?.length) {
    await admin.from("workflow_runs").update({ status: "failed", finished_at: new Date().toISOString(), error_message: "Workflow has no runnable steps." }).eq("id", runId);
    return { claimed: true, status: "failed" };
  }

  let skipRemaining = false;
  for (const stepRow of steps) {
    if (skipRemaining) {
      const { error: skipError } = await admin.from("workflow_run_steps").insert({ organization_id: typedRun.organization_id, run_id: runId, step_id: stepRow.id, position: stepRow.position, status: "skipped", input: { trigger_keys: Object.keys(typedRun.trigger_payload) }, output: { reason: "condition_not_met" }, finished_at: new Date().toISOString() });
      if (skipError) {
        await admin.from("workflow_runs").update({ status: "failed", finished_at: new Date().toISOString(), error_message: "Could not record workflow execution." }).eq("id", runId);
        return { claimed: true, status: "failed" };
      }
      continue;
    }
    const { data: runStep, error: runStepError } = await admin.from("workflow_run_steps").insert({
      organization_id: typedRun.organization_id, run_id: runId, step_id: stepRow.id, position: stepRow.position,
      status: "running", input: { trigger_keys: Object.keys(typedRun.trigger_payload) }, output: {},
    }).select("id").maybeSingle();
    if (runStepError || !runStep) {
      await admin.from("workflow_runs").update({ status: "failed", finished_at: new Date().toISOString(), error_message: "Could not record workflow execution." }).eq("id", runId);
      return { claimed: true, status: "failed" };
    }
    try {
      const parsedStep = parseFlowStepDefinition({ type: stepRow.step_type, config: stepRow.config });
      if (!parsedStep.success) throw new Error("invalid_step_configuration");
      const result = await executeFlowStep(admin, parsedStep.data, typedRun);
      const { error: stepFinishError } = await admin.from("workflow_run_steps").update({ status: "succeeded", output: result.output, finished_at: new Date().toISOString() }).eq("id", runStep.id);
      if (stepFinishError) throw new Error("could_not_record_step_result");
      if (parsedStep.data.type === "condition" && result.conditionPassed === false) skipRemaining = true;
    } catch (error) {
      const reason = error instanceof Error ? error.message : "step_failed";
      await admin.from("workflow_run_steps").update({ status: "failed", error_message: reason.slice(0, 160), finished_at: new Date().toISOString() }).eq("id", runStep.id);
      await admin.from("workflow_runs").update({ status: "failed", finished_at: new Date().toISOString(), error_message: `Step ${stepRow.position + 1} failed: ${reason.slice(0, 160)}` }).eq("id", runId);
      console.error("flow_step_failed", { workflowId: typedRun.workflow_id, runId, position: stepRow.position, reason });
      return { claimed: true, status: "failed", failedPosition: stepRow.position };
    }
  }
  const { error: finishError } = await admin.from("workflow_runs").update({ status: "succeeded", finished_at: new Date().toISOString(), error_message: null }).eq("id", runId);
  if (finishError) return { claimed: true, status: "completion_record_failed" };
  return { claimed: true, status: "succeeded" };
}
