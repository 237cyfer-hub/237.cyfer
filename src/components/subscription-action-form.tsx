"use client";

import { useActionState } from "react";
import { setSubscriptionRenewalAction } from "@/app/actions/billing";

export function SubscriptionActionForm({ subscriptionId, cancelAtPeriodEnd, locale = "en" }: {
  subscriptionId: string;
  cancelAtPeriodEnd: boolean;
  locale?: "en" | "fr";
}) {
  const [state, formAction, pending] = useActionState(setSubscriptionRenewalAction, undefined);
  const fr = locale === "fr";
  const nextCancel = !cancelAtPeriodEnd;
  return <form className="workspace-cancel-form" action={formAction}>
    <input type="hidden" name="subscriptionId" value={subscriptionId} />
    <input type="hidden" name="cancelAtPeriodEnd" value={String(nextCancel)} />
    <input type="hidden" name="locale" value={locale} />
    <button className={nextCancel ? "button button-small button-outline" : "button button-small button-primary"} type="submit" disabled={pending}>
      {pending ? (fr ? "Mise à jour…" : "Updating…") : nextCancel ? (fr ? "Arrêter au terme payé" : "Cancel at paid-through date") : (fr ? "Garder l’offre active" : "Keep plan active")}
    </button>
    {state?.message && <span className={state.success ? "admin-form-success" : "admin-form-error"} role="status">{state.message}</span>}
  </form>;
}
