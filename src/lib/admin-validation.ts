import { z } from "zod";

export const adminPlanSchema = z.object({
  planId: z.string().uuid(),
  amountMajor: z.coerce.number().finite().min(0).max(1_000_000_000),
  seats: z.coerce.number().int().min(1).max(10_000),
  projects: z.coerce.number().int().min(1).max(100_000),
  monthlyAiTokens: z.coerce.number().int().min(0).max(100_000_000_000),
  monthlyWorkflowRuns: z.coerce.number().int().min(0).max(100_000_000),
});

export const organizationStatusSchema = z.object({
  organizationId: z.string().uuid(),
  status: z.enum(["active", "suspended"]),
});

export const adminRefundSchema = z.object({
  paymentId: z.string().uuid(),
  amountMinor: z.coerce.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  reason: z.string().trim().min(5).max(500),
  requestKey: z.string().uuid(),
});

export type AdminActionState = { message?: string; success?: boolean };
