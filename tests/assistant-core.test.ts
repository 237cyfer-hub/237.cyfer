import test from "node:test";
import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";
import { estimateAiCostUsd, parseAnthropicMessage, parseOpenAiResponse, retrieveKnowledge } from "../src/lib/ai/core.ts";
import { extractAssistantDocumentText } from "../src/lib/assistant-document-parser.ts";

function minimalPdf(text: string) {
  const stream = `BT\n/F1 18 Tf\n72 220 Td\n(${text.replace(/[()\\]/g, "\\$&")}) Tj\nET\n`;
  const bodies = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}endstream`,
  ];
  let source = "%PDF-1.4\n";
  const offsets = [0];
  for (let index = 0; index < bodies.length; index += 1) {
    offsets.push(Buffer.byteLength(source));
    source += `${index + 1} 0 obj\n${bodies[index]}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(source);
  source += `xref\n0 ${bodies.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) source += `${String(offset).padStart(10, "0")} 00000 n \n`;
  source += `trailer\n<< /Size ${bodies.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(source, "ascii");
}

function crc32(bytes: Buffer) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function minimalDocx(options: { forgedDocumentSize?: boolean } = {}) {
  const files = [
    ["[Content_Types].xml", "<?xml version=\"1.0\"?><Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\"><Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/><Default Extension=\"xml\" ContentType=\"application/xml\"/><Override PartName=\"/word/document.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml\"/></Types>"],
    ["_rels/.rels", "<?xml version=\"1.0\"?><Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\"><Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument\" Target=\"word/document.xml\"/></Relationships>"],
    ["word/document.xml", `<?xml version=\"1.0\"?><w:document xmlns:w=\"http://schemas.openxmlformats.org/wordprocessingml/2006/main\"><w:body><w:p><w:r><w:t>Business opening time is 08:00.${options.forgedDocumentSize ? "X".repeat(21 * 1024 * 1024) : ""}</w:t></w:r></w:p><w:sectPr/></w:body></w:document>`],
  ] as const;
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let localOffset = 0;
  for (const [filename, source] of files) {
    const name = Buffer.from(filename);
    const contents = Buffer.from(source);
    const compressed = deflateRawSync(contents);
    const checksum = crc32(contents);
    const declaredSize = options.forgedDocumentSize && filename === "word/document.xml" ? 1 : contents.length;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8);
    local.writeUInt32LE(checksum, 14); local.writeUInt32LE(compressed.length, 18); local.writeUInt32LE(declaredSize, 22); local.writeUInt16LE(name.length, 26);
    localParts.push(local, name, compressed);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(8, 10);
    central.writeUInt32LE(checksum, 16); central.writeUInt32LE(compressed.length, 20); central.writeUInt32LE(declaredSize, 24); central.writeUInt16LE(name.length, 28); central.writeUInt32LE(localOffset, 42);
    centralParts.push(central, name);
    localOffset += local.length + name.length + compressed.length;
  }
  const centralDirectory = Buffer.concat(centralParts);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralDirectory.length, 12); end.writeUInt32LE(localOffset, 16);
  return Buffer.concat([...localParts, centralDirectory, end]);
}

test("knowledge retrieval selects relevant passages and respects the context bound", () => {
  const documents = [
    { filename: "services.txt", extracted_text: "Hotel check-in begins at 14:00. Checkout is by 11:00. Breakfast is served from 7:00 to 10:00." },
    { filename: "policy.txt", extracted_text: "Our appointment cancellation policy requires one day of notice before the reservation." },
  ];
  const selected = retrieveKnowledge(documents, "What is the cancellation policy for a reservation?");
  assert.equal(selected[0]?.filename, "policy.txt");
  assert.match(selected[0]?.text ?? "", /one day of notice/);
  assert.ok(retrieveKnowledge(documents, "reservation", 16).reduce((sum, item) => sum + item.text.length, 0) <= 16);
});

test("provider parsers extract only well-formed text and usage data", () => {
  assert.deepEqual(parseAnthropicMessage({ model: "claude-example", content: [{ type: "text", text: "Bonjour" }], usage: { input_tokens: 12, output_tokens: 4 } }), {
    text: "Bonjour", model: "claude-example", inputTokens: 12, outputTokens: 4,
  });
  assert.deepEqual(parseOpenAiResponse({ model: "gpt-example", output: [{ type: "message", content: [{ type: "output_text", text: "Hello" }] }], usage: { input_tokens: 20, output_tokens: 6 } }), {
    text: "Hello", model: "gpt-example", inputTokens: 20, outputTokens: 6,
  });
  assert.equal(parseAnthropicMessage({ content: [], model: "claude-example", usage: { input_tokens: 1, output_tokens: 1 } }), null);
  assert.equal(parseOpenAiResponse({ output: [], model: "gpt-example", usage: { input_tokens: -1, output_tokens: 2 } }), null);
});

test("cost estimates require explicit rates and remain measurable", () => {
  assert.equal(estimateAiCostUsd(1000, 500, "3", "15"), 0.0105);
  assert.equal(estimateAiCostUsd(1000, 500, undefined, undefined), null);
});

test("TXT and PDF documents are extracted, malformed files are rejected", async () => {
  const plain = await extractAssistantDocumentText("policy.txt", "text/plain", Buffer.from("Bonjour\r\nRéservation confirmée."));
  assert.equal(plain, "Bonjour\nRéservation confirmée.");
  const pdf = await extractAssistantDocumentText("guide.pdf", "application/pdf", minimalPdf("Welcome to CYFER"));
  assert.match(pdf, /Welcome to CYFER/);
  const docx = await extractAssistantDocumentText("guide.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", minimalDocx());
  assert.match(docx, /Business opening time is 08:00/);
  await assert.rejects(() => extractAssistantDocumentText("guide.pdf", "application/pdf", Buffer.from("not a PDF")), /invalid_file_signature/);
  await assert.rejects(() => extractAssistantDocumentText("guide.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", Buffer.from("not a ZIP")), /invalid_file_signature/);
  await assert.rejects(() => extractAssistantDocumentText("guide.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", minimalDocx({ forgedDocumentSize: true })), /document_archive_limit/);
});
