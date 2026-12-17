import { createHash, createHmac } from "node:crypto";

export function bookingRequestKeyHash(key: string, appSecret: string) {
  return createHmac("sha256", appSecret).update(`booking-request:${key}`).digest("hex");
}

export function bookingManageToken(key: string, organizationId: string, appSecret: string) {
  return createHmac("sha256", appSecret).update(`booking-manage:${organizationId}:${key}`).digest("hex");
}

export function bookingManageTokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function bookingRateLimitDigest(slug: string, clientAddress: string, appSecret: string) {
  return createHmac("sha256", appSecret).update(`booking:${slug}:${clientAddress}`).digest("hex");
}
