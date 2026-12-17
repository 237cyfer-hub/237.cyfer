"use client";

import { useState } from "react";

type PaymentStatus = "pending" | "processing" | "complete" | "failed" | "canceled" | "expired";

export function PaymentReturnStatus({ reference, locale = "en" }: { reference: string; locale?: "en" | "fr" }) {
  const fr = locale === "fr";
  const [status, setStatus] = useState<PaymentStatus | "unknown">("unknown");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function verify() {
    setPending(true);
    setMessage("");
    try {
      const response = await fetch("/api/billing/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference }),
        cache: "no-store",
      });
      const result: unknown = await response.json();
      if (!response.ok || !result || typeof result !== "object") {
        setMessage(fr ? "La vérification est indisponible. Réessayez dans un instant." : "Verification is unavailable. Try again shortly.");
        return;
      }
      const returnedStatus = (result as Record<string, unknown>).status;
      if (typeof returnedStatus === "string" && ["pending", "processing", "complete", "failed", "canceled", "expired"].includes(returnedStatus)) {
        setStatus(returnedStatus as PaymentStatus);
      } else {
        setMessage(fr ? "Aucun état de paiement valide n’a été reçu." : "No valid payment status was received.");
      }
    } catch {
      setMessage(fr ? "La vérification est indisponible. Réessayez dans un instant." : "Verification is unavailable. Try again shortly.");
    } finally {
      setPending(false);
    }
  }

  const label = status === "complete"
    ? (fr ? "Paiement confirmé. Votre accès est activé." : "Payment confirmed. Your subscription is active.")
    : status === "pending" || status === "processing"
      ? (fr ? "Paiement en cours. Votre accès sera activé après confirmation du prestataire." : "Payment is processing. Access will activate after the provider confirms it.")
      : status === "failed" || status === "canceled" || status === "expired"
        ? (fr ? "Le paiement n’a pas été finalisé. Vous pouvez réessayer depuis votre espace." : "Payment was not completed. You can try again from your workspace.")
        : (fr ? "Vérifiez le statut auprès du prestataire pour activer votre abonnement." : "Check the provider status to activate your subscription.");

  return <div className="payment-return-status"><p role="status">{label}</p><button className="button button-primary" type="button" onClick={verify} disabled={pending}>{pending ? (fr ? "Vérification…" : "Verifying…") : (fr ? "Vérifier le paiement" : "Verify payment")}</button>{message && <p className="admin-form-error" role="alert">{message}</p>}</div>;
}
