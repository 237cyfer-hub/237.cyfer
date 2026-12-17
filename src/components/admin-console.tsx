import { randomUUID } from "node:crypto";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { signOutAction } from "@/app/actions/auth";
import { AdminPlanForm, NotchPayRefundForm, OrganizationStatusForm, SupportRequestForm } from "@/components/admin-forms";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { products } from "@/lib/products";

type Currency = "XAF" | "EUR" | "USD";
type Cadence = "monthly" | "quarterly" | "annual";
type AdminSummary = {
  registrations_total?: number;
  organizations_total?: number;
  active_subscriptions?: number;
  expired_subscriptions?: number;
  failed_payments?: number;
  open_support_requests?: number;
  new_leads?: number;
  revenue_by_currency?: Record<string, number | string>;
  registrations_by_month?: Array<{ month: string; count: number | string }>;
  monthly_revenue?: Array<{ month: string; currency: string; amount_minor: number | string }>;
  subscriptions_by_product?: Array<{ product_id: string; name: string; active: number | string }>;
  ai_usage_month?: { tokens?: number | string; estimated_cost_usd?: number | string };
  paid_customer_retention_90d_pct?: number | string | null;
};
type AdminRefund = { id: string; payment_id: string; amount_minor: number | string; currency: string; status: string; created_at: string };
type AdminSupportRequest = {
  id: string; organization_id: string; requester_email: string | null; subject: string; message: string;
  status: "open" | "in_progress" | "resolved" | "closed"; admin_response: string | null; responded_at: string | null; created_at: string;
};

const text = {
  en: {
    title: "Administrator console", subtitle: "CYFER platform operations and customer health.", overview: "OVERVIEW", customers: "Customers", registrations: "Registered users", workspaces: "Workspaces", activeSubscriptions: "Active subscriptions", expiredSubscriptions: "Expired subscriptions", leads: "New audit leads", support: "Open support requests", failedPayments: "Failed payments", retention: "90-day paid-customer retention", noHistory: "No eligible paid cohort yet", revenue: "Revenue by currency", registrationsChart: "New registrations · 6 months", productChart: "Active subscriptions by product", aiUsage: "AI consumption this month", aiTokens: "Tokens", estimatedCost: "Estimated API cost", planConfig: "Plan configuration", plans: "Plans", cadence: "Billing cadence", save: "Save plan", accounts: "Customer workspaces", accountStatus: "Account status", status: "Status", actions: "Actions", suspend: "Suspend", leadsTitle: "Automation audit leads", company: "Company", challenge: "Business challenge", requested: "Requested automation", noLeads: "No leads submitted yet.", supportTitle: "Customer support queue", noSupport: "No support requests yet.", requester: "Requester", workspace: "Workspace", supportReply: "Previous reply", recentPayments: "Recent payments", payment: "Payment", date: "Date", amount: "Amount", provider: "Provider", verified: "Verified", noPayments: "No payments recorded.", auditLog: "Recent administrator actions", noAudit: "No administrator actions recorded yet.", configuration: "Configuration required", setup: "Configure Supabase, apply migrations 0001–0018, then grant your founder account Super Administrator access using docs/database.md.", notAvailable: "Admin data could not be loaded", migrate: "Check that migrations 0001–0018 are applied and the admin grant exists.", signOut: "Sign out", console: "ADMIN / CYFER", all: "All products", XAF: "XAF", EUR: "EUR", USD: "USD", monthly: "Monthly", quarterly: "Quarterly", annual: "Annual", active: "Active", suspended: "Suspended", amountFrom: "Amount in major currency units", notAdmin: "Super Administrator access is required.", dateUnknown: "—",
  },
  fr: {
    title: "Console d’administration", subtitle: "Opérations de la plateforme CYFER et suivi des clients.", overview: "VUE D’ENSEMBLE", customers: "Clients", registrations: "Comptes inscrits", workspaces: "Espaces professionnels", activeSubscriptions: "Abonnements actifs", expiredSubscriptions: "Abonnements expirés", leads: "Nouveaux audits", support: "Demandes de support ouvertes", failedPayments: "Paiements échoués", retention: "Rétention des clients payants · 90 jours", noHistory: "Aucune cohorte payante éligible", revenue: "Revenus par devise", registrationsChart: "Nouvelles inscriptions · 6 mois", productChart: "Abonnements actifs par produit", aiUsage: "Consommation IA ce mois-ci", aiTokens: "Jetons", estimatedCost: "Coût API estimé", planConfig: "Configuration des forfaits", plans: "Forfaits", cadence: "Périodicité", save: "Enregistrer", accounts: "Espaces clients", accountStatus: "État du compte", status: "État", actions: "Actions", suspend: "Suspendre", leadsTitle: "Demandes d’audit", company: "Entreprise", challenge: "Défi métier", requested: "Automatisation souhaitée", noLeads: "Aucune demande reçue.", supportTitle: "Demandes d’assistance", noSupport: "Aucune demande pour le moment.", requester: "Demandeur", workspace: "Espace", supportReply: "Réponse précédente", recentPayments: "Paiements récents", payment: "Paiement", date: "Date", amount: "Montant", provider: "Prestataire", verified: "Vérifié", noPayments: "Aucun paiement enregistré.", auditLog: "Actions administrateur récentes", noAudit: "Aucune action enregistrée.", configuration: "Configuration requise", setup: "Configurez Supabase, appliquez les migrations 0001 à 0018, puis accordez l’accès Super Administrateur au compte fondateur comme indiqué dans docs/database.md.", notAvailable: "Données d’administration indisponibles", migrate: "Vérifiez que les migrations 0001 à 0018 sont appliquées et que le compte admin est configuré.", signOut: "Déconnexion", console: "ADMIN / CYFER", all: "Tous les produits", XAF: "XAF", EUR: "EUR", USD: "USD", monthly: "Mensuel", quarterly: "Trimestriel", annual: "Annuel", active: "Actif", suspended: "Suspendu", amountFrom: "Montant en unités principales", notAdmin: "Accès Super Administrateur requis.", dateUnknown: "—",
  },
} as const;

