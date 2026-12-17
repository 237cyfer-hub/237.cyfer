"use client";

import { type FormEvent, useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { saveAssistantAction, replyToAssistantConversationAction, closeAssistantConversationAction } from "@/app/actions/assistant";
import type { BusinessDeskActionState } from "@/app/actions/business-desk";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

type Locale = "en" | "fr";
const dayList = [
  ["monday", "Monday", "Lundi"], ["tuesday", "Tuesday", "Mardi"], ["wednesday", "Wednesday", "Mercredi"],
  ["thursday", "Thursday", "Jeudi"], ["friday", "Friday", "Vendredi"], ["saturday", "Saturday", "Samedi"], ["sunday", "Sunday", "Dimanche"],
] as const;

type AssistantSettings = {
  id?: string;
  organization_id: string;
  name: string;
  personality: string;
  instructions: string;
  timezone: string;
  status: string;
  capture_leads: boolean;
  allowed_domains: string[];
  opening_hours: { weekly?: Record<string, { enabled?: boolean; open?: string; close?: string }> } | null;
};

function Status({ state }: { state: BusinessDeskActionState | undefined }) {
  if (!state?.message) return null;
  return <p className={state.success ? "desk-success" : "desk-error"} role="status">{state.message}</p>;
}

export function AssistantSettingsForm({ organizationId, assistant, locale = "en" }: { organizationId: string; assistant?: AssistantSettings; locale?: Locale }) {
  const [state, action, pending] = useActionState(saveAssistantAction, undefined);
  const fr = locale === "fr";
  return <form action={action} className="assistant-settings-form">
    <input type="hidden" name="organizationId" value={organizationId} />
    <input type="hidden" name="assistantId" value={assistant?.id ?? ""} />
    <input type="hidden" name="locale" value={locale} />
    {!assistant && <input type="hidden" name="status" value="draft" />}
    <label>{fr ? "Nom de l’assistant" : "Assistant name"}<input name="name" minLength={2} maxLength={80} defaultValue={assistant?.name ?? ""} required /></label>
    <label>{fr ? "Personnalité" : "Personality"}<input name="personality" maxLength={600} defaultValue={assistant?.personality ?? ""} placeholder={fr ? "Ex. chaleureux, clair et professionnel" : "e.g. warm, clear and professional"} /></label>
    <label>{fr ? "Fuseau horaire" : "Time zone"}<input name="timezone" maxLength={80} defaultValue={assistant?.timezone ?? "Africa/Douala"} required /></label>
    <label>{fr ? "Domaines web autorisés" : "Allowed website domains"}<textarea name="allowedDomains" rows={2} maxLength={2000} defaultValue={(assistant?.allowed_domains ?? []).join("\n")} placeholder={fr ? "exemple.com\n*.exemple.com" : "example.com\n*.example.com"} /><small>{fr ? "Un domaine par ligne. Les domaines autorisés protègent le widget contre les intégrations externes." : "One domain per line. The allowlist restricts which websites can use the public widget."}</small></label>
    <label className="assistant-wide">{fr ? "Instructions de l’entreprise" : "Business instructions"}<textarea name="instructions" rows={5} maxLength={6000} defaultValue={assistant?.instructions ?? ""} placeholder={fr ? "Décrivez les produits, politiques, réponses attendues et cas à transmettre à un humain." : "Describe your services, policies, preferred answers, and when to hand off to a person."} /></label>
    <div className="assistant-hours assistant-wide"><strong>{fr ? "Horaires d’ouverture" : "Business opening hours"}</strong><div className="assistant-hours-grid">{dayList.map(([key, en, french], index) => {
      const existing = assistant?.opening_hours?.weekly?.[key];
      const enabled = existing?.enabled ?? (index < 5 && !assistant);
      return <div className="assistant-day" key={key}><label><input type="checkbox" name={`enabled_${key}`} defaultChecked={enabled} />{fr ? french : en}</label><input type="time" name={`open_${key}`} defaultValue={existing?.open ?? "09:00"} aria-label={`${fr ? french : en} ${fr ? "ouverture" : "open"}`} /><span>–</span><input type="time" name={`close_${key}`} defaultValue={existing?.close ?? "17:00"} aria-label={`${fr ? french : en} ${fr ? "fermeture" : "close"}`} /></div>;
    })}</div></div>
    <label className="assistant-checkbox assistant-wide"><input type="checkbox" name="captureLeads" defaultChecked={assistant?.capture_leads ?? true} />{fr ? "Proposer le partage du nom et de l’e-mail avec consentement explicite" : "Offer optional name and email capture with explicit consent"}</label>
    {assistant && <label>{fr ? "Publication" : "Publication status"}<select name="status" defaultValue={assistant.status}><option value="draft">Draft</option><option value="published">Published</option><option value="paused">Paused</option></select></label>}
    <button className="button button-small button-primary" disabled={pending}>{pending ? (fr ? "Enregistrement…" : "Saving…") : (fr ? "Enregistrer l’assistant" : "Save assistant")}</button>
    <Status state={state} />
  </form>;
}

export function AssistantDocumentUpload({ assistantId, locale = "en" }: { assistantId: string; locale?: Locale }) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);
  const router = useRouter();
  const fr = locale === "fr";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const file = (form.elements.namedItem("document") as HTMLInputElement | null)?.files?.[0];
    if (!file) return;
    const mimeByExtension: Record<string, string> = { pdf: "application/pdf", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", txt: "text/plain" };
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    setPending(true); setMessage(""); setSuccess(false);
    try {
      const response = await fetch("/api/assistant/documents", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ assistantId, filename: file.name, mimeType: mimeByExtension[ext], size: file.size }),
      });
      const signed = await response.json() as { documentId?: string; path?: string; token?: string; error?: string };
      if (!response.ok || !signed.documentId || !signed.path || !signed.token) throw new Error(signed.error || "Could not start upload.");
      const supabase = createSupabaseBrowserClient();
      const { error: uploadError } = await supabase.storage.from("assistant-knowledge").uploadToSignedUrl(signed.path, signed.token, file, { contentType: mimeByExtension[ext], upsert: false });
      if (uploadError) throw new Error("The private document upload failed. Try again.");
      const processed = await fetch(`/api/assistant/documents/${signed.documentId}/process`, { method: "POST" });
      const result = await processed.json() as { error?: string };
      if (!processed.ok) throw new Error(result.error || "The file could not be processed.");
      setMessage(fr ? "Document ajouté et indexé." : "Document uploaded and indexed.");
      setSuccess(true);
      router.refresh();
      form.reset();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : (fr ? "Échec du téléversement." : "Upload failed."));
    } finally {
      setPending(false);
    }
  }

  return <form className="assistant-upload-form" onSubmit={submit}>
    <input type="file" name="document" accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain" required />
    <button className="button button-small button-outline" disabled={pending}>{pending ? (fr ? "Traitement…" : "Processing…") : (fr ? "Ajouter le document" : "Add knowledge document")}</button>
    <small>{fr ? "PDF, DOCX ou TXT · 20 Mo max · PDF numérisés sans texte sélectionnable nécessitent une intégration OCR." : "PDF, DOCX or TXT · 20 MB max · scanned PDFs without selectable text need an OCR service."}</small>
    {message && <p className={success ? "desk-success" : "desk-error"} role="status">{message}</p>}
  </form>;
}

