# CYFER SaaS Platform

**CYFER — Cyber Future Excellence & Reliability**  
*Your Technological Secret Weapon.*

CYFER is a bilingual, multi-tenant SaaS platform for business automation and AI services, launching first in Cameroon and French-speaking African markets.

## Product suite

- CYFER AI Assistant — knowledge-backed customer support and lead capture.
- CYFER Flow — form, schedule, webhook, and email automations.
- CYFER Booking AI — services, availability, booking, and reminders.
- CYFER Business Desk — customers, quotations, invoices, and payment tracking.
- CYFER Marketing AI — bilingual marketing drafts, campaigns, and content calendar.

## Architecture

One modular web application with product-specific routes. PostgreSQL is the source of truth for tenant data, plans, billing, usage, and audit history. Every tenant-owned row carries an organization ID and is protected by database row-level security. Payment and AI integrations are server-side adapters; credentials never go to browsers.

See [docs/architecture.md](docs/architecture.md), [docs/database.md](docs/database.md), [docs/products.md](docs/products.md), [docs/security-review.md](docs/security-review.md), [docs/flow.md](docs/flow.md), [docs/booking.md](docs/booking.md), [docs/marketing-ai.md](docs/marketing-ai.md), [docs/payments.md](docs/payments.md), [docs/launch-roadmap.md](docs/launch-roadmap.md), and the bilingual [launch sales and onboarding kit](docs/launch-sales-kit.md).

## Local development

CYFER is a web application, not a Windows installer. To run it locally on Windows:

1. Install Node.js 22.13.0 or newer.
2. Clone the validated branch and enter the project directory. The code is on `codex/security-nextjs` while the draft PR is under review:

   ```powershell
   git clone --branch codex/security-nextjs --single-branch https://github.com/237cyfer-hub/237.cyfer.git
   Set-Location 237.cyfer
   ```

3. Install the CI-tested pnpm version and the project packages:

   ```powershell
   npm install --global pnpm@10.32.0
   pnpm install --frozen-lockfile
   ```

4. Create your local environment file:

   ```powershell
   Copy-Item .env.example .env.local
   ```

5. Create a Supabase project. Put its project URL, publishable key, and server-only service-role key in `.env.local`; leave optional payment, AI, and email credentials blank until those providers are configured. Never commit `.env.local` or share secret keys in chat.
6. Apply `supabase/migrations/0001_initial_schema.sql` through `0020_function_default_privileges.sql` in order to the fresh Supabase project, then configure email confirmation and the local callback URL as described in [auth setup](docs/authentication.md).
7. Start the development server and open `http://localhost:3000`:

   ```powershell
   pnpm dev
   ```

Without Supabase settings and migrations, public pages can render, but registration, customer workspaces, and database-backed product features remain unavailable. This local setup does not deploy a public production site.

Run `pnpm test`, `pnpm lint`, `pnpm typecheck`, and `pnpm build` before opening a deployment change. See [auth setup](docs/authentication.md) for allowed callback URLs and the one-time admin grant.

The project intentionally fails closed for database-dependent routes when required secrets are absent. No demo or browser redirect is treated as proof of payment.

## Current milestone — November 19, 2026

The public route set now includes the English/French corporate pages, free audit and five product landing pages; see the page navigation and product links. The supplied original CYFER logo is used in the site header and homepage hero. The Terms and Privacy routes are marked working drafts and must be completed with the operating entity and reviewed before customer acceptance.

This workspace provides local MVP code for all five products, bilingual corporate pages, centralized authentication and profile editing, payment verification, subscription self-service, renewal emails, organization invitations, multi-line Business Desk quotations, audited Notch Pay refund requests, a customer support center with admin replies, and a validated free-audit lead funnel with hashed per-email and per-IP rate limits. It is not yet a production launch: external accounts and migrations are not configured. Local checks pass 97 automated tests, TypeScript typecheck, ESLint, a webpack production build rendering 59 static pages, and a full dependency audit. GitHub contains the 239-file source snapshot on `codex/security-nextjs`; hosted run 3 passed install, audit, typecheck, lint, all 20 migrations and PostgreSQL tenant assertions, tests, and production build. Runs 1 and 2 exposed a PostgreSQL function-default privilege gap and a duplicate-plan test fixture; both are fixed. See [the passing hosted CI run](https://github.com/237cyfer-hub/237.cyfer/actions/runs/50035395318). No live integration or deployment is claimed. Team invitations depend on migration 0013; quotations depend on migration 0014; payment/refund and renewal flows depend on migrations 0003 and 0010–0015; support tickets depend on migration 0016; rate-limit bucket retention depends on migration 0017; paid-customer retention analytics depend on migration 0018. Migrations 0001–0020 have not been applied to a production Supabase project; payment credentials, AI provider keys, verified email sender, and production hosting are not configured, so live payment/refund/email/AI, cron, and deployment remain unverified. Refunds do not automatically change subscription access. Marketing calendar entries do not publish to social networks, and image generation is not connected. Apply migrations 0001–0020 and configure the required accounts before customer use. See [team access](docs/team-access.md), the payment guide, and launch roadmap for setup steps.

On November 10, the public Assistant, Flow, and Booking rate-limiters were changed to validate Vercel or trusted-proxy IP headers and ignore request-supplied `x-forwarded-for`. Business Desk now shows an expandable customer history of quotes, invoices, and linked payments. The local test suite passes 95 tests, typecheck and ESLint pass. A current-source webpack production build now completes through static generation of all 59 pages and server trace collection in an isolated output directory; the build's temporary edits to `next-env.d.ts` and `tsconfig.json` were restored. Supabase CLI, Docker, and `psql` are unavailable in this workspace, and the database migration chain still needs execution against PostgreSQL. Migration 0019 now adds explicit least-privilege Supabase Data API grants, and CI includes PostgreSQL migration, RLS, and tenant-isolation assertions; that job has not run because the hosted GitHub repository is not connected.


## Current status — December 17, 2026

The November 14 target has passed. CYFER is still not a production service; no production Supabase migration, payment, email delivery, AI provider call, custom-domain deployment, or production smoke test is claimed. On December 17, Next.js and `eslint-config-next` were advanced to 16.5.2; 97 automated tests, TypeScript typecheck, ESLint, a webpack build (59 static pages), and the full dependency audit passed locally. Hosted CI run 3 passed the complete workflow, including PostgreSQL migrations and tenant assertions. The first two runs identified a global `PUBLIC EXECUTE` default and a duplicated seeded-plan fixture; migrations 0020 and the fixture now address both. The source is on GitHub branch `codex/security-nextjs`. See [the passing workflow](https://github.com/237cyfer-hub/237.cyfer/actions/runs/50035395318) and [the launch gates](docs/launch-roadmap.md).
