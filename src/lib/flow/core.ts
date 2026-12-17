import { createHash, createHmac } from "node:crypto";
import { isIP } from "node:net";
import type { FlowStepDefinition } from "@/lib/flow/validation";

export function isPublicIpAddress(address: string) {
  const family = isIP(address);
  if (family === 4) {
    const [a, b, c] = address.split(".").map(Number);
    if (a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127)
      || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && (b === 0 || b === 168 || b === 2 || (b === 88 && c === 99)))
      || (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100)))
      || (a === 203 && b === 0 && c === 113)) return false;
    return true;
  }
  if (family !== 6) return false;
  const lower = address.toLowerCase();
  const parts = lower.split(":");
  const first = Number.parseInt(parts[0] || "0", 16);
  const second = Number.parseInt(parts[1] || "0", 16);
  if (lower === "::" || lower === "::1" || lower.startsWith("::ffff:")
    || first < 0x2000 || first > 0x3fff || first === 0x2002 || first === 0x3fff
    || (first === 0x2001 && second < 0x0200) || lower.startsWith("2001:db8:")
    || lower.startsWith("fc") || lower.startsWith("fd") || lower.startsWith("fe8")
    || lower.startsWith("fe9") || lower.startsWith("fea") || lower.startsWith("feb")
    || lower.startsWith("ff")) return false;
  return true;
}

function getPathValue(payload: Record<string, unknown>, path: string) {
  let value: unknown = payload;
  for (const part of path.split(".")) {
    if (!value || typeof value !== "object" || !Object.hasOwn(value, part)) return undefined;
    value = (value as Record<string, unknown>)[part];
  }
  return value;
}

export function evaluateFlowCondition(payload: Record<string, unknown>, config: Extract<FlowStepDefinition, { type: "condition" }>["config"]) {
  const value = getPathValue(payload, config.path);
  if (config.operator === "exists") return value !== undefined && value !== null && String(value).length > 0;
  const actual = value === undefined || value === null ? "" : String(value);
  if (config.operator === "contains") return actual.toLocaleLowerCase().includes(config.value.toLocaleLowerCase());
  return actual === config.value;
}

export function renderFlowTemplate(template: string, payload: Record<string, unknown>) {
  return template.replace(/\{\{\s*([A-Za-z][A-Za-z0-9_.-]{0,79})\s*\}\}/g, (_match, path: string) => {
    const value = getPathValue(payload, path);
    return value === undefined || value === null ? "" : String(value).slice(0, 2000);
  });
}

export function flowWebhookSecretHash(secret: string, appSecret: string) {
  return createHmac("sha256", appSecret).update(secret).digest("hex");
}

export function flowRateLimitDigest(workflowId: string, clientAddress: string, appSecret: string) {
  return createHmac("sha256", appSecret).update(`${workflowId}:${clientAddress}`).digest("hex");
}

export function flowIdempotencyKey(value: string | null) {
  if (value && /^[A-Za-z0-9._:-]{8,128}$/.test(value)) return value;
  return createHash("sha256").update(crypto.randomUUID()).digest("hex");
}
