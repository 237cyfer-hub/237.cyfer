# Authentication and Workspace Setup

## Implemented account flows

- Email/password registration with server validation and an email confirmation callback.
- Password sign-in, generic failure message, and password reset email.
- Password update after a verified reset session.
- Self-service display-name and preferred-language editing in the customer workspace, scoped to the signed-in profile row.
- Supabase SSR cookies; the Next.js 16 `src/proxy.ts` refreshes sessions on account routes.
- Protected dashboard and workspace onboarding use server-verified claims. Tenant reads and writes remain constrained by PostgreSQL RLS.
- New users create one organization workspace. The database trigger assigns its creator the `owner` role.
- Team role values in the database are `owner`, `admin`, and `member`. A client-editable profile cannot grant Super Administrator.
- Owners and admins can invite a confirmed-email account as a `member`. Invitations expire after seven days, reserve a seat, and must be accepted explicitly while signed in with the invited email. Invitation creation and acceptance enforce the workspace seat cap in PostgreSQL.
- Team members are listed to owners/admins through an authorization-checked RPC. Admins can remove members but cannot remove the owner or another admin; owners can remove admins. Pending invitations can be revoked.

The invitation flow is implemented locally and covered by token, redirect, and SQL-structure tests. Migration 0013 and the Resend sender have not been connected here, so invitation delivery and acceptance have not been tested against live Supabase. Do not treat live email, registration, reset, organization insertion, or tenant isolation as end-to-end tested until exercised against a configured project.

## Supabase setup

1. Create a Supabase project and set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (or the legacy anon-key fallback), `SUPABASE_SERVICE_ROLE_KEY`, and `NEXT_PUBLIC_APP_URL` in `.env.local` and the deployment secret store.
2. Apply `supabase/migrations/0001_initial_schema.sql` through `0020_function_default_privileges.sql` in order to a fresh project. Migrations 0019 and 0020 grant the Supabase Data API roles only the table privileges required by the app and remove the default `PUBLIC EXECUTE` function grant; PostgreSQL RLS policies still decide which rows each role can reach.
3. In Supabase Auth, enable email/password and email confirmation. Configure SMTP before inviting customers so confirmation and reset mail reaches them reliably.
4. Add the exact allowed callback URLs for local development and the production domain, including `/auth/callback`.
5. Register the founder account, confirm its email, then grant that account Super Administrator using the one-time SQL in [database.md](database.md).
6. Verify the `NEXT_PUBLIC_APP_URL` uses the production HTTPS domain and configure Resend sender variables for invitation email.
7. Test registration, confirmation, sign-in, reset, sign-out, organization creation, invitation acceptance using the exact confirmed email, seat-limit enforcement, member removal, and cross-tenant access with separate accounts before customer onboarding.

`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` is designed to be used by the browser SDK together with RLS. `SUPABASE_SERVICE_ROLE_KEY` is server-only and bypasses RLS; trusted server-side payment, public-product, AI, and scheduler handlers use it for narrowly scoped operations. Never add the service key to a `NEXT_PUBLIC_` variable.
