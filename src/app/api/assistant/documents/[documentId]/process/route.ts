import { NextResponse } from "next/server";
import { getAssistantOrganizationContext } from "@/lib/assistant-access";
import { extractAssistantDocumentText } from "@/lib/assistant-documents";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const maxDuration = 60;

export async function POST(_request: Request, context: { params: Promise<{ documentId: string }> }) {
  const { documentId } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(documentId)) return NextResponse.json({ error: "Invalid document." }, { status: 400 });
  if (!getSupabaseConfig()) return NextResponse.json({ error: "Document processing is not configured." }, { status: 503 });
  const supabase = await createSupabaseServerClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  if (claimsError || typeof claimsData?.claims?.sub !== "string") return NextResponse.json({ error: "Sign in to process this document." }, { status: 401 });
  const { data: document, error: readError } = await supabase.from("assistant_documents")
    .select("id, organization_id, assistant_id, filename, mime_type, file_size_bytes, storage_path, status")
    .eq("id", documentId).maybeSingle();
  if (readError || !document) return NextResponse.json({ error: "Document not found." }, { status: 404 });
  const access = await getAssistantOrganizationContext(document.organization_id, true);
  if (!access) return NextResponse.json({ error: "Workspace administrator access is required." }, { status: 403 });
  const admin = createSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Document processing is not configured." }, { status: 503 });
  if (document.status === "ready") return NextResponse.json({ status: "ready" });
  if (document.status !== "pending") return NextResponse.json({ error: "Document is already being processed or has failed." }, { status: 409 });

  const { data: claimed, error: claimError } = await admin.from("assistant_documents").update({ status: "processing", error_message: null })
    .eq("id", document.id).eq("organization_id", document.organization_id).eq("status", "pending").select("id").maybeSingle();
  if (claimError || !claimed) return NextResponse.json({ error: "Document processing has already started." }, { status: 409 });

  try {
    if (Number(document.file_size_bytes) > 20 * 1024 * 1024) throw new Error("document_too_large");
    const { data: file, error: downloadError } = await admin.storage.from("assistant-knowledge").download(document.storage_path);
    if (downloadError || !file) throw new Error("document_download_failed");
    if (file.size !== Number(document.file_size_bytes) || file.size > 20 * 1024 * 1024) throw new Error("document_size_mismatch");
    const buffer = Buffer.from(await file.arrayBuffer());
    const extractedText = await extractAssistantDocumentText(document.filename, document.mime_type, buffer);
    const { error: saveError } = await admin.from("assistant_documents").update({ status: "ready", extracted_text: extractedText, error_message: null })
      .eq("id", document.id).eq("organization_id", document.organization_id).eq("status", "processing");
    if (saveError) throw new Error("document_save_failed");
    return NextResponse.json({ status: "ready", characters: extractedText.length });
  } catch (error) {
    const errorCode = error instanceof Error ? error.message : "document_parse_failed";
    const safeMessage = errorCode === "no_extractable_text"
      ? "No selectable text was found. Scanned image-only PDFs need OCR before upload."
      : errorCode === "document_page_limit"
        ? "Documents are limited to 100 PDF pages."
        : "The document could not be processed. Check that it is a valid, text-based file.";
    await admin.from("assistant_documents").update({ status: "failed", error_message: safeMessage })
      .eq("id", document.id).eq("organization_id", document.organization_id).eq("status", "processing");
    await admin.storage.from("assistant-knowledge").remove([document.storage_path]);
    console.error("assistant_document_processing_failed", { code: errorCode, documentId });
    return NextResponse.json({ error: safeMessage }, { status: 422 });
  }
}
