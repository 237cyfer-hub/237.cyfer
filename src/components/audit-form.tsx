"use client";

import { useState, type FormEvent } from "react";

export function AuditForm({ locale = "en" }: { locale?: "en" | "fr" }) {
  const fr = locale === "fr";
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form).entries());
    try {
      const response = await fetch("/api/leads", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...values, locale }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || (fr ? "Envoi impossible. Réessayez." : "Could not submit. Please try again."));
      setSuccess(true);
      setMessage(fr ? "Merci. Votre demande d’audit est enregistrée." : "Thanks. Your audit request has been recorded.");
      form.reset();
    } catch (error) {
      setSuccess(false);
      setMessage(error instanceof Error ? error.message : (fr ? "Une erreur est survenue." : "Something went wrong."));
    } finally {
      setBusy(false);
    }
  }

  const label = (en: string, french: string) => fr ? french : en;
  return (
    <form className="audit-form" onSubmit={submit}>
      <div className="form-grid">
        <label>{label("Your name", "Votre nom")}<input name="name" autoComplete="name" required maxLength={120} /></label>
        <label>{label("Company", "Entreprise")}<input name="company" autoComplete="organization" required maxLength={160} /></label>
        <label>{label("Work email", "E-mail professionnel")}<input name="email" type="email" autoComplete="email" required maxLength={254} /></label>
        <label>{label("Phone / WhatsApp", "Téléphone / WhatsApp")}<input name="phone" type="tel" autoComplete="tel" maxLength={40} /></label>
        <label>{label("Industry", "Secteur d’activité")}<input name="industry" maxLength={120} placeholder={label("e.g. hotel, retail, education", "ex. hôtel, commerce, éducation")} /></label>
        <label className="form-span">{label("What takes too much time today?", "Quelles tâches vous prennent trop de temps ?")}<textarea name="business_challenges" required minLength={5} maxLength={2000} rows={3} /></label>
        <label className="form-span">{label("What would you like to automate?", "Que souhaitez-vous automatiser ?")}<textarea name="desired_automation" required minLength={5} maxLength={2000} rows={3} /></label>
        <label className="honeypot" aria-hidden="true">Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
      </div>
      <button className="button button-primary" type="submit" disabled={busy}>{busy ? label("Sending…", "Envoi…") : label("Request my free audit", "Demander mon audit gratuit")}</button>
      {message && <p className={success ? "form-message form-success" : "form-message form-error"} role="status">{message}</p>}
      <p className="form-privacy">{label("Your details are used only to respond to this request.", "Vos coordonnées servent uniquement à répondre à cette demande.")}</p>
    </form>
  );
}
