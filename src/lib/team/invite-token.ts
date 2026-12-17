import { createHash, randomBytes } from "node:crypto";
import { inviteTokenSchema } from "../auth-validation.ts";

export function createInviteToken() {
  const token = randomBytes(32).toString("hex");
  return { token, tokenHash: hashInviteToken(token) };
}

export function hashInviteToken(token: string) {
  if (!inviteTokenSchema.safeParse(token).success) throw new Error("Invalid invitation token");
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function isInviteToken(value: unknown): value is string {
  return typeof value === "string" && inviteTokenSchema.safeParse(value).success;
}
