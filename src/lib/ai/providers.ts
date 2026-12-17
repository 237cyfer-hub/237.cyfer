import "server-only";

import { parseAnthropicMessage, parseOpenAiResponse, type AiMessage } from "@/lib/ai/core";

export type AiGeneration = { text: string; provider: "anthropic" | "openai"; model: string; inputTokens: number; outputTokens: number };

export class AiProviderError extends Error {
  constructor(readonly reason: "not_configured" | "provider_error" | "invalid_response") {
    super(reason);
    this.name = "AiProviderError";
  }
}

export function isAssistantAiConfigured() {
  const provider = process.env.AI_PROVIDER;
  const monthlyBudget = Number(process.env.AI_MONTHLY_BUDGET_USD);
  const inputRate = Number(process.env.AI_INPUT_USD_PER_MILLION);
  const outputRate = Number(process.env.AI_OUTPUT_USD_PER_MILLION);
  return Boolean(process.env.AI_ASSISTANT_MODEL && Number.isFinite(monthlyBudget) && monthlyBudget > 0
    && Number.isFinite(inputRate) && inputRate >= 0 && Number.isFinite(outputRate) && outputRate >= 0
    && ((provider === "anthropic" && process.env.ANTHROPIC_API_KEY) || (provider === "openai" && process.env.OPENAI_API_KEY)));
}

export function isMarketingAiConfigured() {
  const provider = process.env.AI_PROVIDER;
  const model = process.env.AI_MARKETING_MODEL || process.env.AI_ASSISTANT_MODEL;
  const monthlyBudget = Number(process.env.AI_MONTHLY_BUDGET_USD);
  const inputRate = Number(process.env.AI_INPUT_USD_PER_MILLION);
  const outputRate = Number(process.env.AI_OUTPUT_USD_PER_MILLION);
  return Boolean(model && Number.isFinite(monthlyBudget) && monthlyBudget > 0
    && Number.isFinite(inputRate) && inputRate >= 0 && Number.isFinite(outputRate) && outputRate >= 0
    && ((provider === "anthropic" && process.env.ANTHROPIC_API_KEY) || (provider === "openai" && process.env.OPENAI_API_KEY)));
}

export async function generateAssistantReply(system: string, messages: AiMessage[], modelOverride?: string): Promise<AiGeneration> {
  const provider = process.env.AI_PROVIDER;
  const model = modelOverride || process.env.AI_ASSISTANT_MODEL;
  if (!model || (provider !== "anthropic" && provider !== "openai")) throw new AiProviderError("not_configured");

  if (provider === "anthropic") {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) throw new AiProviderError("not_configured");
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      cache: "no-store",
      signal: AbortSignal.timeout(45_000),
      headers: { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model, max_tokens: 512, system, messages }),
    });
    if (!response.ok) throw new AiProviderError("provider_error");
    const parsed = parseAnthropicMessage(await response.json());
    if (!parsed) throw new AiProviderError("invalid_response");
    return { ...parsed, provider, model: parsed.model };
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new AiProviderError("not_configured");
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    cache: "no-store",
    signal: AbortSignal.timeout(45_000),
    headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model,
      instructions: system,
      input: messages.map(message => ({ role: message.role, content: message.content })),
      max_output_tokens: 512,
      store: false,
    }),
  });
  if (!response.ok) throw new AiProviderError("provider_error");
  const parsed = parseOpenAiResponse(await response.json());
  if (!parsed) throw new AiProviderError("invalid_response");
  return { ...parsed, provider, model: parsed.model };
}