function number(value: number | string | null | undefined) {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function dateLabel(value: string | null | undefined, locale: "en" | "fr") {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "—";
  return new Intl.DateTimeFormat(locale === "fr" ? "fr-FR" : "en-US", { dateStyle: "medium" }).format(parsed);
}

function majorAmount(amountMinor: number | string, currency: Currency, locale: "en" | "fr") {
  const amount = number(amountMinor) / (currency === "XAF" ? 1 : 100);
  return new Intl.NumberFormat(locale === "fr" ? "fr-FR" : "en-US", { style: "currency", currency, maximumFractionDigits: currency === "XAF" ? 0 : 2 }).format(amount);
}

function ChartBars({ rows, locale }: { rows: Array<{ label: string; value: number }>; locale: "en" | "fr" }) {
  const maximum = Math.max(1, ...rows.map(row => row.value));
  return <div className="admin-bars" role="img" aria-label={locale === "fr" ? "Graphique en barres" : "Bar chart"}>
    {rows.map(row => <div className="admin-bar-item" key={row.label} title={`${row.label}: ${row.value}`}><span className="admin-bar-value">{row.value}</span><span className="admin-bar-track"><i style={{ height: `${row.value > 0 ? Math.max(6, (row.value / maximum) * 100) : 3}%` }} /></span><span className="admin-bar-label">{row.label}</span></div>)}
  </div>;
}

export async function AdminConsole({ locale = "en", currency = "XAF", cadence = "monthly" }: { locale?: "en" | "fr"; currency?: Currency; cadence?: Cadence }) {
  const fr = locale === "fr";
  const t = text[locale];
  const home = fr ? "/fr" : "/";
  if (!getSupabaseConfig()) return <main className="auth-page"><section className="auth-card"><h1>{t.configuration}</h1><p>{t.setup}</p></section></main>;
  const supabase = await createSupabaseServerClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (claimsError || typeof userId !== "string") redirect(fr ? "/fr/login" : "/login");
  const { data: adminGrant, error: adminError } = await supabase.from("admin_users").select("user_id").eq("user_id", userId).maybeSingle();
  if (adminError || !adminGrant) redirect(fr ? "/fr/dashboard" : "/dashboard");

  const [summaryResult, planResult, orgResult, leadResult, paymentResult, refundResult, supportResult, auditResult] = await Promise.all([
    supabase.rpc("admin_dashboard_summary"),
    supabase.from("plans").select("id, product_id, tier, cadence, currency, amount_minor, is_active, limits").eq("currency", currency).eq("cadence", cadence).order("product_id").order("tier"),
    supabase.from("organizations").select("id, name, status, default_currency, created_at").order("created_at", { ascending: false }).limit(12),
    supabase.from("leads").select("id, name, company, email, phone, industry, business_challenges, desired_automation, status, created_at").order("created_at", { ascending: false }).limit(8),
    supabase.from("payments").select("id, provider, status, amount_minor, currency, refund_amount_minor, provider_reference, provider_transaction_id, verified_at, created_at").order("created_at", { ascending: false }).limit(8),
    supabase.from("payment_refunds").select("id, payment_id, amount_minor, currency, status, created_at").order("created_at", { ascending: false }).limit(30),
    supabase.from("support_requests").select("id, organization_id, requester_email, subject, message, status, admin_response, responded_at, created_at").order("created_at", { ascending: false }).limit(30),
    supabase.from("audit_logs").select("id, actor_id, action, target_type, target_id, created_at").order("created_at", { ascending: false }).limit(10),
  ]);
  if (summaryResult.error || planResult.error || orgResult.error || leadResult.error || paymentResult.error || refundResult.error || supportResult.error || auditResult.error) {
    console.error("admin_console_data_failed", { codes: [summaryResult.error?.code, planResult.error?.code, orgResult.error?.code, leadResult.error?.code, paymentResult.error?.code, refundResult.error?.code, supportResult.error?.code, auditResult.error?.code].filter(Boolean) });
    return <main className="auth-page"><section className="auth-card"><h1>{t.notAvailable}</h1><p>{t.migrate}</p></section></main>;
  }

  const summary = (summaryResult.data ?? {}) as AdminSummary;
  const revenue = summary.revenue_by_currency ?? {};
  const registrationRows = (summary.registrations_by_month ?? []).map(row => ({ label: row.month.slice(5), value: number(row.count) }));
  const xafRevenueRows = (summary.monthly_revenue ?? []).filter(row => row.currency === "XAF").map(row => ({ label: row.month.slice(5), value: number(row.amount_minor) }));
  const popularityRows = (summary.subscriptions_by_product ?? []).map(row => ({ label: row.name.replace("CYFER ", ""), value: number(row.active) }));
  const aiTokens = number(summary.ai_usage_month?.tokens);
  const aiCost = number(summary.ai_usage_month?.estimated_cost_usd);
  const retention = summary.paid_customer_retention_90d_pct;
  const metrics = [
    [t.registrations, number(summary.registrations_total).toLocaleString(locale === "fr" ? "fr-FR" : "en-US")],
    [t.workspaces, number(summary.organizations_total).toLocaleString(locale === "fr" ? "fr-FR" : "en-US")],
    [t.activeSubscriptions, number(summary.active_subscriptions).toLocaleString(locale === "fr" ? "fr-FR" : "en-US")],
    [t.expiredSubscriptions, number(summary.expired_subscriptions).toLocaleString(locale === "fr" ? "fr-FR" : "en-US")],
    [t.leads, number(summary.new_leads).toLocaleString(locale === "fr" ? "fr-FR" : "en-US")],
    [t.support, number(summary.open_support_requests).toLocaleString(locale === "fr" ? "fr-FR" : "en-US")],
    [t.failedPayments, number(summary.failed_payments).toLocaleString(locale === "fr" ? "fr-FR" : "en-US")],
    [t.retention, retention == null ? t.noHistory : `${number(retention).toLocaleString(locale === "fr" ? "fr-FR" : "en-US", { maximumFractionDigits: 1 })}%`],
  ];
  const productName = new Map(products.map(product => [product.slug, product.name]));
  const emailClaim = claimsData?.claims?.email;
  const email = typeof emailClaim === "string" ? emailClaim : "CYFER Admin";
  const refundsByPayment = new Map<string, AdminRefund[]>();
  for (const refund of (refundResult.data ?? []) as AdminRefund[]) {
    const current = refundsByPayment.get(refund.payment_id) ?? [];
    current.push(refund);
    refundsByPayment.set(refund.payment_id, current);
  }

  return <main className="admin-page">
    <header className="admin-header"><Link href={home} aria-label="CYFER"><Image src="/brand/cyfer-logo-original.png" alt="CYFER" width={1536} height={1024} priority /></Link><div><span>{email}</span><form action={signOutAction}><input type="hidden" name="locale" value={locale} /><button className="button button-small button-outline" type="submit">{t.signOut}</button></form></div></header>
    <div className="admin-shell"><aside className="admin-sidebar"><p className="eyebrow">{t.console}</p><a href="#overview">{t.overview}</a><a href="#plans">{t.plans}</a><a href="#customers">{t.customers}</a><a href="#leads">{t.leadsTitle}</a><a href="#support">{t.supportTitle}</a><a href="#payments">{t.recentPayments}</a><a href="#audit">{t.auditLog}</a></aside>
      <div className="admin-main"><section className="admin-welcome" id="overview"><div><p className="eyebrow"><span className="pulse-dot" />CYFER / {t.overview}</p><h1>{t.title}</h1><p>{t.subtitle}</p></div><span className="workspace-role">SUPER ADMIN</span></section>
        <div className="admin-metric-grid">{metrics.map(([label, value]) => <article key={label}><span>{label}</span><strong>{value}</strong></article>)}</div>
        <div className="admin-chart-grid"><section className="admin-panel"><div className="admin-panel-heading"><h2>{t.registrationsChart}</h2></div><ChartBars rows={registrationRows} locale={locale} /></section><section className="admin-panel"><div className="admin-panel-heading"><h2>{t.revenue}</h2></div><div className="admin-revenue-list">{["XAF", "EUR", "USD"].map(code => <div key={code}><span>{code}</span><strong>{majorAmount(String(revenue[code] ?? 0), code as Currency, locale)}</strong></div>)}</div><h3 className="admin-chart-subtitle">XAF · 6 {fr ? "mois" : "months"}</h3><ChartBars rows={xafRevenueRows} locale={locale} /></section><section className="admin-panel"><div className="admin-panel-heading"><h2>{t.productChart}</h2></div><ChartBars rows={popularityRows} locale={locale} /></section><section className="admin-panel admin-ai-panel"><div className="admin-panel-heading"><h2>{t.aiUsage}</h2></div><div className="admin-ai-metrics"><div><span>{t.aiTokens}</span><strong>{aiTokens.toLocaleString(locale === "fr" ? "fr-FR" : "en-US")}</strong></div><div><span>{t.estimatedCost}</span><strong>${aiCost.toFixed(2)}</strong></div></div></section></div>

        <section className="admin-panel" id="plans"><div className="admin-section-heading"><div><p className="eyebrow">{t.plans.toUpperCase()}</p><h2>{t.planConfig}</h2></div><div className="admin-filter-row">{(["XAF", "EUR", "USD"] as const).map(code => <Link key={code} className={currency === code ? "admin-filter-active" : "admin-filter"} href={`?currency=${code}&cadence=${cadence}#plans`}>{t[code]}</Link>)}<span className="admin-filter-divider" />{(["monthly", "quarterly", "annual"] as const).map(value => <Link key={value} className={cadence === value ? "admin-filter-active" : "admin-filter"} href={`?currency=${currency}&cadence=${value}#plans`}>{t[value]}</Link>)}</div></div><p className="admin-muted">{t.amountFrom}. {currency === "XAF" ? (fr ? "Le XAF est enregistré sans décimales." : "XAF is stored as whole units.") : (fr ? "EUR et USD sont saisis en unités principales puis convertis en centimes." : "EUR and USD are entered in major units and stored as cents.")}</p>
          <div className="admin-plan-list">{(planResult.data ?? []).map(plan => {
            const name = productName.get(plan.product_id) ?? plan.product_id;
            return <article className="admin-plan-card" key={plan.id}><div className="admin-plan-heading"><span>{name}</span><strong>{plan.tier} · {plan.cadence} · {plan.currency}</strong></div><AdminPlanForm plan={plan} locale={locale} /></article>;
          })}{!planResult.data?.length && <p className="admin-muted">{fr ? "Aucun forfait dans ce filtre." : "No plans match this filter."}</p>}</div>
        </section>

        <section className="admin-panel" id="customers"><div className="admin-section-heading"><div><p className="eyebrow">{t.customers.toUpperCase()}</p><h2>{t.accounts}</h2></div><span>{orgResult.data?.length ?? 0} {fr ? "récents" : "recent"}</span></div><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>{t.customers}</th><th>{t.status}</th><th>{fr ? "Devise" : "Currency"}</th><th>{t.date}</th><th>{t.actions}</th></tr></thead><tbody>{(orgResult.data ?? []).map(org => <tr key={org.id}><td><strong>{org.name}</strong><small>{org.id}</small></td><td><span className={`admin-status status-${org.status}`}>{org.status}</span></td><td>{org.default_currency}</td><td>{dateLabel(org.created_at, locale)}</td><td><OrganizationStatusForm organizationId={org.id} status={org.status} locale={locale} /></td></tr>)}</tbody></table></div></section>

        <section className="admin-panel" id="leads"><div className="admin-section-heading"><div><p className="eyebrow">{t.leadsTitle.toUpperCase()}</p><h2>{t.leadsTitle}</h2></div><span>{leadResult.data?.length ?? 0}</span></div><div className="admin-lead-list">{(leadResult.data ?? []).map(lead => <article className="admin-lead-card" key={lead.id}><div className="admin-lead-heading"><div><h3>{lead.company}</h3><span>{lead.name} · <a href={`mailto:${lead.email}`}>{lead.email}</a>{lead.phone ? ` · ${lead.phone}` : ""}</span></div><span className={`admin-status status-${lead.status}`}>{lead.status}</span></div><p><strong>{t.challenge}:</strong> {lead.business_challenges}</p><p><strong>{t.requested}:</strong> {lead.desired_automation}</p><small>{lead.industry || "—"} · {dateLabel(lead.created_at, locale)}</small></article>)}{!leadResult.data?.length && <p className="admin-muted">{t.noLeads}</p>}</div></section>

        <section className="admin-panel" id="support"><div className="admin-section-heading"><div><p className="eyebrow">SUPPORT / CYFER</p><h2>{t.supportTitle}</h2></div><span>{(supportResult.data ?? []).filter(row => row.status === "open" || row.status === "in_progress").length} {t.support}</span></div><div className="admin-support-list">{((supportResult.data ?? []) as AdminSupportRequest[]).map(request => <article className="admin-support-card" key={request.id}>
          <div className="admin-support-heading"><div><h3>{request.subject}</h3><span>{t.requester}: {request.requester_email ? <a href={`mailto:${request.requester_email}?subject=${encodeURIComponent(`CYFER support: ${request.subject}`)}`}>{request.requester_email}</a> : "—"}</span><small>{t.workspace}: {request.organization_id} · {dateLabel(request.created_at, locale)}</small></div><span className={`support-status support-status-${request.status}`}>{request.status.replace("_", " ")}</span></div>
          <p className="admin-support-message">{request.message}</p>
          {request.admin_response && <div className="admin-support-previous"><strong>{t.supportReply}</strong><p>{request.admin_response}</p><small>{request.responded_at ? dateLabel(request.responded_at, locale) : "—"}</small></div>}
          <SupportRequestForm requestId={request.id} status={request.status} locale={locale} />
        </article>)}{!supportResult.data?.length && <p className="admin-muted">{t.noSupport}</p>}</div></section>

        <div className="admin-two-column"><section className="admin-panel" id="payments"><div className="admin-section-heading"><div><p className="eyebrow">{t.payment.toUpperCase()}</p><h2>{t.recentPayments}</h2></div></div><div className="admin-payment-list">{(paymentResult.data ?? []).map(payment => {
          const refunds = refundsByPayment.get(payment.id) ?? [];
          const pendingRefund = refunds.find(refund => refund.status === "pending" || refund.status === "processing");
          const remaining = Math.max(0, Number(payment.amount_minor) - Number(payment.refund_amount_minor ?? 0));
          const canRefund = payment.provider === "notchpay" && payment.currency === "XAF" && payment.provider_transaction_id
            && (payment.status === "succeeded" || payment.status === "partially_refunded") && remaining > 0;
          return <article className="admin-payment-card" key={payment.id}><div className="admin-payment-card-heading"><div><strong>{majorAmount(payment.amount_minor, payment.currency as Currency, locale)}</strong><small>{payment.provider} · {payment.status}{Number(payment.refund_amount_minor ?? 0) > 0 ? ` · ${fr ? "remboursé" : "refunded"} ${majorAmount(payment.refund_amount_minor, payment.currency as Currency, locale)}` : ""}</small></div><span>{dateLabel(payment.created_at, locale)}</span></div>
            {canRefund && pendingRefund ? <NotchPayRefundForm paymentId={payment.id} locale={locale} pendingRefund={{ id: pendingRefund.id, status: pendingRefund.status }} />
              : canRefund ? <NotchPayRefundForm paymentId={payment.id} remainingMinor={remaining} requestKey={randomUUID()} locale={locale} /> : null}
            {refunds.length > 0 && <div className="admin-payment-refund-history">{refunds.slice(0, 3).map(refund => <small key={refund.id}>{fr ? "Remboursement" : "Refund"} · {majorAmount(refund.amount_minor, refund.currency as Currency, locale)} · {refund.status}</small>)}</div>}
          </article>;
        })}{!paymentResult.data?.length && <p className="admin-muted">{t.noPayments}</p>}</div></section><section className="admin-panel" id="audit"><div className="admin-section-heading"><div><p className="eyebrow">AUDIT</p><h2>{t.auditLog}</h2></div></div><div className="admin-compact-list">{(auditResult.data ?? []).map(entry => <article key={entry.id}><div><strong>{entry.action}</strong><small>{entry.target_type} · {entry.target_id ?? "—"}</small></div><span>{dateLabel(entry.created_at, locale)}</span></article>)}{!auditResult.data?.length && <p className="admin-muted">{t.noAudit}</p>}</div></section></div>
      </div>
    </div>
  </main>;
}
