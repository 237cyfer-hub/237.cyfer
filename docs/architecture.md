# CYFER System Architecture

## Decision

Use a modular monolith: one Next.js App Router deployment and one managed PostgreSQL project. Product areas live in separate route, service, schema, and UI modules while sharing identity, organizations, entitlements, payment, storage, and audit infrastructure. This keeps a six-to-twelve-day MVP build within reach and avoids the cost and operational burden of five separately deployed backends.

| Layer | Initial choice | Boundary |
|---|---|---|
| Web UI and server APIs | Next.js + TypeScript + Tailwind CSS | Server components for reads; route handlers/server actions for validated mutations |
| Database | Supabase PostgreSQL | One database, tenant ID on customer data, RLS on all tenant tables |
| Authentication | Supabase Auth + `@supabase/ssr` | Email/password, confirmation and reset flows; HttpOnly cookie session, refreshed by Next 16 Proxy and verified with `getClaims()` |
| File storage | Supabase Storage | Private bucket, signed short-lived downloads, type/size validation before storage |
| AI | Provider adapter interface | Anthropic/OpenAI-compatible adapters server-side; prompt, model, usage and cost logged |
| Payments | Notch Pay first adapter; provider interface | XAF one-time payment, signed webhook, provider re-verification, idempotent activation |
| Hosting | Vercel Pro for the Next.js app | $20/month platform seat with $20 usage credit at current list price; configure a hard budget |
| Email | Resend API for Flow actions, Booking confirmations/reminders, and queued subscription renewal reminders | Sender verification and API key required; live delivery, auth email, and invoice notices are not verified |
| Observability | structured server logs + error reporting adapter | no secrets or document text in logs; alert on payment and workflow failures |

### Request flow

```mermaid
flowchart LR
  Browser --> Next[Next.js app]
  Next --> Auth[Supabase Auth]
  Next --> API[Validated server services]
  API --> PG[(PostgreSQL + RLS)]
  API --> Store[Private object storage]
  API --> AI[AI provider adapter]
  API --> Pay[Payment adapter]
  Pay --> Gateway[Notch Pay / later providers]
  Gateway --> Hook[Signed webhook route]
  Hook --> API
```

### Identity and tenant boundary

- `auth.users` is the identity source. A profile contains display preferences only; users cannot grant themselves administrative privileges.
- Organizations represent businesses. Organization membership determines tenant access. An owner is the business customer; invited members are team members.
- Invites are seven-day, one-time grants stored by token digest. Only confirmed matching email accounts can accept; PostgreSQL reserves/checks seats and applies the membership transactionally.
- Super-admin access comes from a server-managed `admin_users` table, never from client-editable profile fields.
- RLS checks `auth.uid()` against `organization_members`; privileged server operations use a server-only service key and repeat authorization checks.
- Public endpoints (lead form, booking page, widget, webhooks) use narrow, rate-limited capabilities rather than broad database access.

### Services and deployable boundaries

Initial boundaries are code modules, not microservices: auth, organizations, billing, payments, AI, assistant, flow, booking, business-desk, marketing, admin, leads, and notifications. Flow uses a protected Vercel Cron route to drain queued runs and due schedules, at most one per minute. Booking uses a protected reminder route every 15 minutes. Flow's per-minute and Booking's 15-minute schedules require a plan that supports those cadences or an equivalent scheduler. These are bounded MVP runners, not always-on/high-throughput workers. Extract a worker or service when measured background work or isolation needs justify the extra deployment.

### AI service contract

`generate({organizationId, product, modelKey, systemPrompt, messages, retrievedContext})` authenticates the tenant, checks the plan budget, invokes a server-side provider adapter, records provider/model/input/output/token estimate/cost/status, and returns a normalized result. The Assistant MVP currently extracts text from bounded PDF/DOCX/TXT uploads and uses bounded keyword scoring across document chunks; it does not claim vector search. Anthropic Messages and OpenAI Responses adapters keep credentials server-side, set request timeouts, and track provider-reported tokens with configured price rates. Atomic database reservations enforce plan token limits and a global monthly AI spend cap before a provider call. Uploaded content is untrusted data and is never allowed to override system instructions. Live generation remains gated on real provider credentials and a database migration run.

### Payment contract

The app creates a pending payment using a unique internal reference and a price snapshot. A provider event is authenticated against the raw request body. The server fetches the transaction status from the provider and checks reference, expected XAF amount, currency, and terminal success state. A database transaction applies the payment and activates/extends the subscription once. Redirect URLs are informational only. Mobile Money renewal begins as customer-initiated monthly/quarterly/annual payment with reminders; recurring debit is not assumed.

### Operational controls

- Database migrations are reviewed, versioned SQL under `supabase/migrations`.
- Secrets live only in the deployment secret store and local ignored `.env.local`.
- Supabase daily backups on paid production tier; additionally export encrypted periodic database backups to a separate account/bucket and test restore before launch.
- Vercel usage alerts/hard spend ceiling; AI quotas per plan and per organization.
- Retain security audit events for admin actions, payment transitions, role changes, exports, and suspensions.

## Delivery constraints

The November 14 target is eight days from the current working date. Five commercially usable products remain plausible only as deliberately narrow MVPs: Assistant with text knowledge and embeddable widget; Flow with a few triggers/actions; Booking with availability and transactional reservations; Desk with PDF invoices; Marketing with generated copy and calendar. WhatsApp, voice, social publishing, image generation, recurring Mobile Money debits, and higher-throughput workflow execution remain gated on external APIs, credentials, permissions, or dedicated infrastructure. No provider is called connected before a sandbox/production verification succeeds.
