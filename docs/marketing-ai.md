# CYFER Marketing AI

## Included in the local MVP

- Workspace routes: `/marketing-ai/app` and `/fr/marketing-ai/app`.
- Brand voice, audience, offer and preferred call to action saved once per organization. Owners and admins can edit it; entitled team members can read it and create drafts.
- Draft formats: social posts, ad copy, product descriptions, marketing emails, campaign ideas and hashtag suggestions, in French or English.
- Recent generation history stores the prompt brief, output, provider/model, token counts and estimated cost.
- A human-managed calendar can associate scheduled content with a saved draft and track scheduled, done or cancelled status.
- AI calls use the existing server-only Anthropic/OpenAI adapter. A database reservation checks the product's monthly token limit and global monthly AI budget before calling a provider. The endpoint also applies a per-workspace request limit.

## Required setup

1. Apply migrations `0001` through `0009` in order. Migration `0008_marketing_ai.sql` creates tables, RLS read policies and guarded write/usage RPCs; `0009_security_hardening.sql` tightens schema and function privileges.
2. Configure Supabase URL, publishable key, and service-role key in deployment secrets.
3. Set `APP_SECRET` to a random secret with at least 32 characters. It protects the per-workspace request-limit digest.
4. Set `AI_PROVIDER` to `anthropic` or `openai`, provide the matching provider API key, configure `AI_MARKETING_MODEL` (or `AI_ASSISTANT_MODEL` as fallback), set `AI_MONTHLY_BUDGET_USD`, and provide input/output USD-per-million token rates. These are server-only variables.
5. Activate a Marketing AI subscription with `monthly_ai_tokens` in plan limits. The customer owner/admin saves the brand profile before generation is enabled.

The initial prompt permits up to 1,800 characters. Generation is limited to 15 requests per workspace per 10 minutes and at most 512 output tokens per draft. Token and cost checks are shared with the central AI ledger. There is no image generation, auto-publishing, social account connection, content approval workflow, or analytics from social networks. Calendar status “done” is an internal planning marker only.

## Data and privacy notes

Draft briefs and generated copy are saved in the organization's private database workspace. Do not put passwords, customer personal data, confidential strategy or regulated information into prompts. Generated claims can be wrong; a human must review copy and confirm offers, prices, legal claims and platform rules before publication. AI provider calls remain disabled until the relevant provider configuration is present. No provider credentials are sent to the browser.

Database and provider behavior is not verified until migration execution and a live sandbox call are completed with the founder's accounts.
