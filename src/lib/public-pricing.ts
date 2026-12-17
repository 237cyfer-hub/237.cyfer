import { createClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "@/lib/supabase/config";

export const suggestedMonthlyXafPrices = {
  starter: 5_000,
  professional: 15_000,
  business: 45_000,
} as const;

export type PlanTier = keyof typeof suggestedMonthlyXafPrices;

export async function getPublicMonthlyXafPrices(): Promise<Record<PlanTier, number>> {
  const config = getSupabaseConfig();
  if (!config) return { ...suggestedMonthlyXafPrices };

  try {
    const supabase = createClient(config.url, config.key, {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }) },
    });
    const { data, error } = await supabase
      .from("plans")
      .select("tier, amount_minor")
      .eq("cadence", "monthly")
      .eq("currency", "XAF")
      .eq("is_active", true)
      .abortSignal(AbortSignal.timeout(2500));
    if (error) throw error;

    const prices: Record<PlanTier, number[]> = { starter: [], professional: [], business: [] };
    for (const row of data ?? []) {
      if (row.tier in prices) {
        const tier = row.tier as PlanTier;
        const amount = Number(row.amount_minor);
        if (Number.isSafeInteger(amount) && amount >= 0) prices[tier].push(amount);
      }
    }

    return {
      starter: Math.min(...(prices.starter.length ? prices.starter : [suggestedMonthlyXafPrices.starter])),
      professional: Math.min(...(prices.professional.length ? prices.professional : [suggestedMonthlyXafPrices.professional])),
      business: Math.min(...(prices.business.length ? prices.business : [suggestedMonthlyXafPrices.business])),
    };
  } catch (error) {
    console.warn("public_plan_fetch_failed", error instanceof Error ? error.name : "unknown");
    return { ...suggestedMonthlyXafPrices };
  }
}

export function formatXafPrice(amount: number, locale: "en" | "fr") {
  return new Intl.NumberFormat(locale === "fr" ? "fr-FR" : "en-US", { maximumFractionDigits: 0 }).format(amount);
}
