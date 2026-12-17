"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { saveMarketingBrandAction, saveMarketingCalendarAction, type MarketingActionState } from "@/app/actions/marketing";
import { marketingChannels, marketingContentTypes } from "@/lib/marketing/validation";

type Locale = "en" | "fr";
const contentLabels: Record<(typeof marketingContentTypes)[number], [string, string]> = {
  social_post: ["Social post", "Publication sociale"], ad_copy: ["Advertising copy", "Texte publicitaire"],
  product_description: ["Product description", "Description produit"], marketing_email: ["Marketing email", "E-mail marketing"],
  campaign_ideas: ["Campaign ideas", "Idées de campagne"], hashtags: ["Hashtag suggestions", "Suggestions de hashtags"],
};
const channelLabels: Record<(typeof marketingChannels)[number], [string, string]> = {
  facebook: ["Facebook", "Facebook"], instagram: ["Instagram", "Instagram"], linkedin: ["LinkedIn", "LinkedIn"],
  email: ["Email", "E-mail"], website: ["Website", "Site web"], other: ["Other", "Autre"],
};

function FormStatus({ state }: { state: MarketingActionState | undefined }) {
  if (!state?.message) return null;
  return <p className={state.success ? "marketing-success" : "marketing-error"} role="status">{state.message}</p>;
}

export function MarketingBrandForm({ organizationId, locale, profile, canManage }: {
  organizationId: string; locale: Locale; canManage: boolean;
  profile?: { brand_name: string; voice: string; audience: string; offer: string; call_to_action: string; default_language: "en" | "fr" } | null;
}) {
  const fr = locale === "fr";
  const router = useRouter();
  const [state, action, pending] = useActionState(saveMarketingBrandAction, undefined);
  return <form action={action} className="marketing-form">
    <input type="hidden" name="organizationId" value={organizationId} /><input type="hidden" name="locale" value={locale} />
    <label>{fr ? "Nom de la marque" : "Brand name"}<input name="brandName" required minLength={2} maxLength={120} defaultValue={profile?.brand_name ?? ""} readOnly={!canManage} /></label>
    <label>{fr ? "Voix et ton de marque" : "Brand voice and tone"}<textarea name="voice" required minLength={10} maxLength={1200} rows={3} placeholder={fr ? "Ex. chaleureux, fiable, direct; sans promesses exagérées." : "E.g. warm, trusted, direct; avoid exaggerated promises."} defaultValue={profile?.voice ?? ""} readOnly={!canManage} /></label>
    <label>{fr ? "Public cible" : "Target audience"}<textarea name="audience" required minLength={2} maxLength={500} rows={2} defaultValue={profile?.audience ?? ""} readOnly={!canManage} /></label>
    <div className="marketing-form-row"><label>{fr ? "Offre" : "Offer"}<input name="offer" maxLength={500} defaultValue={profile?.offer ?? ""} readOnly={!canManage} /></label><label>{fr ? "Appel à l’action" : "Call to action"}<input name="callToAction" maxLength={200} defaultValue={profile?.call_to_action ?? ""} readOnly={!canManage} /></label></div>
    <label>{fr ? "Langue par défaut" : "Default language"}<select name="defaultLanguage" defaultValue={profile?.default_language ?? (fr ? "fr" : "en")} disabled={!canManage}><option value="en">English</option><option value="fr">Français</option></select></label>
    {canManage && <button className="button button-primary" type="submit" disabled={pending}>{pending ? (fr ? "Enregistrement…" : "Saving…") : (fr ? "Enregistrer la marque" : "Save brand profile")}</button>}
    <FormStatus state={state} />
    {state?.success && <button type="button" className="marketing-small-button" onClick={() => router.refresh()}>{fr ? "Actualiser" : "Refresh"}</button>}
  </form>;
}

