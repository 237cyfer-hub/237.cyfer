import { MAX_ASSISTANT_DOCUMENT_TEXT, documentExtension } from "./assistant-validation.ts";
import { inflateRawSync } from "node:zlib";

const MAX_DOCX_EXPANDED_BYTES = 20 * 1024 * 1024;

const mimeByExtension = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  txt: "text/plain",
} as const;

export async function extractAssistantDocumentText(filename: string, mimeType: string, buffer: Buffer) {
  const extension = documentExtension(filename);
  if (!extension || mimeByExtension[extension] !== mimeType) throw new Error("unsupported_file_type");
  if (extension === "pdf") {
    if (buffer.subarray(0, 5).toString("ascii") !== "%PDF-") throw new Error("invalid_file_signature");
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const loadingTask = pdfjs.getDocument({ data: new Uint8Array(buffer), useSystemFonts: true, verbosity: 0 });
    const document = await loadingTask.promise;
    try {
      if (document.numPages > 100) throw new Error("document_page_limit");
      let text = "";
      for (let pageNumber = 1; pageNumber <= document.numPages && text.length < MAX_ASSISTANT_DOCUMENT_TEXT; pageNumber += 1) {
        const page = await document.getPage(pageNumber);
        const content = await page.getTextContent();
        text += `${content.items.map(item => "str" in item ? item.str : "").join(" ")}\n`;
      }
      return normalizeExtractedText(text);
    } finally {
      await loadingTask.destroy();
    }
  }
  if (extension === "docx") {
    if (buffer.subarray(0, 4).toString("hex") !== "504b0304") throw new Error("invalid_file_signature");
    validateDocxArchiveSize(buffer);
    const mammoth = await import("mammoth");
    const result = await mammoth.extractRawText({ buffer });
    return normalizeExtractedText(result.value);
  }
  const text = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  if (text.includes("\u0000")) throw new Error("invalid_text_file");
  return normalizeExtractedText(text);
}

function validateDocxArchiveSize(buffer: Buffer) {
  const minimumEndRecordLength = 22;
  const searchStart = Math.max(0, buffer.length - minimumEndRecordLength - 65_535);
  let endRecord = -1;
  for (let offset = buffer.length - minimumEndRecordLength; offset >= searchStart; offset -= 1) {
    if (buffer.readUInt32LE(offset) === 0x06054b50) { endRecord = offset; break; }
  }
  if (endRecord < 0 || endRecord + minimumEndRecordLength > buffer.length) throw new Error("invalid_zip_archive");
  const diskNumber = buffer.readUInt16LE(endRecord + 4);
  const centralDisk = buffer.readUInt16LE(endRecord + 6);
  const entriesOnDisk = buffer.readUInt16LE(endRecord + 8);
  const entryCount = buffer.readUInt16LE(endRecord + 10);
  const centralSize = buffer.readUInt32LE(endRecord + 12);
  const centralOffset = buffer.readUInt32LE(endRecord + 16);
  const commentLength = buffer.readUInt16LE(endRecord + 20);
  if (diskNumber !== 0 || centralDisk !== 0 || entriesOnDisk !== entryCount || entryCount < 1 || entryCount > 500
    || entryCount === 0xffff || centralOffset + centralSize > endRecord || endRecord + minimumEndRecordLength + commentLength > buffer.length) {
    throw new Error("invalid_zip_archive");
  }

  let cursor = centralOffset;
  let uncompressedTotal = 0;
  for (let entry = 0; entry < entryCount; entry += 1) {
    if (cursor + 46 > centralOffset + centralSize || buffer.readUInt32LE(cursor) !== 0x02014b50) throw new Error("invalid_zip_archive");
    const flags = buffer.readUInt16LE(cursor + 8);
    const compression = buffer.readUInt16LE(cursor + 10);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const uncompressedSize = buffer.readUInt32LE(cursor + 24);
    const filenameLength = buffer.readUInt16LE(cursor + 28);
    const extraLength = buffer.readUInt16LE(cursor + 30);
    const entryCommentLength = buffer.readUInt16LE(cursor + 32);
    const localOffset = buffer.readUInt32LE(cursor + 42);
    const recordEnd = cursor + 46 + filenameLength + extraLength + entryCommentLength;
    if (recordEnd > centralOffset + centralSize || localOffset >= centralOffset || (flags & 1) !== 0
      || (compression !== 0 && compression !== 8) || uncompressedSize === 0xffffffff || compressedSize === 0xffffffff
      || uncompressedSize > MAX_DOCX_EXPANDED_BYTES) {
      throw new Error("document_archive_limit");
    }
    if (localOffset + 30 > centralOffset || buffer.readUInt32LE(localOffset) !== 0x04034b50) throw new Error("invalid_zip_archive");
    const localNameLength = buffer.readUInt16LE(localOffset + 26);
    const localExtraLength = buffer.readUInt16LE(localOffset + 28);
    const localNameStart = localOffset + 30;
    const dataStart = localNameStart + localNameLength + localExtraLength;
    const dataEnd = dataStart + compressedSize;
    if (buffer.readUInt16LE(localOffset + 8) !== compression || (buffer.readUInt16LE(localOffset + 6) & 1) !== 0
      || (buffer.readUInt16LE(localOffset + 6) & 8) !== (flags & 8)
      || localNameLength !== filenameLength
      || !buffer.subarray(localNameStart, localNameStart + localNameLength).equals(buffer.subarray(cursor + 46, cursor + 46 + filenameLength))
      || dataEnd > centralOffset) {
      throw new Error("invalid_zip_archive");
    }
    const compressedData = buffer.subarray(dataStart, dataEnd);
    let expanded: Buffer;
    try {
      expanded = compression === 0
        ? Buffer.from(compressedData)
        : inflateRawSync(compressedData, { maxOutputLength: Math.max(1, MAX_DOCX_EXPANDED_BYTES - uncompressedTotal + 1) });
    } catch {
      throw new Error("document_archive_limit");
    }
    if (expanded.length > MAX_DOCX_EXPANDED_BYTES - uncompressedTotal) throw new Error("document_archive_limit");
    if (expanded.length !== uncompressedSize) throw new Error("invalid_zip_archive");
    uncompressedTotal += expanded.length;
    cursor = recordEnd;
  }
  if (cursor !== centralOffset + centralSize) throw new Error("invalid_zip_archive");
}

function normalizeExtractedText(value: string) {
  const normalized = value.replace(/\r\n?/g, "\n").replace(/[\t ]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  if (!normalized) throw new Error("no_extractable_text");
  return normalized.slice(0, MAX_ASSISTANT_DOCUMENT_TEXT);
}
