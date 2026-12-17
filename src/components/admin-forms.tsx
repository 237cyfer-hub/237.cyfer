"use client";

import { useActionState } from "react";
import { reconcileNotchPayRefundAction, refundNotchPayPaymentAction, updateAdminPlanAction, updateOrganizationStatusAction } from "@/app/actions/admin";
import { updateSupportRequestAction } from "@/app/actions/support";

type AdminPlan = {
  id: string;
  currency: string;
  amount_minor: number | string;
  is_active: boolean;
  limits: Record<string, number>;
};

export function AdminPlanForm({ plan, locale = "en" }: { plan: AdminPlan; locale?: "en" | "fr" }) {
  const [state, formAction, pending] = useActionState(updateAdminPlanAction, undefined);
  const fr = locale === "fr";
  const amountMajor = Number(plan.amount_minor) / (plan.currency === "XAF" ? 1 : 100);
  return <form action={formAction} className="admin-plan-form">
    <input type="hidden" name="planId" value={plan.id} /><input type="hidden" name="locale" value={locale} />
    <label>{fr ? "Prix" : "Price"}<input name="amountMajor" type="number" min="0" step={plan.currency === "XAF" ? "1" : "0.01"} defaultValue={amountMajor} required /></label>
    <label>{fr ? "Places" : "Seats"}<input name="seats" type="number" min="1" max="10000" defaultValue={plan.limits.seats ?? 1} required /></label>
    <label>{fr ? "Projets" : "Projects"}<input name="projects" type="number" min="1" max="100000" defaultValue={plan.limits.projects ?? 1} required /></label>
    <label>{fr ? "Jetons IA / mois" : "AI tokens / month"}<input name="monthlyAiTokens" type="number" min="0" defaultValue={plan.limits.monthly_ai_tokens ?? 0} required /></label>
    <label>{fr ? "Exécutions Flow / mois" : "Flow runs / month"}<input name="monthlyWorkflowRuns" type="number" min="0" defaultValue={plan.limits.monthly_workflow_runs ?? 0} required /></label>
    <label className="admin-active-toggle"><input name="isActive" type="checkbox" defaultChecked={plan.is_active} />{fr ? "Actif" : "Active"}</label>
    <button className="button button-small button-primary" type="submit" disabled={pending}>{pending ? (fr ? "Enregistrement…" : "Saving…") : (fr ? "Enregistrer" : "Save plan")}</button>
    {state?.message && <span className={state.success ? "admin-form-success" : "admin-form-error"} role="status">{state.message}</span>}
  </form>;
}

export function OrganizationStatusForm({ organizationId, status, locale = "en" }: { organizationId: string; status: string; locale?: "en" | "fr" }) {
  const [state, formAction, pending] = useActionState(updateOrganizationStatusAction, undefined);
  const fr = locale === "fr";
  const nextStatus = status === "active" ? "suspended" : "active";
  return <form action={formAction} className="admin-org-form">
    <input type="hidden" name="organizationId" value={organizationId} /><input type="hidden" name="status" value={nextStatus} /><input type="hidden" name="locale" value={locale} />
    <button className={nextStatus === "suspended" ? "button button-small button-danger" : "button button-small button-outline"} type="submit" disabled={pending}>{pending ? "…" : nextStatus === "suspended" ? (fr ? "Suspendre" : "Suspend") : (fr ? "Réactiver" : "Reactivate")}</button>
    {state?.message && <span className={state.success ? "admin-form-success" : "admin-form-error"} role="status">{state.message}</span>}
  </form>;
}

export function NotchPayRefundForm({
  paymentId,
  remainingMinor,
  requestKey,
  locale = "en",
  pendingRefund,
}: {
  paymentId: string;
  remainingMinor?: number;
  requestKey?: string;
  locale?: "en" | "fr";
  pendingRefund?: { id: string; status: string } | null;
}) {
  const [state, formAction, pending] = useActionState(refundNotchPayPaymentAction, undefined);
  const [reconcileState, reconcileAction, reconciling] = useActionState(reconcileNotchPayRefundAction, undefined);
  const fr = locale === "fr";
  if (pendingRefund) return <div className="admin-refund-block">
    <small>{fr ? `Remboursement ${pendingRefund.status}` : `Refund ${pendingRefund.status}`}</small>
    <form action={reconcileAction}>
      <input type="hidden" name="refundId" value={pendingRefund.id} /><input type="hidden" name="locale" value={locale} />
      <button className="button button-small button-outline" type="submit" disabled={reconciling}>{reconciling ? "…" : fr ? "Vérifier le statut" : "Reconcile status"}</button>
      {reconcileState?.message && <span className={reconcileState.success ? "admin-form-success" : "admin-form-error"} role="status">{reconcileState.message}</span>}
    </form>
  </div>;
  if (!remainingMinor || remainingMinor < 1 || !requestKey) return null;
  return <form action={formAction} className="admin-refund-form" onSubmit={event => {
    if (!window.confirm(fr ? "Confirmer la demande de remboursement auprès de Notch Pay ?" : "Submit this refund request to Notch Pay?")) event.preventDefault();
  }}>
    <input type="hidden" name="paymentId" value={paymentId} /><input type="hidden" name="requestKey" value={requestKey} /><input type="hidden" name="locale" value={locale} />
    <label>{fr ? "Montant (XAF)" : "Amount (XAF)"}<input name="amountMinor" type="number" min="1" max={remainingMinor} step="1" defaultValue={remainingMinor} required /></label>
    <label>{fr ? "Motif" : "Reason"}<input name="reason" type="text" minLength={5} maxLength={500} required /></label>
    <button className="button button-small button-danger" type="submit" disabled={pending}>{pending ? (fr ? "Envoi…" : "Submitting…") : fr ? "Rembourser" : "Refund"}</button>
    {state?.message && <span className={state.success ? "admin-form-success" : "admin-form-error"} role="status">{state.message}</span>}
  </form>;
}

export function SupportRequestForm({ requestId, status, locale = "en" }: { requestId: string; status: string; locale?: "en" | "fr" }) {
  const [state, formAction, pending] = useActionState(updateSupportRequestAction, undefined);
  const fr = locale === "fr";
  return <form action={formAction} className="admin-support-form">
    <input type="hidden" name="requestId" value={requestId} />
    <input type="hidden" name="locale" value={locale} />
    <label>{fr ? "État" : "Status"}<select name="status" defaultValue={status}>
      <option value="open">{fr ? "Ouverte" : "Open"}</option>
      <option value="in_progress">{fr ? "En cours" : "In progress"}</option>
      <option value="resolved">{fr ? "Résolue" : "Resolved"}</option>
      <option value="closed">{fr ? "Clôturée" : "Closed"}</option>
    </select></label>
    <label>{fr ? "Réponse (facultatif)" : "Reply (optional)"}<textarea name="response" rows={4} maxLength={4000} placeholder={fr ? "Une réponse sera visible dans l’espace client et envoyée par e-mail si configuré." : "The reply will appear in the customer workspace and be emailed if configured."} /></label>
    <button className="button button-small button-primary" type="submit" disabled={pending}>{pending ? (fr ? "Enregistrement…" : "Saving…") : fr ? "Mettre à jour" : "Update ticket"}</button>
    {state?.message && <span className={state.success ? "admin-form-success" : "admin-form-error"} role="status">{state.message}</span>}
  </form>;
}
