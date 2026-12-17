# Product MVP Specifications

Each product is sold and enabled independently while sharing one identity, tenant, billing, usage, and support layer. Starter/Professional/Business entitlements are stored in `plans.limits` and are enforced server-side.

| Product | Initial buyer and problem | Paid MVP boundary | Explicit later integration |
|---|---|---|---|
| CYFER AI Assistant | Hotels, online shops, schools and service firms answering repeat questions | Implemented locally: multiple assistants, instructions, bounded TXT/PDF/DOCX extraction, keyword-retrieved context, chat history, an EN/FR embeddable website widget, consent-based lead capture, human handoff, and token/cost caps. Live use still requires migrations 0001–0005 and AI/Supabase credentials. | WhatsApp and voice only after provider approval and API keys |
| CYFER Flow | SMBs and agencies moving form data by hand | Implemented locally: allowed-origin website form, bearer-secret webhook with idempotency key, manual test queue, UTC interval schedules (5 minutes–7 days), up to six condition/email/webhook/consent-based lead/delay steps, revisioned execution history and monthly quota. Outbound webhooks require HTTPS/443 and are DNS-checked/pinned to public IPs; emails go only to the configured recipient through Resend. | Live email requires Resend key and verified sender. One queued or due run per cron minute; Vercel Pro is required for the configured cadence. High-throughput background work needs a dedicated queue/worker. |
| CYFER Booking AI | Hotels, salons, clinics and consultants coordinating availability | Implemented locally: bilingual public page and iframe embed, IANA timezone, XAF/EUR/USD services, weekly 15-minute hours, 90-day slot search, transactionally overlap-safe booking, consent capture, idempotency, one-time cancel/reschedule link, tenant workspace, status changes and a 24-hour reminder cron. Confirmation/reminder email requires a verified Resend sender. One calendar per business; no staff/resource calendars or deposits yet. | Calendar sync, team/resource scheduling, and Mobile Money deposits after provider setup |
| CYFER Business Desk | Sole traders and small businesses managing customer records, proposals, invoices and follow-up | Implemented locally: tenant/subscription-gated customers and catalog, multi-line quotations and invoices with server-calculated tax/totals, expiry and manager-recorded quote decisions, atomic conversion of an accepted quote into an invoice, partial/full payment records, revenue/outstanding summary and browser print-to-PDF for a single quote or invoice. Reminders open a prepared email in the user's mail app. | Automatic quote/invoice delivery, tax-compliant invoice numbering/templates and local accounting export after accountant review |
| CYFER Marketing AI | Retailers and small marketing teams writing bilingual campaigns | Implemented locally: reusable brand voice, EN/FR social posts, ad copy, product descriptions, marketing emails, campaign ideas and hashtag drafts; generation history; plan calendar; server-side AI provider adapter; per-workspace token and global spend caps | Image generation and social publishing only after keys, API permissions, and product review; calendar entries are planning records, not published posts |

## Suggested initial subscription prices

Proposed **per product, per organization**, subject to founder validation. When Supabase is configured, the public pricing display reads active XAF monthly plan rows from `plans` (the lowest active amount per tier is shown as “from”); without a configured database it uses the single suggested-price fallback in `src/lib/public-pricing.ts`. The Super Admin console can edit prices and limits after migrations 0001 and 0002 are applied and an admin grant exists. Amounts are price hypotheses, not market research or guaranteed conversion rates. Notch Pay checkout is XAF-only and remains unavailable until production credentials and merchant approval are configured.

| Tier | XAF / month | EUR / month | USD / month | Initial limits |
|---|---:|---:|---:|---|
| Starter | 5,000 | 9 | 10 | 1 seat, 1 active project/assistant, conservative monthly usage cap |
| Professional | 15,000 | 25 | 29 | 3 seats, 5 active projects, higher usage and history |
| Business | 45,000 | 75 | 85 | 10 seats, 20 active projects, team reporting and priority support |

Quarterly price: 3 monthly payments less 5%. Annual price: 10 monthly payments. Local XAF figures are anchor prices; EUR/USD figures are independently configured prices and are not converted at checkout. Final amounts should be validated with 5–10 paid design partners and adjusted for gateway fees, AI cost, and support time. If bought together, a bundle can be added later as a separate plan instead of silently discounting single products.

## Cost and margin controls

Cost depends mainly on AI tokens, extracted document volume, email, storage, and payment fees. Each product has hard limits and a usage ledger. Starter is intentionally capped; Business adds more seats and operational usage, not unlimited AI. Track cost by provider/model and workspace before relaxing limits.

### First-pass monthly cost envelope