export function AssistantHumanReplyForm({ organizationId, conversationId, locale = "en" }: { organizationId: string; conversationId: string; locale?: Locale }) {
  const [state, action, pending] = useActionState(replyToAssistantConversationAction, undefined);
  const fr = locale === "fr";
  return <form action={action} className="assistant-reply-form">
    <input type="hidden" name="organizationId" value={organizationId} /><input type="hidden" name="conversationId" value={conversationId} /><input type="hidden" name="locale" value={locale} />
    <textarea name="content" rows={2} maxLength={2000} required placeholder={fr ? "Répondre au visiteur…" : "Reply to the visitor…"} />
    <button className="button button-small button-outline" disabled={pending}>{pending ? (fr ? "Envoi…" : "Sending…") : (fr ? "Envoyer comme humain" : "Send human reply")}</button>
    <Status state={state} />
  </form>;
}

export function AssistantCloseConversationForm({ organizationId, conversationId, locale = "en" }: { organizationId: string; conversationId: string; locale?: Locale }) {
  const [state, action, pending] = useActionState(closeAssistantConversationAction, undefined);
  const fr = locale === "fr";
  return <form action={action} className="assistant-close-form">
    <input type="hidden" name="organizationId" value={organizationId} /><input type="hidden" name="conversationId" value={conversationId} /><input type="hidden" name="locale" value={locale} />
    <button className="button button-small button-outline" disabled={pending}>{pending ? (fr ? "Clôture…" : "Closing…") : (fr ? "Clôturer" : "Close conversation")}</button>
    <Status state={state} />
  </form>;
}
