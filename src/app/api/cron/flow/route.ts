import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { executeFlowRun } from "@/lib/flow/runtime";

export const maxDuration = 60;

function authorized(request: Request) {
  const secret = process.env.CRON_SECRET;
  const provided = /^Bearer (.+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!secret || secret.length < 16 || !provided) return false;
  const left = Buffer.from(secret);
  const right = Buffer.from(provided);
  return left.length === right.length && timingSafeEqual(left, right);
}

function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET(request: Request) {
  if (!authorized(request)) return json({ error: "Unauthorized." }, 401);
  const admin = createSupabaseAdminClient();
  if (!admin) return json({ error: "Flow scheduler is not configured." }, 503);

  const staleBefore = new Date(Date.now() - 5 * 60_000).toISOString();
  const { error: staleError } = await admin.from("workflow_runs").update({ status: "failed", finished_at: new Date().toISOString(), error_message: "Execution timed out before completion." })
    .eq("status", "running").lt("started_at", staleBefore);
  if (staleError) console.error("flow_stale_run_cleanup_failed", { code: staleError.code });

  const { data: queued, error: queuedError } = await admin.from("workflow_runs").select("id,workflow_id")
    .eq("status", "queued").order("created_at", { ascending: true }).limit(1);
  if (queuedError) return json({ error: "Could not load queued Flow runs." }, 503);
  if (queued?.[0]) {
    const result = await executeFlowRun(admin, queued[0].id);
    return json({ processed: "queued", runId: queued[0].id, status: result.status });
  }

  const now = new Date();
  const { data: due, error: dueError } = await admin.from("workflows").select("id,organization_id,trigger_config,next_run_at")
    .eq("enabled", true).eq("trigger_type", "schedule").is("archived_at", null).lte("next_run_at", now.toISOString())
    .order("next_run_at", { ascending: true }).limit(1);
  if (dueError) return json({ error: "Could not load scheduled Flow workflows." }, 503);
  const workflow = due?.[0];
  if (!workflow || !workflow.next_run_at) return json({ processed: "none" });

  const interval = Number((workflow.trigger_config as { every_minutes?: unknown } | null)?.every_minutes);
  if (!Number.isInteger(interval) || interval < 5 || interval > 10080) {
    await admin.from("workflows").update({ enabled: false, next_run_at: null }).eq("id", workflow.id).eq("organization_id", workflow.organization_id);
    return json({ processed: "invalid_schedule", workflowId: workflow.id });
  }
  const scheduledAt = new Date(workflow.next_run_at).toISOString();
  const nextRun = new Date(Date.now() + interval * 60_000).toISOString();
  const idempotencyKey = `schedule:${workflow.id}:${Date.parse(scheduledAt)}`;
  const { data, error: runError } = await admin.rpc("start_flow_run", {
    p_workflow_id: workflow.id,
    p_idempotency_key: idempotencyKey,
    p_trigger_payload: { scheduledAt, timezone: "UTC" },
  });
  const runData = Array.isArray(data) ? data[0] : data;
  const runId = runData && typeof runData === "object" ? (runData as { run_id?: unknown }).run_id : undefined;
  const { error: scheduleUpdateError } = await admin.from("workflows").update({ next_run_at: nextRun })
    .eq("id", workflow.id).eq("organization_id", workflow.organization_id).eq("next_run_at", workflow.next_run_at);
  if (scheduleUpdateError) console.error("flow_schedule_advance_failed", { code: scheduleUpdateError.code, workflowId: workflow.id });
  if (runError || typeof runId !== "string") {
    console.error("flow_scheduled_run_start_failed", { code: runError?.code, workflowId: workflow.id });
    return json({ processed: "schedule", workflowId: workflow.id, status: runError?.code === "P0001" ? "limit_reached" : "unavailable" });
  }
  const result = await executeFlowRun(admin, runId);
  return json({ processed: "schedule", workflowId: workflow.id, runId, status: result.status });
}
