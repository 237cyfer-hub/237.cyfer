# Launch Roadmap and Commercial Readiness

Original target: November 14, 2026 (missed). This roadmap now tracks the remaining gates toward a controlled paid-pilot launch. No new launch date is asserted until database, payment, email, AI, hosting, and production smoke tests are verified.

## Historical baseline — November 9, 2026

- Completed locally: architecture and schema drafts; the supplied CYFER logo is used in the homepage hero and header; English and French corporate routes now cover About, AI and automation solutions, product catalog, pricing, contact, consultation request, free audit, resources, Terms and Privacy. All five product landing pages have English and French versions. The consultation form requests a time and explicitly waits for CYFER to confirm it; it does not pretend to reserve a calendar slot. Terms and Privacy are working drafts that require the operating entity’s details and qualified legal review before production.
- Existing app work includes authentication/onboarding/admin code, customer profile editing, Notch Pay checkout and webhook verification code, Business Desk and Assistant workspaces, the Flow engine/workspace, Booking reservation MVP, Marketing AI bilingual drafts, usage ledger and content calendar, and a bilingual customer support center with an admin reply queue. Database-backed behavior still requires a configured Supabase project.
- Checks completed on November 9: 88 automated tests passed, TypeScript typecheck passed, full-project ESLint passed, and the current-source webpack production build completed successfully. Next.js compiled, passed its build-time TypeScript phase, generated all 59 static pages, and finished collecting server traces. Tests cover free-audit lead field validation, trusted IP-header resolution, HMAC rate-limit key behavior, service-role-only retention cleanup, paid-retention cohort definition, and the Notch Pay checkout request fields. The Notch Pay Quickstart and detailed endpoint schema currently disagree on the customer field; the adapter follows the detailed schema, but it still needs a sandbox request/response check. Earlier builds hit Windows `EPERM` while creating nested output directories; a direct Turbopack build failed while starting its CSS worker. The configured webpack build now passes. These local checks include CI policy/pinning checks, refund payload/status checks, profile validation, support validation, and static migration-structure assertions; they do not execute SQL against PostgreSQL. No hosted CI, live integration, or deployment is claimed.
- CI, source hosting, database assertions, and external integrations were not yet connected at this baseline. The current implementation and launch gates are recorded in the December 17 verification update.
- Launch preparation includes the bilingual sales/onboarding kit in `docs/launch-sales-kit.md` and a reviewed bilingual 16-slide CYFER sales presentation in the live presentation artifact. No customer counts, testimonials or savings claims are invented.

## Historical verification update — November 10, 2026

- Hardened the public Assistant, Flow, and Booking request limits to resolve only validated `x-vercel-forwarded-for` or `x-real-ip` values; these routes no longer trust `x-forwarded-for` from the incoming request. Added three regression tests. The full local suite now passes 95 tests, TypeScript typecheck passes, and ESLint passes. The first `pnpm` invocation was blocked before starting by a Windows `EPERM` while pnpm tried to create its store symlink; running the project scripts through the installed Node binaries succeeded.
- Business Desk now shows a bilingual, expandable customer activity history for quotes, invoices, and payments linked to that customer's invoices. Two tests cover tenant/customer association, date ordering, and an empty history.
- A current-source webpack production build now completes in isolated output directory `build-next-full-nov10`: compilation, build-time TypeScript, all 59 static pages, optimization, and server trace collection succeeded. Earlier default-output attempts had hit Windows `EPERM` while creating nested generated directories; the isolated run succeeded. Next temporarily rewrote `next-env.d.ts` and `tsconfig.json` to reference the isolated generated types, and those generated-path edits were restored afterward. This verifies a full local build, not deployment, Linux behavior, or production environment configuration.
- Rechecked local database tooling: Supabase CLI, Docker, and `psql` were not installed. At that time the database migration chain still required execution against PostgreSQL.

## Historical status — November 19, 2026

- The November 14 target has passed. The repository still contains a local MVP, not a deployed commercial service. No production database migration, live provider payment, email delivery, AI call, custom-domain deployment, or production smoke test is claimed.
- At that point, local evidence included 95 passing tests, typecheck, ESLint, and the November 10 webpack build. The PostgreSQL CI fixture had not run.
- The next gates are: connect the provided GitHub repository and run CI; create/configure Supabase and execute the full migration suite; resolve Notch Pay's checkout contract in sandbox and complete a real test payment/webhook/refund reconciliation; configure Resend and the AI provider; then deploy and complete production smoke tests with founder-supplied secrets and domain access.

## Verification update — December 17, 2026

