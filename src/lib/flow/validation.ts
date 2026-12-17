import { z } from "zod";

export const FLOW_MAX_STEPS = 6;
const pathSchema = z.string().trim().min(1).max(80).regex(/^[A-Za-z][A-Za-z0-9_.-]*$/);

export const flowStepSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("condition"), config: z.object({ path: pathSchema, operator: z.enum(["equals", "contains", "exists"]), value: z.string().max(200).default("") }) }),
  z.object({ type: z.literal("email"), config: z.object({ to: z.string().trim().email().max(254), subject: z.string().trim().min(1).max(160), body: z.string().trim().min(1).max(3000) }) }),
  z.object({ type: z.literal("webhook"), config: z.object({ url: z.string().trim().url().max(2048).refine(isSafeWebhookUrl) }) }),
  z.object({ type: z.literal("create_lead"), config: z.object({}) }),
  z.object({ type: z.literal("delay"), config: z.object({ seconds: z.number().int().min(1).max(5) }) }),
]);

export type FlowStepDefinition = z.infer<typeof flowStepSchema>;
export type FlowTriggerType = "form_submission" | "webhook" | "schedule" | "manual";

export function parseFlowStepDefinition(value: unknown) {
  return flowStepSchema.safeParse(value);
}

export function isSafeWebhookUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && (!url.port || url.port === "443")
      && url.hostname.length <= 253 && !url.hostname.endsWith(".");
  } catch {
    return false;
  }
}

export function normalizeFlowDomains(value: string) {
  const entries = [...new Set(value.split(/[\n,]+/).map(entry => entry.trim().toLowerCase()).filter(Boolean))];
  if (entries.length < 1 || entries.length > 20) return null;
  const normalized: string[] = [];
  for (const entry of entries) {
    const wildcard = entry.startsWith("*.");
    const hostname = wildcard ? entry.slice(2) : entry;
    if (!hostname || hostname.includes("*") || hostname.includes("/") || hostname.includes(":") || hostname.includes("@")) return null;
    try {
      const parsed = new URL(`https://${hostname}`);
      if (parsed.hostname !== hostname || parsed.pathname !== "/" || !hostname.includes(".")) return null;
      normalized.push(`${wildcard ? "*." : ""}${parsed.hostname}`);
    } catch {
      return null;
    }
  }
  return normalized;
}

export function allowedFlowOrigin(origin: string | null, domains: string[]) {
  if (!origin) return false;
  let parsed: URL;
  try { parsed = new URL(origin); } catch { return false; }
  if (parsed.protocol !== "https:" && parsed.hostname !== "localhost" && parsed.hostname !== "127.0.0.1") return false;
  const hostname = parsed.hostname.toLowerCase();
  return domains.some(entry => entry.startsWith("*.") ? hostname.endsWith(entry.slice(1)) : hostname === entry);
}

export function parseFlowDefinition(formData: FormData) {
  const organizationId = z.string().uuid().safeParse(formData.get("organizationId"));
  const workflowIdValue = String(formData.get("workflowId") ?? "");
  const workflowId = workflowIdValue ? z.string().uuid().safeParse(workflowIdValue) : null;
  const name = String(formData.get("name") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const triggerType = String(formData.get("triggerType") ?? "");
  const rawSteps = String(formData.get("stepsJson") ?? "");
  let steps: unknown;
  try { steps = JSON.parse(rawSteps); } catch { return null; }
  const parsedSteps = z.array(flowStepSchema).min(1).max(FLOW_MAX_STEPS).safeParse(steps);
  if (!organizationId.success || (workflowId && !workflowId.success) || !parsedSteps.success || name.length < 2 || name.length > 80 || description.length > 500) return null;
  if (!["form_submission", "webhook", "schedule", "manual"].includes(triggerType)) return null;

  let triggerConfig: Record<string, unknown> = {};
  if (triggerType === "form_submission") {
    const domains = normalizeFlowDomains(String(formData.get("allowedDomains") ?? ""));
    if (!domains) return null;
    triggerConfig = { allowed_domains: domains };
  } else if (triggerType === "schedule") {
    const everyMinutes = Number(formData.get("everyMinutes"));
    if (!Number.isInteger(everyMinutes) || everyMinutes < 5 || everyMinutes > 10080) return null;
    triggerConfig = { every_minutes: everyMinutes };
  }
  return {
    organizationId: organizationId.data,
    workflowId: workflowId?.success ? workflowId.data : null,
    name,
    description,
    triggerType: triggerType as FlowTriggerType,
    triggerConfig,
    enabled: formData.get("enabled") === "on",
    steps: parsedSteps.data,
  };
}

export function sanitizeFlowPayload(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length > 40) return null;
  const payload: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  for (const [key, item] of entries) {
    if (!/^[A-Za-z][A-Za-z0-9_-]{0,79}$/.test(key)) return null;
    if (typeof item === "string") payload[key] = item.slice(0, 2000);
    else if (typeof item === "number" && Number.isFinite(item)) payload[key] = item;
    else if (typeof item === "boolean" || item === null) payload[key] = item;
    else if (Array.isArray(item)) {
      if (item.length > 20 || item.some(value => value !== null && typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean")) return null;
      payload[key] = item.map(value => typeof value === "string" ? value.slice(0, 500) : value);
    }
    else return null;
  }
  return payload;
}
