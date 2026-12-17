# CYFER Booking AI — MVP operations

## Local product scope

Booking AI gives each subscribed organization one public booking profile, services, weekly availability, and an appointment workspace. The business sets an IANA timezone (Cameroon defaults to Africa/Douala) and XAF, EUR, or USD service prices. Availability is configured in 15-minute increments. Customers can book up to 90 days ahead, at least 30 minutes before an appointment.

The public page shows active services and available times in the business timezone. Booking creation runs in a database transaction: it checks the active product/subscription and service, locks an organization/day key, rechecks the requested slot, and rejects overlaps. An Idempotency-Key prevents duplicate booking rows if a request is repeated. Customer name, email, optional phone/note, locale, and explicit consent timestamp are stored in the tenant workspace.

The confirmation response includes a private link for cancellation or rescheduling. The link token is derived with server-side HMAC; only a SHA-256 hash is stored. The management RPC checks the token, current slug, appointment status, future start, and slot availability before changing the record. The public page can be embedded as an iframe; it sends requests to CYFER from within the frame.

The workspace provides service and schedule administration, recent/upcoming appointment records, status changes, appointment counts, public-page preview, and iframe embed code. The current MVP is for one staff calendar per organization; it does not model multiple team members, rooms, buffers, deposits, recurring events, or third-party calendar synchronization.

## Confirmation and reminder email

Booking uses the shared Resend settings from Flow operations: RESEND_API_KEY and a verified EMAIL_FROM. Confirmation and change emails are sent to the customer's supplied email. If email is not configured or Resend rejects a request, the booking remains saved; the page still returns the private management link and reports that email was not sent.

Vercel Cron invokes /api/cron/booking every 15 minutes. The job claims upcoming appointments in a 45-minute window around the 24-hour mark, sends a reminder, and records successful delivery. Failed messages become eligible for a later retry. The endpoint requires Authorization: Bearer <CRON_SECRET>. The configured cadence requires Vercel Pro when using Cron; Vercel Hobby is for personal, non-commercial use and is not suitable for CYFER production. Vercel classified Cron Jobs as legacy on December 16, 2026, while noting existing jobs continue; Vercel Schedules is its public-beta successor. Any migration needs a matching change to schedule configuration and invocation verification. See the [Vercel Cron](https://vercel.com/docs/cron-jobs), [Schedules](https://vercel.com/docs/schedules), and [Hobby plan](https://vercel.com/docs/plans/hobby) documentation.

## Setup

1. Apply migrations 0001 through 0007.
2. Configure Supabase URL, publishable key, and server-only service-role key.
3. Set APP_SECRET to at least 32 characters and NEXT_PUBLIC_APP_URL to the canonical HTTPS host.
4. Configure Resend and verify EMAIL_FROM.
5. Configure CRON_SECRET and enable the Vercel cron schedule (or an equivalent protected scheduler).
6. Give the organization an active Booking subscription; plan limits/prices remain stored in plans.
7. In Booking Workspace, set the business timezone and public slug, create a service, and add availability.
8. Test a booking, repeated idempotency key, overlapping booking, cancellation, reschedule conflict, and reminder delivery in a test tenant before enabling customer traffic.

The public availability and booking APIs are rate-limited by a server-derived client address digest. If the hosting platform does not set x-real-ip, the fallback bucket is shared for that slug, so configure the platform proxy correctly before launch. The booking token query parameter is served with Referrer-Policy: no-referrer and noindex; treat it as a private bearer link.

## Verification status

The Booking application code, request validation, HMAC/token helpers, route compilation, and production bundle are checked locally. The seven migrations have not been executed against PostgreSQL/Supabase in this worktree. Live transactional email, cron scheduling, RLS, transaction locking, and production customer journeys remain unverified until credentials and a project are available.

