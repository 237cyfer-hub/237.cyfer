import { z } from "zod";

export const emailSchema = z.string().trim().email().max(254);
export const inviteTokenSchema = z.string().regex(/^[a-f0-9]{64}$/);
export const signInSchema = z.object({ email: emailSchema, password: z.string().min(1).max(128) });
export const signUpSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: emailSchema,
  password: z.string().min(12).max(128),
});
export const passwordResetSchema = z.object({ password: z.string().min(12).max(128) });
export const organizationSchema = z.object({
  name: z.string().trim().min(2).max(160),
  currency: z.enum(["XAF", "EUR", "USD"]),
});

export type AuthFieldName = "email" | "password" | "fullName" | "name" | "currency";
export type AuthActionState = {
  message?: string;
  errors?: Partial<Record<AuthFieldName, string[]>>;
};
