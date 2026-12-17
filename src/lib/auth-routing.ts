export function safePostAuthPath(candidate: string | null) {
  if (candidate === "/reset-password" || candidate === "/fr/reset-password" || candidate === "/fr/onboarding") return candidate;
  if (/^\/invite\/accept\?token=[a-f0-9]{64}(?:&locale=(?:en|fr))?$/.test(candidate ?? "")) return candidate as string;
  if (/^\/(?:fr\/)?reset-password\?invite=[a-f0-9]{64}$/.test(candidate ?? "")) return candidate as string;
  return "/onboarding";
}
