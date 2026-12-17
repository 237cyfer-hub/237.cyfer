import { z } from "zod";

export const profileSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  locale: z.enum(["en", "fr"]),
});

export type ProfileActionState = {
  message?: string;
  errors?: Partial<Record<"fullName" | "locale", string[]>>;
};
