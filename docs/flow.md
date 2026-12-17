# CYFER Flow — MVP operations

## What works in the local application

Flow is a tenant-scoped workflow builder and bounded execution engine. A workflow has one immutable trigger type and a revisioned ordered list of up to six steps. Changing its definition stores a new revision so earlier execution records remain associated with the original steps.

Supported triggers:

- **Website form:** HTTPS origin allowlist, JSON payload limited to 8 KB and 40 scalar fields, plus an embeddable POST example. Consent is required for lead capture.
- **Webhook:** public workflow key plus a one-time bearer secret (only its HMAC is stored), bounded JSON body, and a required `Idempotency-Key` header.
- **Manual:** a customer test payload is validated and queued.
- **Schedule:** UTC interval from 5 minutes to 7 days.

Supported steps: condition (a failed condition skips all remaining steps), Resend email to the configured recipient, HTTPS webhook to a public IP on port 443, consent-based contact capture, and a 1–5 second delay. Outbound webhook DNS results are checked and pinned for the request; redirects are not followed. Each run stores step status and bounded output, and quota is reserved atomically with the idempotent run record.

## Required configuration

Set these server-side values in local `.env.local` and the production secret store:

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase project and browser-safe key |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only Flow worker access; never expose to a browser |
| `APP_SECRET` | At least 32 characters; HMAC for webhook secrets and IP rate-limit digests |
| `CRON_SECRET` | At least 16 characters; bearer authentication for `/api/cron/flow` |
| `RESEND_API_KEY` | Server-side Flow email action |
| `EMAIL_FROM` | Sender identity verified with Resend before delivery |
| `NEXT_PUBLIC_APP_URL` | Public base URL for generated trigger URLs |

Apply all six SQL migrations before using Flow. Give the founder a Flow subscription with limits including `projects` and `monthly_workflow_runs`. The current plan rows are not yet seeded automatically for a live Supabase project.

## Scheduler behavior and operating limits

The protected `GET /api/cron/flow` route handles one queued run per invocation. If the queue is empty, it starts one due scheduled workflow and runs it. Stale runs older than five minutes are marked failed. Direct website form and webhook requests enqueue and attempt their run in the request, with a 60-second route maximum.

The repository config schedules this route once per minute. Vercel Cron allows once-per-day jobs on Hobby and per-minute jobs on Pro; production manual/scheduled queue draining therefore needs Pro or a separately configured scheduler. Hobby is limited to personal, non-commercial use, so it is not an eligible CYFER production plan in any case. The worker has no independent durable queue and throughput is intentionally capped at one queued/scheduled run each minute. A busy queue may wait; upgrade to a dedicated worker/queue before promising faster processing.

Vercel marked Cron Jobs as a legacy feature on December 16, 2026; existing jobs continue to work. Vercel Schedules is the public-beta successor. This deployment keeps the existing `vercel.json` routes until a deliberate migration is completed. If migrating, update the route's invocation verification and deployment configuration together; do not assume the current bearer-secret Cron handler is compatible with a private schedule function trigger. The current schedule beta is available on all plans: Hobby includes 5,000 runs and 500 creations monthly; Pro/Enterprise usage is billed at $5 per 1M runs and $10 per 1M creations. Confirm account billing and test the invocation behavior before enabling it.

Configure Vercel Cron to send `Authorization: Bearer <CRON_SECRET>`; keep the value only in Vercel environment settings. For local operations, invoke the route with the same header and a local `CRON_SECRET` after starting the app. Do not expose this endpoint secret in customer pages or logs.

Resend delivery uses `POST https://api.resend.com/emails` with a bearer API key. Verify the sender domain and test delivery before enabling email-action workflows. A missing key, unverified sender, or provider error fails the step and records a generic bounded error; no live email delivery has been verified in this repository.

## Review and recovery

Customers can inspect their workflow runs, per-step status, and captured contacts from Flow Workspace. Failed steps stop the run and record a bounded reason; successful external side effects are not automatically retried because a retry could send a duplicate email/webhook. Webhook caller idempotency keys prevent duplicate run creation, but the target system should also deduplicate using the `X-Cyfer-Flow-Run` header.

Archive a workflow to preserve history and release its active-workflow slot. Pause it to stop new public submissions and schedules. Schedule timestamps are UTC. Track provider failures, stale runs, and queue age in production monitoring before raising execution limits.

## Sources for deployment settings

- [Vercel Cron Jobs](https://vercel.com/docs/cron-jobs) and [Cron configuration](https://vercel.com/docs/project-configuration/vercel-json) document existing job behavior and plan frequency limits. Vercel's [December 16 legacy notice](https://vercel.com/changelog/cron-jobs-now-support-100-per-project-on-every-plan) says existing Cron jobs continue; [Vercel Schedules](https://vercel.com/docs/schedules) is the beta successor, while its [launch notice](https://vercel.com/changelog/vercel-schedules-is-now-in-public-beta) documents beta usage pricing and included limits. [Vercel plan terms](https://vercel.com/docs/plans/hobby) restrict Hobby to non-commercial, personal use.
- [Resend Send Email API](https://resend.com/docs/api-reference/emails/send-email) documents the bearer-authenticated email endpoint used by Flow.

