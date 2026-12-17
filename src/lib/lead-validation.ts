import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { z } from "zod";
import { resolveTrustedClientIp } from "./request-ip.ts";

export const leadSchema = z.object({
  name: z.string().trim().min(2).max(120),
  company: z.string().trim().min(1).max(160),
  email: z.string().trim().email().max(254),
  phone: z.string().trim().max(40).optional().default(""),
  industry: z.string().trim().max(120).optional().default(""),
  business_challenges: z.string().trim().min(5).max(2000),
  desired_automation: z.string().trim().min(5).max(2000),
  locale: z.enum(["en", "fr"]).default("en"),
  website: z.string().max(200).optional().default(""),
});

export function resolveClientIpHeader(vercelForwardedFor: string | null, realIp: string | null) {
  return resolveTrustedClientIp(vercelForwardedFor, realIp);
}

export function leadRateLimitKeys(input: {
  email: string;
  clientAddress: string | null;
  secret: string;
}) {
  const emailDigest = createHmac("sha256", input.secret)
    .update(`lead:email:${input.email.trim().toLowerCase()}`)
    .digest("hex");
  const address = input.clientAddress?.trim() ?? "";
  const ipDigest = isIP(address)
    ? createHmac("sha256", input.secret).update(`lead:ip:${address}`).digest("hex")
    : null;

  return { emailDigest, ipDigest };
}
