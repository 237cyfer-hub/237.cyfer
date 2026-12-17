export type KnowledgeDocument = { filename: string; extracted_text: string | null };
export type AiRole = "user" | "assistant";
export type AiMessage = { role: AiRole; content: string };

const stopWords = new Set([
  "a", "an", "and", "are", "as", "at", "be", "but", "by", "for", "from", "how", "i", "in", "is", "it", "of", "on", "or", "our", "that", "the", "this", "to", "was", "we", "what", "when", "where", "who", "why", "with", "you", "your",
  "au", "aux", "avec", "ce", "ces", "dans", "de", "des", "du", "elle", "en", "est", "et", "la", "le", "les", "mais", "mon", "ou", "par", "pas", "pour", "que", "qui", "sur", "un", "une", "vos", "votre",
]);

function terms(value: string) {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().match(/[a-z0-9]{2,}/g)?.filter(term => !stopWords.has(term)) ?? [];
}

function splitChunks(document: KnowledgeDocument, documentIndex: number) {
  const words = (document.extracted_text ?? "").split(/\s+/).filter(Boolean);
  const chunks: { filename: string; text: string; terms: string[]; documentIndex: number }[] = [];
  let buffer: string[] = [];
  for (const word of words) {
    buffer.push(word);
    if (buffer.join(" ").length >= 850) {
      const text = buffer.join(" ").trim();
      chunks.push({ filename: document.filename, text, terms: terms(text), documentIndex });
      buffer = [];
    }
  }
  if (buffer.length) {
    const text = buffer.join(" ").trim();
    chunks.push({ filename: document.filename, text, terms: terms(text), documentIndex });
  }
  return chunks;
}

/** Small, bounded term-frequency retrieval for the first MVP; source documents remain untrusted data. */
export function retrieveKnowledge(documents: KnowledgeDocument[], question: string, maxChars = 5600) {
  const questionTerms = [...new Set(terms(question))];
  if (!questionTerms.length) return [] as { filename: string; text: string }[];
  const scored = documents.flatMap(splitChunks).map(chunk => {
    const counts = new Map<string, number>();
    for (const term of chunk.terms) counts.set(term, (counts.get(term) ?? 0) + 1);
    const score = questionTerms.reduce((sum, term) => sum + Math.min(counts.get(term) ?? 0, 3), 0);
    return { ...chunk, score };
  }).filter(chunk => chunk.score > 0).sort((a, b) => b.score - a.score || a.documentIndex - b.documentIndex);
  const selected: { filename: string; text: string }[] = [];
  const seen = new Set<string>();
  let used = 0;
  for (const chunk of scored) {
    const text = chunk.text.slice(0, Math.max(0, maxChars - used));
    if (!text || seen.has(`${chunk.documentIndex}:${text}`)) continue;
    selected.push({ filename: chunk.filename, text });
    seen.add(`${chunk.documentIndex}:${text}`);
    used += text.length;
    if (used >= maxChars || selected.length >= 6) break;
  }
  return selected;
}

export function estimateInputTokens(text: string) {
  return Math.max(1, Math.ceil(new TextEncoder().encode(text).length / 3));
}

export function parseAnthropicMessage(value: unknown) {
  if (!value || typeof value !== "object") return null;
  const payload = value as { content?: unknown; model?: unknown; usage?: { input_tokens?: unknown; output_tokens?: unknown } };
  if (!Array.isArray(payload.content)) return null;
  const text = payload.content.filter((block): block is { type: string; text: string } =>
    Boolean(block) && typeof block === "object" && (block as { type?: unknown }).type === "text" && typeof (block as { text?: unknown }).text === "string",
  ).map(block => block.text).join("\n").trim();
  if (!text || typeof payload.model !== "string") return null;
  const inputTokens = Number(payload.usage?.input_tokens);
  const outputTokens = Number(payload.usage?.output_tokens);
  if (!Number.isSafeInteger(inputTokens) || inputTokens < 0 || !Number.isSafeInteger(outputTokens) || outputTokens < 0) return null;
  return { text, model: payload.model, inputTokens, outputTokens };
}

export function parseOpenAiResponse(value: unknown) {
  if (!value || typeof value !== "object") return null;
  const payload = value as { output?: unknown; model?: unknown; usage?: { input_tokens?: unknown; output_tokens?: unknown } };
  if (!Array.isArray(payload.output) || typeof payload.model !== "string") return null;
  const text = payload.output.flatMap(item => {
    if (!item || typeof item !== "object") return [];
    const content = (item as { content?: unknown }).content;
    if (!Array.isArray(content)) return [];
    return content.filter((block): block is { type: string; text: string } =>
      Boolean(block) && typeof block === "object" && (block as { type?: unknown }).type === "output_text" && typeof (block as { text?: unknown }).text === "string",
    ).map(block => block.text);
  }).join("\n").trim();
  const inputTokens = Number(payload.usage?.input_tokens);
  const outputTokens = Number(payload.usage?.output_tokens);
  if (!text || !Number.isSafeInteger(inputTokens) || inputTokens < 0 || !Number.isSafeInteger(outputTokens) || outputTokens < 0) return null;
  return { text, model: payload.model, inputTokens, outputTokens };
}

export function estimateAiCostUsd(inputTokens: number, outputTokens: number, inputRate = process.env.AI_INPUT_USD_PER_MILLION, outputRate = process.env.AI_OUTPUT_USD_PER_MILLION) {
  const inputPrice = inputRate ? Number(inputRate) : NaN;
  const outputPrice = outputRate ? Number(outputRate) : NaN;
  if (!Number.isFinite(inputPrice) || !Number.isFinite(outputPrice) || inputPrice < 0 || outputPrice < 0) return null;
  return Number(((inputTokens * inputPrice + outputTokens * outputPrice) / 1_000_000).toFixed(8));
}