| Product | AI/API cost assumption per paid workspace | Other variable cost |
|---|---|---|
| AI Assistant | 20k / 250k / 1M total-token caps: up to about $0.20 / $2.50 / $10.00 if every token were billed at Claude Sonnet 5.5's $10 per million output-token rate | Private document storage and email; included within shared storage quota until overage |
| Flow | $0 AI inference by default; workflow runs are capped at plan limits | Email delivery and webhook traffic depend on the provider/action mix |
| Booking AI | $0 AI inference by default | Confirmation/reminder email; optional SMS/WhatsApp excluded until an API is selected |
| Business Desk | $0 AI inference by default; PDF is generated by the app | Invoice/email storage and delivery |
| Marketing AI | Same per-product token envelope as AI Assistant | Image generation is excluded and requires a separate provider key and hard cap |

The total-token envelope above is a strict upper estimate, assuming every token is the more expensive output type. With Claude Sonnet 5.5's current $2/M input and $10/M output prices, a typical input-heavy request costs less. OpenAI is an interchangeable provider and has its own model-specific token schedule. Costs must be refreshed when the model or vendor changes; no AI model is enabled until a key and monthly spend cap are supplied.

Shared production baseline (one project/one paid Vercel seat): Supabase Pro starts at $25/month for the first project; Vercel Pro is $20/month and includes $20 of usage credits, for about $45/month before overages. Vercel Schedules, if adopted later, are billed on Pro/Enterprise at $5 per 1M runs and $10 per 1M schedule creations; this beta service is not in use by the current deployment. Resend Free includes 3,000 emails/month with a 100/day limit, so early transactional email can remain $0 within that quota; Pro is $20/month for 50,000 emails. A `.com` purchased through Vercel is currently listed at $11.90/year; domain availability is unverified. Vercel's Hobby plan is limited to personal, non-commercial use, so this commercial app needs Pro or another commercial host. Budget further for additional Vercel seats/projects, email above quota, usage overages, AI, and fees. Do not divide the shared bill into per-product cost of service; track workspace usage and infrastructure before claiming margin. Notch Pay's Cameroon merchant Schedule 1 lists 2.5% per successful collection, excluding applicable taxes; it also lists 1% per transfer. The 2.5% processing estimate is 125 / 375 / 1,125 XAF on proposed monthly prices of 5,000 / 15,000 / 45,000, before tax, refunds, and payout costs. Fees/tax and settlement for EUR/USD need a separately confirmed provider.

### Contribution margin proxy (XAF monthly subscriptions)

This is a planning proxy, not a complete gross-margin claim. It assumes Notch Pay approves CYFER's own subscription sales, charges 2.5% rounded up on each successful XAF payment, and the workspace uses the entire plan AI cap as output tokens at the current Claude Sonnet 5.5 output rate. For the USD-to-XAF illustration only, use a fixed planning assumption of **600 XAF per USD**; it is not a quoted exchange rate or provider settlement rate. The proxy subtracts collection fee and the maximum AI token estimate from the XAF plan price:

| Tier | Proposed price | Collection fee (2.5%) | Max AI cost for Assistant/Marketing AI | Contribution proxy for AI products | Proxy margin | Contribution proxy for non-AI products | Proxy margin |
|---|---:|---:|---:|---:|---:|---:|---:|
| Starter | 5,000 XAF | 125 XAF | 120 XAF | 4,755 XAF | 95.1% | 4,875 XAF | 97.5% |
| Professional | 15,000 XAF | 375 XAF | 1,500 XAF | 13,125 XAF | 87.5% | 14,625 XAF | 97.5% |
| Business | 45,000 XAF | 1,125 XAF | 6,000 XAF | 37,875 XAF | 84.2% | 43,875 XAF | 97.5% |

These percentages exclude the $45/month shared hosting/database baseline, any overage, tax, transfer fees, refund processing, email, storage, support, sales costs, and non-AI workflow or booking expenses. They are contribution before shared and operational costs and must not be advertised as realized profitability. Recalculate with actual provider invoices, payment mix, exchange/settlement costs, and measured per-workspace usage before changing caps or making margin claims.

Prices rechecked 2026-12-17: [Claude Sonnet 5.5 pricing](https://www.anthropic.com/claude-sonnet-5-5), [OpenAI API token pricing](https://developers.openai.com/api/docs/pricing), [Supabase Pro](https://supabase.com/pricing), [Vercel Pro](https://vercel.com/pricing), [Vercel Hobby and commercial-use terms](https://vercel.com/legal/terms), [Vercel Schedules pricing](https://vercel.com/changelog/vercel-schedules-is-now-in-public-beta), [Vercel Cron legacy notice](https://vercel.com/changelog/cron-jobs-now-support-100-per-project-on-every-plan), [Vercel domain prices](https://vercel.com/domains/pricing), [Resend pricing](https://resend.com/pricing), [Notch Pay Cameroon pricing](https://www.notchpay.co/fr/pricing), and the [Notch Pay merchant agreement updated November 1, 2026](https://www.notchpay.co/policies/merchant-agreement). Vercel currently lists `.com` registration at $11.90/year; domain availability is not checked.

