"use client";

import { useActionState } from "react";
import { createSupportRequestAction } from "@/app/actions/support";

type SupportRequest = {
  id: string;
  subject: string;
  message: string;
  status: "open" | "in_progress" | "resolved" | "closed";
  admin_response: string | null;
  responded_at: string | null;
  created_at: string;
};

const copy = {
  en: {
    title: "Support center", intro: "Send a request to CYFER support and follow replies here.",
    subject: "Subject", message: "How can we help?", submit: "Submit request", sending: "Sending…",
    history: "Your workspace requests", empty: "No support requests yet.", open: "Open", in_progress: "In progress", resolved: "Resolved", closed: "Closed",
    reply: "CYFER support reply", unavailable: "Support history could not be loaded. Refresh this page to try again.",
  },
  fr: {
    title: "Centre d’assistance", intro: "Envoyez une demande à l’équipe CYFER et consultez les réponses ici.",
    subject: "Objet", message: "Comment pouvons-nous vous aider ?", submit: "Envoyer la demande", sending: "Envoi…",
    history: "Demandes de votre espace", empty: "Aucune demande pour le moment.", open: "Ouverte", in_progress: "En cours", resolved: "Résolue", closed: "Clôturée",
    reply: "Réponse du support CYFER", unavailable: "L’historique est indisponible. Actualisez la page pour réessayer.",
  },
} as const;

function dateLabel(value: string, locale: "en" | "fr") {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(locale === "fr" ? "fr-FR" : "en-US", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

export function CustomerSupportPanel({
  organizationId,
  locale = "en",
  requests,
  unavailable = false,
}: {
  organizationId: string;
  locale?: "en" | "fr";
  requests: SupportRequest[];
  unavailable?: boolean;
}) {
  const [state, formAction, pending] = useActionState(createSupportRequestAction, undefined);
  const t = copy[locale];
  return <section className="workspace-section customer-support" id="support">
    <div className="workspace-section-heading"><div><p className="eyebrow">CYFER / SUPPORT</p><h2>{t.title}</h2></div></div>
    <p>{t.intro}</p>
    <form action={formAction} className="customer-support-form">
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="locale" value={locale} />
      <label>{t.subject}<input name="subject" minLength={5} maxLength={160} required /></label>
      <label>{t.message}<textarea name="message" minLength={20} maxLength={4000} rows={5} required /></label>
      <button className="button button-primary" type="submit" disabled={pending}>{pending ? t.sending : t.submit}</button>
      {state?.message && <span className={state.success ? "support-action-success" : "support-action-error"} role="status">{state.message}</span>}
    </form>
    <div className="customer-support-history">
      <h3>{t.history}</h3>
      {unavailable ? <p className="workspace-empty-note">{t.unavailable}</p> : requests.length === 0 ? <p className="workspace-empty-note">{t.empty}</p> : requests.map(request => <article className="customer-support-ticket" key={request.id}>
        <div className="customer-support-ticket-heading"><strong>{request.subject}</strong><span className={`support-status support-status-${request.status}`}>{t[request.status]}</span></div>
        <small>{dateLabel(request.created_at, locale)}</small>
        <p>{request.message}</p>
        {request.admin_response && <div className="customer-support-reply"><strong>{t.reply}</strong><p>{request.admin_response}</p><small>{request.responded_at ? dateLabel(request.responded_at, locale) : "—"}</small></div>}
      </article>)}
    </div>
  </section>;
}
