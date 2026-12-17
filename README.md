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

1. Install Node.js 22.13.0 or newer, then open PowerShell in this repository.
2. Install the CI-tested pnpm version and the project packages:

   ```powershell
   npm install --global pnpm@10.32.0
   pnpm install --frozen-lockfile
   ```

3. Create your local environment file:

   ```powershell
   Copy-Item .env.example .env.local
   ```

4. Create a Supabase project. Put its project URL, publishable key, and server-only service-role key in `.env.local`; leave optional payment, AI, and email credentials blank until those providers are configured. Never commit `.env.local` or share secret keys in chat.
5. Apply `supabase/migrations/0001_initial_schema.sql` through `0019_explicit_api_grants.sql` in order to the fresh Supabase project, then configure email confirmation and the local callback URL as described in [auth setup](docs/authentication.md).
6. Start the development server and open `http://localhost:3000`:

   ```powershell
   pnpm dev
   ```

Without Supabase settings and migrations, public pages can render, but registration, customer workspaces, and database-backed product features remain unavailable. This local setup does not deploy a public production site.

Run `pnpm test`, `pnpm lint`, `pnpm typecheck`, and `pnpm build` before opening a deployment change. See [auth setup](docs/authentication.md) for allowed callback URLs and the one-time admin grant.

The project intentionally fails closed for database-dependent routes when required secrets are absent. No demo or browser redirect is treated as proof of payment.

## Current milestone — November 19, 2026

The public route set now includes the English/French corporate pages, free audit and five product landing pages; see the page navigation and product links. The supplied original CYFER logo is used in the site header and homepage hero. The Terms and Privacy routes are marked working drafts and must be completed with the operating entity and reviewed before customer acceptance.

This workspace provides local MVP code for all five products, bilingual corporate pages, centralized authentication and profile editing, payment verification, subscription self-service, renewal emails, organization invitations, multi-line Business Desk quotations, audited Notch Pay refund requests, a customer support center with admin replies, and a validated free-audit lead funnel with hashed per-email and per-IP rate limits. It is not yet a production launch: external accounts and migrations are not configured. On November 9, 88 automated tests passed, TypeScript typecheck passed, full-project ESLint passed, and a webpack production build completed successfully, rendering 59 static pages and tracing the dynamic routes. Earlier builds in this Windows environment hit `EPERM` creating nested output directories, and direct Turbopack failed while starting its CSS worker. The payment suite checks the checkout payload against the detailed Notch Pay endpoint schema. Its current Quickstart shows a conflicting customer field shape, so the request contract remains subject to a sandbox test before launch. Static migration checks do not execute PostgreSQL. The GitHub connector confirms the public repository `237cyfer-hub/237.cyfer` and push permission; local `origin` now targets that repository, but no source has been pushed and hosted CI has not run because the local Git credential helper cannot authenticate. No live integration or deployment is claimed. Team invitations depend on migration 0013; quotations depend on migration 0014; payment/refund and renewal flows depend on migrations 0003 and 0010–0015; support tickets depend on migration 0016; rate-limit bucket retention depends on migration 0017; paid-customer retention analytics depend on migration 0018. Migrations 0001–0019 remain unapplied; Supabase, payment credentials, AI provider keys, verified email sender, and production hosting are not configured, so database-backed journeys, live payment/refund/email/AI, cron, and deployment remain unverified. Refunds do not automatically change subscription access. Marketing calendar entries do not publish to social networks, and image generation is not connected. Apply migrations 0001–0019 and configure the required accounts before customer use. See [team access](docs/team-access.md), the payment guide, and launch roadmap for setup steps.

On November 10, the public Assistant, Flow, and Booking rate-limiters were changed to validate Vercel or trusted-proxy IP headers and ignore request-supplied `x-forwarded-for`. Business Desk now shows an expandable customer history of quotes, invoices, and linked payments. The local test suite passes 95 tests, typecheck and ESLint pass. A current-source webpack production build now completes through static generation of all 59 pages and server trace collection in an isolated output directory; the build's temporary edits to `next-env.d.ts` and `tsconfig.json` were restored. Supabase CLI, Docker, and `psql` are unavailable in this workspace, and the database migration chain still needs execution against PostgreSQL. Migration 0019 now adds explicit least-privilege Supabase Data API grants, and CI includes PostgreSQL migration, RLS, and tenant-isolation assertions; that job has not run because the hosted GitHub repository is not connected.


## Current status — December 17, 2026

The November 14 target has passed. CYFER is still a local MVP; no live database migration, payment, email delivery, AI provider call, custom-domain deployment, or production smoke test is claimed. Migration 0019 now scopes Data API grants and revokes broad defaults for future public objects. On December 17, Next.js and `eslint-config-next` were advanced to 16.5.2 following the official security release; 96 automated tests, TypeScript typecheck, ESLint, and a webpack production build (59 static pages) passed locally. The PostgreSQL migration/RLS CI assertions have not run. The GitHub account is connected, but the requested hosted repository has not yet been created or verified. See [the launch gates](docs/launch-roadmap.md).
