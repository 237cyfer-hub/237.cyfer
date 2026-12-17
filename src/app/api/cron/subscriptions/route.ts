import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { buildRenewalReminderEmail, type RenewalReminder } from "@/lib/billing/renewal-email";
import { sendTransactionalEmail } from "@/lib/email/send";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const maxDuration = 60;
type RenewalJob = { job_id: string; recipient: string; payload: RenewalReminder };

function authorized(request: Request) {
  const expected = process.env.CRON_SECRET;
  const supplied = /^Bearer (.+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!expected || expected.length < 16 || !supplied) return false;
  const left = Buffer.from(expected);
  const right = Buffer.from(supplied);
  return left.length === right.length && timingSafeEqual(left, right);
}

function dashboardUrl(locale: string) {
  const path = locale === "fr" ? "/fr/dashboard" : "/dashboard";
  try {
    const base = new URL(process.env.NEXT_PUBLIC_APP_URL ?? "");
    if (base.protocol === "https:" && !base.username && !base.password) return new URL(path, base).toString();
  } catch { /* use a relative path until the canonical HTTPS URL is configured */ }
  return path;
}

export async function GET(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: "Unauthorized." }, { status: 401, headers: { "Cache-Control": "no-store" } });
  const admin = createSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Subscription jobs are not configured." }, { status: 503, headers: { "Cache-Control": "no-store" } });

  let rateLimitBucketsRemoved = 0;
  const { data: cleanupData, error: cleanupError } = await admin.rpc("purge_expired_public_request_limits", { p_limit: 5000 });
  if (cleanupError) {
    console.error("public_rate_limit_cleanup_failed", { code: cleanupError.code });
  } else {
    const count = Number(cleanupData);
    if (Number.isInteger(count) && count >= 0 && count <= 5000) rateLimitBucketsRemoved = count;
    else console.error("public_rate_limit_cleanup_invalid_result");
  }

  let expired = 0;
  for (let batch = 0; batch < 10; batch += 1) {
    const { data, error } = await admin.rpc("expire_due_subscriptions", { p_limit: 500 });
    if (error) {
      console.error("subscription_expiry_failed", { code: error.code });
      return NextResponse.json({ error: "Could not expire due subscriptions." }, { status: 503, headers: { "Cache-Control": "no-store" } });
    }
    const count = Number(data);
    if (!Number.isInteger(count) || count < 0 || count > 500) return NextResponse.json({ error: "Invalid expiry result." }, { status: 503, headers: { "Cache-Control": "no-store" } });
    expired += count;
    if (count < 500) break;
  }

  const { data: queuedData, error: queueError } = await admin.rpc("enqueue_subscription_renewal_reminders", { p_days_ahead: 7, p_limit: 500 });
  if (queueError) {
    console.error("subscription_reminder_enqueue_failed", { code: queueError.code });
    return NextResponse.json({ error: "Could not queue renewal reminders.", expired }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  const queued = Number(queuedData);
  if (!Number.isInteger(queued) || queued < 0 || queued > 500) return NextResponse.json({ error: "Invalid reminder queue result.", expired }, { status: 503, headers: { "Cache-Control": "no-store" } });

  const { data, error } = await admin.rpc("claim_subscription_renewal_reminders", { p_limit: 20 });
  if (error) {
    console.error("subscription_reminder_claim_failed", { code: error.code });
    return NextResponse.json({ error: "Could not load renewal reminders.", expired, queued }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }

  const jobs = (data ?? []) as RenewalJob[];
  let sent = 0;
  let failed = 0;
  for (let offset = 0; offset < jobs.length; offset += 4) {
    const batch = jobs.slice(offset, offset + 4);
    const results = await Promise.all(batch.map(async job => {
      let emailSent = false;
      try {
        if (typeof job.recipient === "string" && job.payload && typeof job.payload === "object") {
          const email = buildRenewalReminderEmail(job.payload, dashboardUrl(job.payload.locale));
          emailSent = await sendTransactionalEmail({ to: job.recipient, ...email });
        }
      } catch (error) {
        console.error("subscription_reminder_render_failed", { reason: error instanceof Error ? error.name : "unknown" });
      }
      const { error: finishError } = await admin.rpc("finish_subscription_renewal_reminder", { p_job_id: job.job_id, p_sent: emailSent });
      if (finishError) console.error("subscription_reminder_finish_failed", { code: finishError.code });
      return emailSent && !finishError;
    }));
    sent += results.filter(Boolean).length;
    failed += results.length - results.filter(Boolean).length;
  }
  return NextResponse.json({ rateLimitBucketsRemoved, expired, queued, claimed: jobs.length, sent, failed }, { headers: { "Cache-Control": "no-store" } });
}
