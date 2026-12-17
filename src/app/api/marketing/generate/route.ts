import { createHmac, randomUUID } from "node:crypto";
import { estimateAiCostUsd, estimateInputTokens } from "@/lib/ai/core";
import { readBoundedJson } from "@/lib/bounded-json";
import { AiProviderError, generateAssistantReply, isMarketingAiConfigured } from "@/lib/ai/providers";
import { getMarketingOrganizationContext } from "@/lib/marketing/access";
import { marketingGenerationSchema, marketingGenerationReservation, marketingSystemPrompt } from "@/lib/marketing/validation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

function json(message: string, status: number) { return Response.json({ error: message }, { status, headers: { "cache-control": "no-store" } }); }

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return json("Request origin could not be verified.", 403);
  const body = await readBoundedJson(request, 8_192);
  if (!body.ok) return json(body.reason === "too_large" ? "The campaign brief is too large." : body.reason === "invalid_content_type" ? "Send a JSON request." : "Enter a valid campaign brief.", body.reason === "too_large" ? 413 : body.reason === "invalid_content_type" ? 415 : 400);
  const parsed = marketingGenerationSchema.safeParse(body.value);
  if (!parsed.success) return json("Check the campaign title, channel, language and brief.", 400);

  const context = await getMarketingOrganizationContext(parsed.data.organizationId);
  if (!context) return json("An active Marketing AI subscription and workspace access are required.", 403);
  const appSecret = process.env.APP_SECRET;
  const admin = createSupabaseAdminClient();
  if (!admin || !appSecret || appSecret.length < 32) return json("Marketing AI is not configured for secure generation.", 503);
  if (!isMarketingAiConfigured()) return json("AI generation is unavailable until a provider, model, API key, cost rates and monthly budget are configured.", 503);

  const requestKey = createHmac("sha256", appSecret).update(`marketing-ai:${context.membership.organization_id}`).digest("hex");
  const { data: allowed, error: limitError } = await admin.rpc("consume_public_request_limit", {
    p_key_digest: requestKey, p_limit: 15, p_window_seconds: 600,
  });
  if (limitError) {
    console.error("marketing_ai_rate_limit_failed", { code: limitError.code });
    return json("Marketing AI is temporarily unavailable.", 503);
  }
  if (allowed !== true) return json("Generation limit reached. Please wait a few minutes.", 429);

  const { data: brand, error: brandError } = await context.supabase.from("marketing_brand_profiles")
    .select("brand_name,voice,audience,offer,call_to_action").eq("organization_id", context.membership.organization_id).maybeSingle();
  if (brandError || !brand) return json("Save your brand profile before generating content.", 400);

  const system = marketingSystemPrompt(parsed.data.language, {
    brandName: brand.brand_name, voice: brand.voice, audience: brand.audience, offer: brand.offer, callToAction: brand.call_to_action,
  }, parsed.data);
  const promptTokens = estimateInputTokens(`${system}\n${parsed.data.title}\n${parsed.data.brief}`) + 32;
  const reservedTokens = marketingGenerationReservation(promptTokens);
  const monthlyBudget = Number(process.env.AI_MONTHLY_BUDGET_USD);
  const reservedCost = estimateAiCostUsd(promptTokens, 512);
  if (reservedCost === null || !Number.isFinite(monthlyBudget) || monthlyBudget <= 0) return json("AI cost controls are not configured.", 503);

  const reservationId = randomUUID();
  const { data: usageEventId, error: reserveError } = await admin.rpc("reserve_marketing_ai_usage", {
    p_organization_id: context.membership.organization_id, p_reservation_id: reservationId,
    p_reserved_tokens: reservedTokens, p_reserved_cost_usd: reservedCost, p_monthly_budget_usd: monthlyBudget,
  });
  if (reserveError || typeof usageEventId !== "string") {
    const limited = reserveError?.code === "P0001";
    console.error("marketing_ai_usage_reservation_failed", { code: reserveError?.code });
    return json(limited ? "Your monthly Marketing AI usage limit has been reached." : "Marketing AI access could not be verified.", limited ? 429 : 403);
  }

  const model = process.env.AI_MARKETING_MODEL || process.env.AI_ASSISTANT_MODEL;
  let generated: Awaited<ReturnType<typeof generateAssistantReply>>;
  try {
    generated = await generateAssistantReply(system, [{ role: "user", content: `Create the ${parsed.data.contentType} for ${parsed.data.channel} based on this title and campaign brief.\n\nTitle: ${parsed.data.title}\nBrief: ${parsed.data.brief}` }], model);
  } catch (error) {
    await admin.from("usage_events").update({ event_type: "marketing.generation_failed", quantity: 0, estimated_cost_usd: 0,
      metadata: { failure: error instanceof AiProviderError ? error.reason : "unknown" } })
      .eq("id", usageEventId).eq("organization_id", context.membership.organization_id);
    console.error("marketing_ai_provider_failed", { reason: error instanceof AiProviderError ? error.reason : "unknown" });
    return json(error instanceof AiProviderError && error.reason === "not_configured" ? "AI generation is not configured." : "The AI provider could not complete this draft. Your saved content remains unchanged.", 503);
  }

  const cost = estimateAiCostUsd(generated.inputTokens, generated.outputTokens);
  if (cost === null || generated.text.length > 12_000) {
    await admin.from("usage_events").update({ event_type: "marketing.generation_failed", quantity: 0, estimated_cost_usd: 0,
      metadata: { failure: "invalid_usage_or_response" } }).eq("id", usageEventId).eq("organization_id", context.membership.organization_id);
    return json("The AI response could not be safely saved.", 502);
  }

  const { data: draft, error: draftError } = await admin.from("marketing_drafts").insert({
    organization_id: context.membership.organization_id, created_by: context.userId,
    content_type: parsed.data.contentType, language: parsed.data.language, channel: parsed.data.channel,
    title: parsed.data.title, brief: parsed.data.brief, content: generated.text,
    provider: generated.provider, model: generated.model, input_tokens: generated.inputTokens,
    output_tokens: generated.outputTokens, estimated_cost_usd: cost,
  }).select("id,title,content_type,language,channel,content,provider,model,input_tokens,output_tokens,estimated_cost_usd,created_at").single();
  if (draftError || !draft) {
    await admin.from("usage_events").update({ event_type: "marketing.generation_failed", quantity: generated.inputTokens + generated.outputTokens, estimated_cost_usd: cost,
      metadata: { failure: "draft_persist_failed" } }).eq("id", usageEventId).eq("organization_id", context.membership.organization_id);
    console.error("marketing_ai_draft_save_failed", { code: draftError?.code });
    return json("The draft could not be saved. Please retry after checking your connection.", 503);
  }

  const { error: usageError } = await admin.from("usage_events").update({ event_type: "marketing.generation_completed",
    quantity: generated.inputTokens + generated.outputTokens, provider: generated.provider, model: generated.model,
    input_tokens: generated.inputTokens, output_tokens: generated.outputTokens, estimated_cost_usd: cost,
    metadata: { draft_id: draft.id, content_type: parsed.data.contentType, channel: parsed.data.channel },
  }).eq("id", usageEventId).eq("organization_id", context.membership.organization_id).eq("event_type", "marketing.generation_reserved");
  if (usageError) console.error("marketing_ai_usage_persist_failed", { draftId: draft.id, code: usageError.code });
  return Response.json({ draft }, { status: 201, headers: { "cache-control": "no-store" } });
}
