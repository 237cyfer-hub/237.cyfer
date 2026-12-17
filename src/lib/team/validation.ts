import { z } from "zod";
import { emailSchema, inviteTokenSchema } from "@/lib/auth-validation";

export const inviteMemberSchema = z.object({
  organizationId: z.string().uuid(),
  email: emailSchema,
});

export const teamMutationSchema = z.object({
  organizationId: z.string().uuid(),
  intent: z.enum(["remove_member", "revoke_invite"]),
  targetId: z.string().uuid(),
});

export const acceptInviteSchema = z.object({
  token: inviteTokenSchema,
  locale: z.enum(["en", "fr"]),
});

export type TeamActionState = { message?: string };