- Upgraded Next.js and `eslint-config-next` through the official security releases; current pins are 16.5.2. The frozen dependency install passed with pnpm 10.32.0, matching the pinned CI setup. After that update, 97 automated tests, TypeScript typecheck, ESLint, and a webpack production build passed locally. The build generated all 59 static pages and completed server trace collection. The official [16.5.2 release](https://github.com/vercel/next.js/releases/tag/v16.5.2) lists five high-severity and three moderate-severity security advisories fixed in that release.
- The full dependency audit now reports no known vulnerabilities, including development dependencies. Patched transitive versions of `cross-spawn`, `minimatch`, and `semver` are enforced by lockfile overrides; CI runs `pnpm audit --audit-level moderate`. The production build was rerun successfully against this dependency tree on December 17.
- The verified 239-file source snapshot is on public GitHub branch `codex/security-nextjs` in `237cyfer-hub/237.cyfer`. Run 1 exposed PostgreSQL's global future-function `PUBLIC EXECUTE` grant; run 2 confirmed that migration 0020 fixed it and exposed duplicate test-plan inserts. Migration 0001 already seeds those plans, so the fixture now selects them. [Run 3](https://github.com/237cyfer-hub/237.cyfer/actions/runs/50035395318) passed install, dependency audit, typecheck, lint, all 20 PostgreSQL migrations, RLS/tenant assertions, 97 tests, and the production build. No production database, live integration, or deployment is configured.
- The payment comparison was rechecked against current official provider pages and API documentation. Notch Pay remains the conditional first choice because its XAF MTN/Orange adapter is implemented; its current English/French prices and merchant terms agree at 2.5% collection and 1% transfer. Flutterwave lists 2% Mobile Money, and Fapshi 3%. Notch Pay's terms flag subscriptions as a possible reserve/hold risk, so written merchant acceptance and sandbox reconciliation remain required. No provider account or live transaction is configured.
- First-pass commercial cost assumptions were also refreshed against current official pricing: Supabase Pro $25/month, Vercel Pro $20/month (including $20 usage credit), Resend Free 3,000 emails/month with a 100/day cap or Pro $20/month for 50,000, and Vercel-listed `.com` registration $11.90/year. The Claude Sonnet 5.5 planning proxy remains $2/M input and $10/M output tokens. The proposed tier prices and contribution figures remain hypotheses; actual per-product gross margins are unverified. `.com` availability was not checked.
- After that documentation update, the GitHub push workflow [run 50041067747](https://github.com/237cyfer-hub/237.cyfer/actions/runs/50041067747) and draft-PR workflow [run 50041076005](https://github.com/237cyfer-hub/237.cyfer/actions/runs/50041076005) both passed on commit `16e4882293a7f9c97d16c437207c6d287642eb07`. Each run completed dependency install and audit, typecheck, lint, all 20 PostgreSQL migrations and tenant assertions, automated tests, and the production build. PR #1 remains open as a draft.

| Gate | Remaining work | Completion evidence |
|---|---|---|
| Hosted source and CI | Review and merge draft PR #1 when the founder is ready; rerun checks after further changes | Push and PR workflows both pass for the current branch, including all migrations and tenant assertions |
| Database and identity | Configure Supabase Auth, Storage, SMTP, environment secrets, and apply migrations 0001–0020 | Successful database test suite plus separate-account registration, onboarding, and cross-tenant checks |
| Payments and operations | Confirm merchant eligibility; sandbox test checkout, signed webhooks, refunds, renewal/expiry jobs; configure Resend and protected schedulers | Provider records reconciled to database rows; email and scheduled-job evidence; backups and restore procedure verified |
| Production launch | Configure domain, hosting, AI budget/keys, legal entity details, monitoring, and rollback | Production build and smoke journeys pass with real credentials; terms/privacy completed and reviewed |

## Commercial focus for the first 30 days

1. Sell the free automation audit to 10 local businesses in one or two verticals (hotels and professional services are the initial fit); deliver a short process map and one measurable automation proposal.
2. Invite 5–10 businesses into paid pilots on one product each. Record actual task time saved, ticket deflection, booking completion, or invoice follow-up rate; obtain written permission before using any result or quote.
3. Use founder-led WhatsApp Business and email outreach, local business associations, coworking/SME events, and French/English demo clips. Do not bulk-message scraped lists.
4. Onboard each pilot live, collect the first workflow/knowledge/service/catalog data with consent, review usage and support load weekly, and adjust caps/prices from evidence.
5. Convert successful pilots to monthly manual-renewal plans; send renewal reminders and provide a clear cancellation/export path.

## Outreach copy to personalize

**WhatsApp:** Bonjour [Name], je lance CYFER, un service camerounais d’automatisation pour [industry]. Nous proposons un audit gratuit de 20 minutes pour repérer une tâche répétitive qui vous coûte du temps. Seriez-vous disponible [two time slots] ? Aucun engagement; je vous enverrai une synthèse courte.

**Email subject:** Free 20-minute automation audit for [Company]

Hello [Name], I’m building CYFER to help [industry] teams reduce repetitive admin work. I’d like to offer [Company] a free 20-minute process audit and send a short, practical automation opportunity map afterward. Would [time A] or [time B] work? There’s no obligation to buy. Regards, [Founder], CYFER.

## Founder-provided launch inputs

- Confirm legal company/trader identity, registration documents, tax ID, settlement bank account, and business address for gateway KYC. Obtain written Notch Pay acceptance for CYFER's own recurring/manual-renewal subscription model and reserve/hold treatment; the merchant terms list subscriptions and deferred delivery as risk factors.
- Register/confirm preferred domain (e.g. `cyfer.com` availability is not asserted here) and provide DNS access.
- Create Supabase, Vercel Pro (or an equivalent scheduler that permits commercial use and the configured cadence), Notch Pay, Resend, and AI provider accounts; provide secrets through their dashboards/deployment environment, never in chat or source code. Vercel Hobby is restricted to personal, non-commercial use. The configured Flow cron runs every minute; the Booking cron runs every 15 minutes. Vercel Schedules entered public beta on November 5, 2026 and can replace Cron after a deliberate migration, but the current `vercel.json` Cron routes remain supported. Before production payment setup, obtain Notch Pay's written acceptance of CYFER's legal entity and own-subscription checkout use. The current merchant agreement restricts collecting for other sellers; tenant booking deposits and tenant invoice payments must remain disabled unless separately approved.
- Supply Anthropic and/or OpenAI API credentials and initial monthly AI budget cap; choose which provider to activate first.
- Confirm support email/WhatsApp, founder public name, operating address, company contact details, terms/privacy owner, and desired refund/cancellation policy for legal review.
- Confirm proposed XAF/EUR/USD prices and billing cadence before paid checkout is enabled.

