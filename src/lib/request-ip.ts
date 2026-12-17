import { isIP } from "node:net";

export function resolveTrustedClientIp(vercelForwardedFor: string | null, realIp: string | null) {
  for (const candidate of [vercelForwardedFor, realIp]) {
    const address = candidate?.trim() ?? "";
    if (isIP(address)) return address;
  }
  return null;
}

export function trustedClientIpFromRequest(request: Request) {
  return resolveTrustedClientIp(
    request.headers.get("x-vercel-forwarded-for"),
    request.headers.get("x-real-ip"),
  );
}
