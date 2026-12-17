# Database Structure

Apply migrations 0001_initial_schema.sql through 0020_function_default_privileges.sql in order. Supabase Auth owns credentials; application tables own business data. IDs are UUIDs. All tenant-scoped records include organization_id for direct RLS enforcement and simpler queries.

## Shared tables

| Table | Purpose |
|---|---|
| `profiles` | Auth-linked display name and locale |
| `admin_users` | Server-managed super-admin grants |
| `organizations` | Business tenant and account state |
| `organization_members` | Owner/admin/member access within a tenant |
| `organization_invites` | Hashed, expiring, one-time team invitation grants; client roles have no direct table access |
| `products` | Five product identities and route metadata |
| `plans` | Admin-configurable product, tier, cadence, currency and limit JSON |
| `subscriptions` | Organization/product entitlement, period, status and plan snapshot |
| `payments` | Provider reference, price snapshot, state, refund/settlement details |
| `payment_refunds` | Admin-initiated, provider-verified partial/full XAF refund intents and reconciliation state |
| `payment_events` | Idempotent provider event log keyed by provider/event ID |
| `usage_events` | AI, workflow and product consumption ledger |
| `audit_logs` | Sensitive admin and tenant actions |
| `leads` | Public automation-audit requests with review status |
| `public_request_limits` | HMAC-keyed rate-limit buckets for public endpoints; old buckets are purged after 48 hours |
| `support_requests` | Tenant-scoped customer tickets, administrator responses, and status history |

## Product tables

| Product | Tables |
|---|---|
| AI Assistant | `assistants`, `assistant_documents`, `conversations`, `conversation_messages` |
| Flow | `workflows`, `workflow_steps`, `workflow_runs`, `workflow_run_steps`, `workflow_contacts` |
| Booking AI | `booking_profiles`, `services`, `availability_rules`, `appointments` |
| Business Desk | `business_customers`, `catalog_items`, `quotes`, `quote_lines`, `invoices`, `invoice_lines`, `invoice_payments` |
| Marketing AI | `marketing_brand_profiles`, `marketing_drafts`, `marketing_calendar_items` |

## Security model