export function MarketingGenerator({ organizationId, locale, defaultLanguage, enabled }: {
  organizationId: string; locale: Locale; defaultLanguage: "en" | "fr"; enabled: boolean;
}) {
  const fr = locale === "fr";
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [language, setLanguage] = useState<"en" | "fr">(defaultLanguage);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!enabled || busy) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const payload = {
      organizationId, contentType: String(form.get("contentType")), language,
      channel: String(form.get("channel")), title: String(form.get("title")), brief: String(form.get("brief")),
    };
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/marketing/generate", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload),
      });
      const result = await response.json() as { error?: string; draft?: { title: string } };
      if (!response.ok || !result.draft) throw new Error(result.error || (fr ? "Échec de génération." : "Generation failed."));
      setMessage(fr ? "Brouillon enregistré. Vérifiez le contenu avant publication." : "Draft saved. Review it before publishing.");
      formElement.reset();
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : (fr ? "Échec de génération." : "Generation failed."));
    } finally { setBusy(false); }
  }
  return <form className="marketing-form marketing-generator" onSubmit={submit}>
    <div className="marketing-form-row"><label>{fr ? "Format" : "Content type"}<select name="contentType" defaultValue="social_post">{marketingContentTypes.map(type => <option key={type} value={type}>{contentLabels[type][fr ? 1 : 0]}</option>)}</select></label>
      <label>{fr ? "Canal" : "Channel"}<select name="channel" defaultValue="instagram">{marketingChannels.map(channel => <option key={channel} value={channel}>{channelLabels[channel][fr ? 1 : 0]}</option>)}</select></label></div>
    <label>{fr ? "Titre de travail" : "Working title"}<input name="title" required minLength={2} maxLength={120} /></label>
    <label>{fr ? "Langue" : "Language"}<select value={language} onChange={event => setLanguage(event.target.value as typeof language)}><option value="en">English</option><option value="fr">Français</option></select></label>
    <label>{fr ? "Objectif et détails du produit" : "Goal and product details"}<textarea name="brief" required minLength={10} maxLength={1800} rows={5} placeholder={fr ? "Décrivez l'offre et l'objectif. N'incluez pas de données confidentielles." : "Describe the offer and goal. Do not include confidential information."} /></label>
    <button className="button button-primary" type="submit" disabled={busy || !enabled}>{busy ? (fr ? "Génération…" : "Generating…") : (fr ? "Générer un brouillon" : "Generate a draft")}</button>
    {!enabled && <p className="marketing-note">{fr ? "Configurez une clé IA et un profil de marque pour activer la génération." : "Configure an AI provider key and brand profile to enable generation."}</p>}
    {message && <p className={message.includes("saved") || message.includes("enregistré") ? "marketing-success" : "marketing-error"} role="status">{message}</p>}
  </form>;
}

export function MarketingCalendarForm({ organizationId, locale, draftId, title, channel }: {
  organizationId: string; locale: Locale; draftId?: string; title: string; channel: (typeof marketingChannels)[number];
}) {
  const fr = locale === "fr";
  const [state, action, pending] = useActionState(saveMarketingCalendarAction, undefined);
  const [schedule, setSchedule] = useState("");
  const [iso, setIso] = useState("");
  function updateSchedule(value: string) {
    setSchedule(value);
    const date = new Date(value);
    setIso(value && Number.isFinite(date.getTime()) ? date.toISOString() : "");
  }
  return <form action={action} className="marketing-calendar-form">
    <input type="hidden" name="organizationId" value={organizationId} /><input type="hidden" name="locale" value={locale} />
    {draftId && <input type="hidden" name="draftId" value={draftId} />}
    <input type="hidden" name="status" value="scheduled" /><input type="hidden" name="scheduledAt" value={iso} />
    <label>{fr ? "Date et heure (fuseau de votre appareil)" : "Date and time (your device timezone)"}<input type="datetime-local" required value={schedule} onChange={event => updateSchedule(event.target.value)} /></label>
    <label>{fr ? "Titre" : "Title"}<input name="title" required minLength={2} maxLength={120} defaultValue={title} /></label>
    <label>{fr ? "Canal" : "Channel"}<select name="channel" defaultValue={channel}>{marketingChannels.map(option => <option key={option} value={option}>{channelLabels[option][fr ? 1 : 0]}</option>)}</select></label>
    <button className="marketing-small-button" type="submit" disabled={pending || !iso}>{pending ? (fr ? "Enregistrement…" : "Saving…") : (fr ? "Planifier" : "Schedule")}</button>
    <FormStatus state={state} />
  </form>;
}

export function MarketingCalendarStatusForm({ organizationId, locale, itemId, title, channel, scheduledAt, status }: {
  organizationId: string; locale: Locale; itemId: string; title: string; channel: (typeof marketingChannels)[number]; scheduledAt: string; status: "scheduled" | "done" | "cancelled";
}) {
  const [state, action, pending] = useActionState(saveMarketingCalendarAction, undefined);
  const fr = locale === "fr";
  return <form action={action} className="marketing-calendar-status-form">
    <input type="hidden" name="organizationId" value={organizationId} /><input type="hidden" name="locale" value={locale} />
    <input type="hidden" name="itemId" value={itemId} /><input type="hidden" name="title" value={title} />
    <input type="hidden" name="channel" value={channel} /><input type="hidden" name="scheduledAt" value={scheduledAt} />
    <label className="sr-only">{fr ? "État" : "Status"}<select name="status" defaultValue={status}><option value="scheduled">{fr ? "Planifié" : "Scheduled"}</option><option value="done">{fr ? "Terminé" : "Done"}</option><option value="cancelled">{fr ? "Annulé" : "Cancelled"}</option></select></label>
    <button type="submit" className="marketing-small-button" disabled={pending}>{pending ? "…" : (fr ? "Mettre à jour" : "Update")}</button><FormStatus state={state} />
  </form>;
}
