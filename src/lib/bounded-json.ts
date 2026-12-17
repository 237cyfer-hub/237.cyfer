export type BoundedJsonResult = { ok: true; value: unknown } | { ok: false; reason: "too_large" | "invalid_json" | "invalid_content_type" };
export type BoundedBytesResult = { ok: true; value: Uint8Array } | { ok: false; reason: "too_large" | "invalid_body" };

export async function readBoundedBytes(request: Request, maxBytes: number): Promise<BoundedBytesResult> {
  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (declaredLength > maxBytes) return { ok: false, reason: "too_large" };
  const reader = request.body?.getReader();
  if (!reader) return { ok: false, reason: "invalid_body" };
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return { ok: false, reason: "too_large" };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, reason: "invalid_body" };
  }
  const body = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength; }
  return { ok: true, value: body };
}

export async function readBoundedJson(request: Request, maxBytes: number): Promise<BoundedJsonResult> {
  const contentType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (contentType !== "application/json") return { ok: false, reason: "invalid_content_type" };
  const bounded = await readBoundedBytes(request, maxBytes);
  if (!bounded.ok) return { ok: false, reason: bounded.reason === "too_large" ? "too_large" : "invalid_json" };
  try {
    return { ok: true, value: JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bounded.value)) as unknown };
  } catch {
    return { ok: false, reason: "invalid_json" };
  }
}
