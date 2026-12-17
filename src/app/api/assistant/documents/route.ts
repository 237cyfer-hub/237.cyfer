import { NextResponse } from "next/server";
import { documentExtension, assistantUploadSchema } from "@/lib/assistant-validation";
import { getAssistantRecordContext } from "@/lib/assistant-access";
import { readBoundedJson } from "@/lib/bounded-json";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  const body = await readBoundedJson(request, 8_000);
  if (!body.ok) return NextResponse.json({ error: body.reason === "too_large" ? "Request is too large." : "Invalid request." }, { status: body.reason === "too_large" ? 413 : 400 });
  const parsed = assistantUploadSchema.safeParse(body.value);
  if (!parsed.success) return NextResponse.json({ error: "Check the document name, type and size (maximum 20 MB)." }, { status: 400 });
  const extension = documentExtension(parsed.data.filename);
  if (!extension) return NextResponse.json({ error: "Only PDF, DOCX and TXT files are supported." }, { status: 415 });

  const context = await getAssistantRecordContext(parsed.data.assistantId, true);
  if (!context) return NextResponse.json({ error: "An active AI Assistant plan and workspace administrator access are required." }, { status: 403 });
  const admin = createSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Document storage is not configured." }, { status: 503 });
  const { count, error: countError } = await admin.from("assistant_documents").select("id", { count: "exact", head: true })
    .eq("assistant_id", context.assistant.id).eq("organization_id", context.assistant.organization_id).in("status", ["pending", "processing", "ready"]);
  if (countError) return NextResponse.json({ error: "Could not check the assistant document limit." }, { status: 503 });
  if (Number(count ?? 0) >= 20) return NextResponse.json({ error: "This assistant has reached the 20 document limit." }, { status: 409 });

  const documentId = crypto.randomUUID();
  const storagePath = `${context.assistant.organization_id}/${context.assistant.id}/${documentId}.${extension}`;
  const { data: signedUpload, error: signedError } = await admin.storage.from("assistant-knowledge").createSignedUploadUrl(storagePath);
  if (signedError || !signedUpload?.token) {
    console.error("assistant_document_signed_upload_failed", { code: signedError?.name });
    return NextResponse.json({ error: "Could not prepare a private document upload." }, { status: 503 });
  }
  const { error: insertError } = await admin.from("assistant_documents").insert({
    id: documentId,
    organization_id: context.assistant.organization_id,
    assistant_id: context.assistant.id,
    filename: parsed.data.filename.trim().slice(0, 140),
    mime_type: parsed.data.mimeType,
    file_size_bytes: parsed.data.size,
    storage_path: storagePath,
    status: "pending",
  });
  if (insertError) {
    await admin.storage.from("assistant-knowledge").remove([storagePath]);
    console.error("assistant_document_record_create_failed", { code: insertError.code });
    return NextResponse.json({ error: "Could not register the document." }, { status: 503 });
  }
  const { error: auditError } = await admin.from("audit_logs").insert({
    organization_id: context.assistant.organization_id,
    actor_id: context.userId,
    action: "assistant.document_uploaded",
    target_type: "assistant_document",
    target_id: documentId,
    metadata: { filename: parsed.data.filename.trim().slice(0, 140), mime_type: parsed.data.mimeType, size_bytes: parsed.data.size },
  });
  if (auditError) console.error("assistant_document_upload_audit_failed", { code: auditError.code });
  return NextResponse.json({ documentId, path: storagePath, token: signedUpload.token }, { status: 201 });
}
