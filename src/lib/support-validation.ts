import { z } from "zod";

export const createSupportRequestSchema = z.object({
  organizationId: z.string().uuid(),
  subject: z.string().trim().min(5).max(160),
  message: z.string().trim().min(20).max(4000),
});

export const updateSupportRequestSchema = z.object({
  requestId: z.string().uuid(),
  status: z.enum(["open", "in_progress", "resolved", "closed"]),
  response: z.string().trim().max(4000).default(""),
});

export type SupportActionState = { message?: string; success?: boolean };
