"use client";

import { useState } from "react";

export function CheckoutButton({ organizationId, planId, locale = "en", children }: {
  organizationId: string;
  planId: string;
  locale?: "en" | "fr";
  children: React.ReactNode;
}) {
  const fr = locale === "fr";
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function startCheckout() {
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ organizationId, planId, locale }),
      });
      const result: unknown = await response.json();
      if (!response.ok || !result || typeof result !== "object" || typeof (result as Record<string, unknown>).checkoutUrl !== "string") {
        const message = result && typeof result === "object" && typeof (result as Record<string, unknown>).error === "string"
          ? (result as Record<string, string>).error
          : (fr ? "Le paiement n’a pas pu démarrer." : "Checkout could not start.");
        setError(message);
        setPending(false);
        return;
      }
      window.location.assign((result as Record<string, string>).checkoutUrl);
    } catch {
      setError(fr ? "Le service de paiement est temporairement indisponible." : "The payment service is temporarily unavailable.");
      setPending(false);
    }
  }

  return <div className="checkout-action"><button className="button button-small button-primary" type="button" onClick={startCheckout} disabled={pending}>{pending ? (fr ? "Connexion sécurisée…" : "Starting secure checkout…") : children}</button>{error && <span className="admin-form-error" role="alert">{error}</span>}</div>;
}
