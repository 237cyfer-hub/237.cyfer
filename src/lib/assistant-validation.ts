import { z } from "zod";

export const MAX_ASSISTANT_DOCUMENT_BYTES = 20 * 1024 * 1024;
export const MAX_ASSISTANT_DOCUMENT_TEXT = 120_000;

export const assistantIdentitySchema = z.object({
  organizationId: z.string().uuid(),
  assistantId: z.string().uuid().optional(),
});

export const assistantUploadSchema = z.object({
  assistantId: z.string().uuid(),
  filename: z.string().min(1).max(140),
  mimeType: z.enum([
    "application/pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "text/plain",
  ]),
  size: z.number().int().min(1).max(MAX_ASSISTANT_DOCUMENT_BYTES),
});

const days = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;
const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

function normalizeDomainList(value: string) {
  const domains = [...new Set(value.split(/[\n,]+/).map(domain => domain.trim().toLowerCase()).filter(Boolean))];
  if (domains.length > 20) return null;
  const normalized: string[] = [];
  for (const entry of domains) {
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

export function parseAssistantSettings(formData: FormData) {
  const identity = assistantIdentitySchema.safeParse({ organizationId: formData.get("organizationId"), assistantId: formData.get("assistantId") || undefined });
  if (!identity.success) return null;
  const name = String(formData.get("name") ?? "").trim();
  const personality = String(formData.get("personality") ?? "").trim();
  const instructions = String(formData.get("instructions") ?? "").trim();
  const timezone = String(formData.get("timezone") ?? "").trim();
  const status = String(formData.get("status") ?? "draft");
  const captureLeads = formData.get("captureLeads") === "on";
  const allowedDomains = normalizeDomainList(String(formData.get("allowedDomains") ?? ""));
  if (name.length < 2 || name.length > 80 || personality.length > 600 || instructions.length > 6000 || !timezone || timezone.length > 80 || !allowedDomains || !["draft", "published", "paused"].includes(status)) return null;
  try {
    new Intl.DateTimeFormat("en", { timeZone: timezone });
  } catch {
    return null;
  }
  const weekly: Record<string, { enabled: boolean; open: string; close: string }> = {};
  for (const day of days) {
    const open = String(formData.get(`open_${day}`) ?? "09:00");
    const close = String(formData.get(`close_${day}`) ?? "17:00");
    const enabled = formData.get(`enabled_${day}`) === "on";
    if (!timePattern.test(open) || !timePattern.test(close) || (enabled && open >= close)) return null;
    weekly[day] = { enabled, open, close };
  }
  if (status === "published" && (allowedDomains.length === 0 || instructions.length === 0)) return null;
  return {
    ...identity.data,
    name,
    personality,
    instructions,
    timezone,
    openingHours: { timezone, weekly },
    allowedDomains,
    captureLeads,
    status,
  };
}

export function allowedWidgetOrigin(origin: string | null, domains: string[]) {
  if (!origin) return false;
  let parsed: URL;
  try { parsed = new URL(origin); } catch { return false; }
  if (parsed.protocol !== "https:" && parsed.hostname !== "localhost" && parsed.hostname !== "127.0.0.1") return false;
  const hostname = parsed.hostname.toLowerCase();
  return domains.some(entry => {
    const domain = entry.toLowerCase();
    return domain.startsWith("*.") ? hostname.endsWith(domain.slice(1)) : hostname === domain;
  });
}

export function documentExtension(filename: string) {
  const extension = filename.split(".").pop()?.toLowerCase();
  if (extension === "pdf") return "pdf";
  if (extension === "docx") return "docx";
  if (extension === "txt") return "txt";
  return null;
}