- Enable RLS for every table containing organization data.
- A customer profile can be updated only where its row ID equals the authenticated user ID; the customer workspace edits the display name and preferred language through this policy.
- Read/write policies use `user_can_access_org(organization_id)` or an explicit admin-only policy.
- Plan configuration, payment transitions, admin grants and provider webhook processing are server-only writes.
- A tenant member can see only their own organization's rows. The public audit form inserts only the validated fields allowed by its server route.
- Payment event IDs and provider references are unique to reject replay and duplicate processing.
- Migration `0002_admin_operations.sql` adds caller-checked `SECURITY DEFINER` RPCs for admin metrics, plan edits, and organization suspension/reactivation. Write operations record before/after values in `audit_logs`; each RPC verifies the current JWT admin grant inside PostgreSQL. Admin grants remain an out-of-band founder operation.
- Migration `0003_notchpay_subscriptions.sql` adds service-role-only RPCs that create payment/subscription snapshots and apply provider-verified outcomes atomically. The app must retrieve the payment from Notch Pay before calling the settlement RPC. Repeated success events cannot extend an entitlement twice.
- Migration `0004_business_desk_mvp.sql` adds an entitlement check, Business Desk RLS policies, atomic invoice creation from same-workspace catalog items, invoice payment recording with outstanding-balance checks, and an aggregate revenue/outstanding summary. Invoice/payment mutations require workspace owner/admin and an active subscription.
- Migration `0005_ai_assistant_mvp.sql` adds assistant domain allowlists, a private document bucket with tenant/assistant-scoped signed-upload policy, product-entitlement RLS, read-only tenant access to documents/conversations/messages, assistant-settings audit events, and service-only atomic AI usage/cost reservations. Human replies and conversation closure use manager-checked locked RPCs. Document text is private; widget access is origin-allowlisted and rate-limited.
- Migration `0006_flow_mvp.sql` adds revisioned workflow steps, public trigger keys, HMAC-hashed webhook secrets, due-schedule metadata, consent-recorded Flow contacts, product-entitlement RLS, a manager-checked workflow save/enable/archive path, and a service-only run RPC that atomically enforces monthly quota and idempotency. Execution writes per-step status and bounded output. The scheduled runner is a Vercel Cron route protected by `CRON_SECRET`; it processes at most one queued/scheduled run per minute.
- Migration 0007_booking_mvp.sql removes the legacy plaintext appointment token, stores only idempotency and management token hashes, records customer language and explicit consent, and narrows Booking RLS reads to entitled tenant members. Manager-only RPCs configure the public profile, services, and hours. Service-role-only RPCs list slots, reserve/reschedule under organization/day transaction locks, cancel by token, and claim 24-hour reminders with SKIP LOCKED.
- Migration `0008_marketing_ai.sql` adds tenant-scoped brand profiles, generated copy history, and a human-managed calendar. RLS permits tenant reads only to Marketing AI subscribers; profile/calendar writes use entitlement-checked RPCs. A service-role-only reservation RPC locks per workspace and globally, enforcing plan token limits and the configured AI spend cap before generation.
- Migration `0009_security_hardening.sql` removes client schema-creation rights, pins the initial `SECURITY DEFINER` helper search paths, and narrows execute grants for trigger-only and service-only functions. `public` remains available for normal RLS-protected table access.
- The audit endpoint stores only an HMAC digest of the apparent client address and allows five requests per 15-minute database bucket; it never stores a raw address.
- Migration `0010_checkout_intent_idempotency.sql` locks checkout intents by organization and prevents a second unresolved Mobile Money charge for the same product; plan changes to a different tier are deferred to renewal.
- Migration `0011_subscription_self_service.sql` adds manager-checked end-of-period cancellation, subscription expiry, and audit events.
- Migration `0012_subscription_renewal_reminders.sql` queues one seven-day renewal notice per billing period, claims jobs with `SKIP LOCKED`, retries temporary failures, and suppresses notices for canceled or superseded periods. Delivery uses the service-role cron and Resend.
- Migration `0013_organization_team_invitations.sql` creates expiring invitations, manager-only seat checks, one-time acceptance by the confirmed invited email, manager-scoped team listing, and audited revoke/removal RPCs. Invitation tokens are random and only their SHA-256 digests are stored.
- Migration `0014_business_desk_quotes.sql` adds manager-checked multi-line quotation creation, audited quote status transitions, a unique quote-to-invoice constraint, and atomic conversion of an accepted unexpired quote into a snapshot invoice. Writes use `SECURITY DEFINER` functions with a fixed trusted search path; tenant customers/items and active product access are checked in PostgreSQL.
- Migration `0015_notchpay_refunds.sql` adds admin-initiated full/partial XAF refund intents, one-shot provider submission claims, provider refund references, idempotent provider-verified settlement, payment balance updates, tenant-readable refund history, and audit events. Client roles can read eligible tenant history but cannot insert, update, or delete refunds; service-only RPCs perform mutations.
- Migration `0016_support_center.sql` adds tenant ticket email/reply metadata, grants super-admin queue reads, limits authenticated ticket creation to five per user per rolling 24 hours through a serialized RPC, revokes direct table writes, and provides a locked, admin-checked, audited status/reply RPC. Customer replies are emailed only when Resend is configured.
- Migration `0017_public_rate_limit_cleanup.sql` adds a bounded `service_role`-only purge for public rate-limit buckets older than 48 hours. The protected daily subscription cron calls it in batches of 5,000 and continues subscription expiry/reminder work if cleanup fails.
- Migration `0018_paid_customer_retention_metric.sql` defines 90-day retention using organizations with a verified, non-refunded payment at least 90 days old, and counts them as retained only while the workspace and at least one product entitlement remain active. Both the metric and admin dashboard summary require a Super Administrator grant.
- Migration `0019_explicit_api_grants.sql` explicitly scopes Supabase Data API table privileges: authenticated users get `SELECT` only on RLS-enabled tables plus the direct writes used by the app, anonymous users can read only the product and plan catalog, and `service_role` receives server-side table and sequence privileges. RLS remains the row-level security boundary; grants alone do not permit access to rows denied by policy.
- Migration `0020_function_default_privileges.sql` removes `PUBLIC EXECUTE` from existing public functions and revokes PostgreSQL's global default function grant for future functions created by `postgres`. Schema-scoped default privileges cannot revoke a global default; the hosted CI assertion verifies both existing and future-object permissions.
- All 20 migrations must be applied to a fresh Supabase project and reviewed against RLS, API grants, admin RPC, payment/refund idempotency, quote/invoice atomicity, private storage, assistant/Marketing AI usage reservations, Flow quotas/idempotency, Booking slot-lock behavior, notification retries, support permissions, invitation/seat rules, rate-limit cleanup, and retention metrics before production. GitHub CI run 3 applied all 20 migrations to disposable PostgreSQL 17 and passed the RLS, table-grant, function-default, tenant-isolation, subscription-gating, and manager-only-write assertions. None have been applied to a live Supabase project.

## Currency storage

`plans.amount_minor` is an integer in the smallest billable unit: whole XAF for XAF, cents for EUR/USD. The currency and amount are copied to the payment/subscription transaction record so later price edits cannot rewrite payment history. No silent FX conversion is performed; each currency has its own configured price.

## Initial administrator bootstrap

There is intentionally no client-side or environment-variable path that can grant Super Administrator. After the founder registers and confirms the account, run this once in the Supabase SQL editor using the founder's actual account email:

```sql
insert into public.admin_users (user_id)
select id from auth.users where lower(email) = lower('FOUNDER_EMAIL')
on conflict (user_id) do nothing;
```

Replace `FOUNDER_EMAIL` before running it. Review the returned row in `admin_users`; never expose service-role credentials in the app or browser. Later changes to admin access must be audited.
