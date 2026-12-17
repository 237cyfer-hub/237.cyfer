# Security Review Notes

Review date: November 19, 2026. Scope: source and migration inspection of the local MVP before any live database or provider credentials are configured.

## Dependency security update — December 17, 2026

The project previously pinned Next.js and `eslint-config-next` to 16.4.3. Following the official November 2026 Next.js security releases, both dependencies are now pinned to 16.4.6 and `pnpm-lock.yaml` has been updated. Next.js 16.4.5 included fixes for the November advisories; 16.4.6 is the later patch release. References: [Next.js 16.4.5 release](https://github.com/vercel/next.js/releases/tag/v16.4.5) and [Next.js 16.4.6 release](https://github.com/vercel/next.js/releases/tag/v16.4.6).

Verification on the patched dependency tree completed locally: 95 automated tests passed, TypeScript typecheck passed, full-project ESLint passed, and a webpack production build compiled, generated 59 static pages, and completed server trace collection. This does not replace hosted CI or the pending PostgreSQL migration/RLS and production integration checks. The local build used an isolated output directory; generated `next-env.d.ts` and `tsconfig.json` paths were restored afterward.

## Follow-up security release — December 17, 2026

The official release page marked Next.js 16.5.2 as the latest stable release on December 15 and listed five high-severity and three moderate-severity security advisories addressed by that release. CYFER now pins both `next` and `eslint-config-next` to 16.5.2. This records the dependency update; it does not assert that CYFER was exploitable or replace route-specific security review. See the [16.5.2 release and advisory list](https://github.com/vercel/next.js/releases/tag/v16.5.2).

The 16.5.2 frozen dependency install completed locally with pnpm 10.32.0. After the update, 97 automated tests passed, TypeScript typecheck passed, full-project ESLint passed, and a webpack production build compiled, generated 59 static pages, and completed server trace collection. Hosted CI also passed dependency installation, audit, typecheck, and ESLint, and applied migrations 0001–0019 to PostgreSQL 17. Its future-function privilege assertion then failed; migration 0020 fixes the global default and awaits hosted verification.

The final dependency review also covered development dependencies. The complete `pnpm audit` reported no known vulnerabilities after pinning patched transitive versions of `cross-spawn`, `minimatch`, and `semver`; ESLint is updated to 10.17.0 and the supported Node.js minimum is now 22.13.0. CI now runs `pnpm audit --audit-level moderate` after its frozen install. The final local build against this lockfile completed successfully on December 17, generated all 59 static pages, and collected build traces. Hosted CI passed install, audit, typecheck, and lint but failed the future-function privilege assertion before unit tests and build ran; the complete run is not yet green.

## Changes made

- Added migration `0009_security_hardening.sql` to revoke client `CREATE` on `public`, pin the bootstrap `SECURITY DEFINER` helper paths, and restrict service-only/trigger-only helper execution. The base migration applies the same schema and search-path protections for fresh installs.
- Added bounded streaming reads for lead, checkout, payment verification, AI generation, and raw signed webhook request bodies. Provider webhook signature validation still receives the original bytes.
- Audit lead submissions now use HMAC digests for normalized email addresses and, when the host supplies one valid IP, the client IP (`x-vercel-forwarded-for` first, then `x-real-ip`). Limits are 3 submissions per email per hour and 5 per IP per 15-minute window. Missing or malformed IP headers skip the IP bucket rather than grouping all visitors into one shared `unknown` bucket; the email limit still applies. The rate-limit table stores digests rather than raw email or IP values.
- Assistant chat, Flow public triggers, and Booking public endpoints now use the same validated IP resolver (`x-vercel-forwarded-for`, then `x-real-ip`) and ignore `x-forwarded-for` supplied by the request. If no trusted IP header is available these routes use the shared unknown-client bucket; configure the production proxy to overwrite its forwarded client-IP header before launch.
- Added migration `0017_public_rate_limit_cleanup.sql` and a protected daily-job call to delete at most 5,000 rate-limit buckets older than 48 hours per run. The cleanup function is executable only by `service_role` and is bounded so it cannot issue an unbounded delete.
- Added Notch Pay refund intents restricted to the Super Administrator, separate provider refund status retrieval, one-shot submission claims, tenant-readable history, and server-only settlement RPCs. Refund amounts/statuses update the original payment only after provider verification.
- Added the support center migration with tenant-scoped customer ticket reads/inserts, revoked client update/delete access, an admin-checked locked reply/status RPC, and audit events.
- Added automated checks that scan every migration for fixed `SECURITY DEFINER` search paths and exercise raw and JSON body size limits, including static checks for refund grants and provider verification boundaries.
- Added migration `0019_explicit_api_grants.sql` to explicitly grant least-privilege Supabase Data API table access and preserve RLS as the row-level boundary.
- Added migration `0020_function_default_privileges.sql` to revoke default `PUBLIC EXECUTE` from existing public functions and future functions created by `postgres`. This fixes the failure found by the first hosted PostgreSQL 17 migration run; the full RLS/tenant assertion suite must be rerun before claiming it passes.
- A PostgreSQL CI job bootstraps minimal Auth/Storage schemas, applies all migrations, and asserts RLS coverage, current and future-object grants, tenant isolation, subscription gating, and manager-only assistant writes.
- Added dependency overrides for patched `cross-spawn`, `minimatch`, and `semver` versions, and a CI dependency-advisory audit step.

PostgreSQL advises placing trusted schemas before `pg_temp` in a `SECURITY DEFINER` function's `search_path` and excluding schemas writable by untrusted users; this project now revokes client schema-creation rights and sets `pg_temp` last.[PostgreSQL function security](https://www.postgresql.org/docs/current/sql-createfunction.html)

Vercel documents `x-vercel-forwarded-for` as the request IP header to prefer when requests pass through an additional proxy; its `x-real-ip` header is equivalent to `x-forwarded-for`. Other hosting platforms must be configured to replace client-supplied forwarding headers before those values are used for IP-based rate limits.[Vercel request headers](https://vercel.com/docs/headers/request-headers)

## Verification limits

Static source review and local application checks do not prove database privileges or RLS behavior. The first hosted PostgreSQL run successfully applied migrations 0001–0019 but failed the future-function grant assertion before later tenant-isolation assertions could run; migration 0020 has been added and awaits hosted verification. The quote/refund/support/rate-limit cleanup/retention metric migration checks still need runtime coverage beyond the grants and initial catalog assertions. No live webhook, payment provider, authentication, AI provider, browser, or production deployment test has been performed. A full security review still needs a configured project, role-based test accounts, a successful full migration/assertion run, and runtime testing before launch.
