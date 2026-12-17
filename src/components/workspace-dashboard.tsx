import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { signOutAction } from "@/app/actions/auth";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { products } from "@/lib/products";
import { CheckoutButton } from "@/components/checkout-button";
import { SubscriptionActionForm } from "@/components/subscription-action-form";
import { OrganizationTeamPanel } from "@/components/organization-team-panel";
import { CustomerSupportPanel } from "@/components/customer-support-panel";
import { ProfileForm } from "@/components/profile-form";
import { isSafeNotchPayCheckoutUrl } from "@/lib/payments/notchpay-core";

type Cadence = "monthly" | "quarterly" | "annual";
type Plan = { id: string; product_id: string; tier: string; cadence: Cadence; amount_minor: number | string; currency: "XAF" | "EUR" | "USD" };
type Subscription = {
  id: string; product_id: string; plan_id: string; status: string; period_ends_at: string | null;
  cancel_at_period_end: boolean; currency: "XAF" | "EUR" | "USD"; amount_minor: number | string; created_at: string;
};

const copy = {
  en: {
    account: "ACCOUNT", setupTitle: "Customer workspace is not connected yet", setupText: "Configure Supabase and apply the migration to enable sign-in and customer data.", back: "Back to CYFER", unavailable: "Workspace data is unavailable", migration: "Confirm that the Supabase migrations have been applied, then reload this page.",
    workspace: "WORKSPACE", overview: "Overview", products: "Products", billing: "Billing", accountLabel: "Account", welcome: "YOUR BUSINESS, IN ONE PLACE", welcomeText: "Manage your CYFER products and subscription from this workspace.", activeProducts: "Active products", role: "Team role", currency: "Default currency", toolkit: "YOUR TOOLKIT", productsTitle: "CYFER products", active: "Subscription active", inactive: "No active subscription", open: "Open product", view: "View product", billingTitle: "Subscriptions and payments", billingText: "CYFER plans renew manually. No automatic Mobile Money charge is made. Access remains available through the paid-through date; canceling stops the next manual renewal.", accountTitle: "Account details", signedIn: "Signed in as", signOut: "Sign out", count: "products",
    monthly: "Monthly", quarterly: "Quarterly", annual: "Annual", cadence: "Billing period", choosePlan: "Choose plan", renewPlan: "Renew this plan", currentPlan: "Current plan", changeAt: "Available at renewal", changeNoDate: "Contact support to change this plan", planNotConfigured: "No active XAF plans are available.", cancellationScheduled: "Renewal stops at the paid-through date", noSubscriptions: "No subscriptions yet.", paymentHistory: "Payment history", noPayments: "No payments recorded.", pending: "Pending", succeeded: "Paid", failed: "Failed", cancelled: "Cancelled", expired: "Expired", trialing: "Trial", activeStatus: "Active", pastDue: "Past due", continuePayment: "Continue secure checkout", dateUnknown: "Date not set", renewalNotice: "Canceling stops the next renewal. It does not shorten the current paid period.", support: "Billing access requires a workspace owner or admin.",
  },
  fr: {
    account: "COMPTE", setupTitle: "Espace client non connecté", setupText: "Configurez Supabase et appliquez la migration pour activer la connexion et les données clients.", back: "Retour à CYFER", unavailable: "Données de l’espace indisponibles", migration: "Vérifiez que les migrations Supabase sont appliquées, puis rechargez cette page.",
    workspace: "ESPACE", overview: "Vue d’ensemble", products: "Produits", billing: "Facturation", accountLabel: "Compte", welcome: "VOTRE ACTIVITÉ, AU MÊME ENDROIT", welcomeText: "Gérez vos produits CYFER et vos abonnements depuis cet espace.", activeProducts: "Produits actifs", role: "Rôle d’équipe", currency: "Devise principale", toolkit: "VOTRE ÉCOSYSTÈME", productsTitle: "Produits CYFER", active: "Abonnement actif", inactive: "Aucun abonnement actif", open: "Ouvrir", view: "Voir le produit", billingTitle: "Abonnements et paiements", billingText: "Les offres CYFER se renouvellent manuellement. Aucun prélèvement Mobile Money automatique. L’accès reste ouvert jusqu’à la date payée ; l’annulation arrête le prochain renouvellement manuel.", accountTitle: "Informations du compte", signedIn: "Connecté en tant que", signOut: "Déconnexion", count: "produits",
    monthly: "Mensuel", quarterly: "Trimestriel", annual: "Annuel", cadence: "Périodicité", choosePlan: "Choisir l’offre", renewPlan: "Renouveler cette offre", currentPlan: "Offre actuelle", changeAt: "Disponible au renouvellement", changeNoDate: "Contactez l’assistance pour changer d’offre", planNotConfigured: "Aucune offre XAF active disponible.", cancellationScheduled: "Le renouvellement s’arrête à la date payée", noSubscriptions: "Aucun abonnement.", paymentHistory: "Historique des paiements", noPayments: "Aucun paiement enregistré.", pending: "En attente", succeeded: "Payé", failed: "Échoué", cancelled: "Annulé", expired: "Expiré", trialing: "Essai", activeStatus: "Actif", pastDue: "En retard", continuePayment: "Continuer le paiement sécurisé", dateUnknown: "Date non définie", renewalNotice: "L’annulation arrête le prochain renouvellement, sans raccourcir la période déjà payée.", support: "La facturation est réservée au propriétaire ou administrateur de l’espace.",
  },
} as const;

function priceLabel(amountMinor: number | string, currency: string, locale: "en" | "fr") {
  const amount = Number(amountMinor) / (currency === "XAF" ? 1 : 100);
  return new Intl.NumberFormat(locale === "fr" ? "fr-FR" : "en-US", {
    style: "currency", currency, maximumFractionDigits: currency === "XAF" ? 0 : 2,
  }).format(amount);
}

function dateLabel(value: string | null, locale: "en" | "fr") {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat(locale === "fr" ? "fr-FR" : "en-US", { dateStyle: "medium" }).format(date);
}

function statusLabel(status: string, t: (typeof copy)["en"] | (typeof copy)["fr"]) {
  if (status === "active") return t.activeStatus;
  if (status === "trialing") return t.trialing;
  if (status === "past_due") return t.pastDue;
  if (status === "pending") return t.pending;
  if (status === "succeeded") return t.succeeded;
  if (status === "failed") return t.failed;
  if (status === "cancelled") return t.cancelled;
  if (status === "expired") return t.expired;
  return status;
}

export async function WorkspaceDashboard({ locale = "en", cadence = "monthly" }: { locale?: "en" | "fr"; cadence?: Cadence }) {
  const fr = locale === "fr";
  const t = copy[locale];
  const root = fr ? "/fr/dashboard" : "/dashboard";
  if (!getSupabaseConfig()) return <main className="auth-page"><section className="auth-card"><p className="eyebrow">CYFER / {t.account}</p><h1>{t.setupTitle}</h1><p>{t.setupText}</p><Link className="button button-outline" href={fr ? "/fr" : "/"}>{t.back}</Link></section></main>;
  const supabase = await createSupabaseServerClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (typeof userId !== "string") redirect(fr ? "/fr/login" : "/login");

  const { data: memberships, error: membershipError } = await supabase.from("organization_members")
    .select("organization_id, role").eq("user_id", userId).limit(1);
  if (membershipError) return <main className="auth-page"><section className="auth-card"><h1>{t.unavailable}</h1><p>{t.migration}</p></section></main>;
  const membership = memberships?.[0];
  if (!membership) redirect(fr ? "/fr/onboarding" : "/onboarding");
  const canManageBilling = membership.role === "owner" || membership.role === "admin";
  const { data: teamData, error: teamError } = canManageBilling
    ? await supabase.rpc("get_organization_team", { p_organization_id: membership.organization_id })
    : { data: null, error: null };
  const teamSnapshot = teamData as unknown as { seat_limit: number; seat_usage: number; members: { user_id: string | null; invitation_id: string | null; email: string; full_name: string; role: "owner" | "admin" | "member"; created_at: string; expires_at: string | null; pending: boolean }[] } | null;

  const [{ data: profile }, { data: organization }, { data: subscriptions }, { data: adminGrant }] = await Promise.all([
    supabase.from("profiles").select("full_name, locale").eq("id", userId).maybeSingle(),
    supabase.from("organizations").select("name, default_currency").eq("id", membership.organization_id).maybeSingle(),
    supabase.from("subscriptions").select("id, product_id, plan_id, status, period_ends_at, cancel_at_period_end, currency, amount_minor, created_at")
      .eq("organization_id", membership.organization_id).order("created_at", { ascending: false }).limit(50),
    supabase.from("admin_users").select("user_id").eq("user_id", userId).maybeSingle(),
  ]);
  const [{ data: plans }, { data: payments }, { data: supportRequests, error: supportError }] = await Promise.all([
    supabase.from("plans").select("id, product_id, tier, cadence, amount_minor, currency")
      .eq("currency", "XAF").eq("cadence", cadence).eq("is_active", true).order("product_id").order("amount_minor"),
    supabase.from("payments").select("id, subscription_id, provider, status, amount_minor, currency, provider_reference, checkout_url, created_at")
      .eq("organization_id", membership.organization_id).order("created_at", { ascending: false }).limit(12),
    supabase.from("support_requests").select("id, subject, message, status, admin_response, responded_at, created_at")
      .eq("organization_id", membership.organization_id).order("created_at", { ascending: false }).limit(30),
  ]);

  const now = new Date().getTime();
  const activeSubscriptions = (subscriptions ?? []).filter((row: Subscription) =>
    ["active", "trialing"].includes(row.status) && (!row.period_ends_at || new Date(row.period_ends_at).getTime() > now));
  const activeProducts = new Set(activeSubscriptions.map((row: Subscription) => row.product_id));
  const currentByProduct = new Map<string, Subscription>();
  for (const subscription of activeSubscriptions as Subscription[]) {
    if (!currentByProduct.has(subscription.product_id)) currentByProduct.set(subscription.product_id, subscription);
  }
  const plansByProduct = new Map<string, Plan[]>();
  for (const plan of (plans ?? []) as Plan[]) {
    const list = plansByProduct.get(plan.product_id) ?? [];
    list.push(plan);
    plansByProduct.set(plan.product_id, list);
  }
  const planById = new Map<string, Plan>((plans ?? []).map((plan: Plan) => [plan.id, plan]));
  const email = claimsData?.claims?.email;
  const displayName = profile?.full_name || (typeof email === "string" ? email : (fr ? "votre espace" : "your workspace"));
  const role = membership.role === "owner" ? (fr ? "propriétaire" : "owner") : membership.role === "admin" ? (fr ? "administrateur" : "admin") : (fr ? "membre" : "member");
  const currency = organization?.default_currency || "XAF";

  const appRoutes: Record<string, string> = {
    "business-desk": fr ? "/fr/business-desk/app" : "/business-desk/app",
    assistant: fr ? "/fr/assistant/app" : "/assistant/app",
    flow: fr ? "/fr/flow/app" : "/flow/app",
    booking: fr ? "/fr/booking/app" : "/booking/app",
    "marketing-ai": fr ? "/fr/marketing-ai/app" : "/marketing-ai/app",
  };

  return <main className="workspace-page">
    <header className="workspace-header"><Link href={fr ? "/fr" : "/"} aria-label="CYFER home"><Image src="/brand/cyfer-logo-original.png" width={1536} height={1024} alt="CYFER" priority /></Link><div><span>{displayName}</span><form action={signOutAction}><input type="hidden" name="locale" value={locale} /><button className="button button-small button-outline" type="submit">{t.signOut}</button></form></div></header>
    <div className="workspace-shell"><aside className="workspace-sidebar"><p className="eyebrow">CYFER / {t.workspace}</p><Link className="workspace-nav-active" href={root}>{t.overview}</Link><Link href={root + "#products"}>{t.products}</Link>{canManageBilling && <Link href={root + "#team"}>{fr ? "Équipe" : "Team"}</Link>}<Link href={root + "#support"}>{fr ? "Assistance" : "Support"}</Link><Link href={root + "#billing"}>{t.billing}</Link><Link href={root + "#account"}>{t.accountLabel}</Link>{adminGrant && <Link href={fr ? "/fr/admin" : "/admin"}>{fr ? "Administration" : "Admin console"}</Link>}</aside>
      <section className="workspace-main">
        <div className="workspace-welcome"><div><p className="eyebrow"><span className="pulse-dot" />{t.welcome}</p><h1>{fr ? "Bienvenue" : "Welcome"}, {displayName}</h1><p>{organization?.name || t.welcomeText}</p></div><span className="workspace-role">{role}</span></div>
        <div className="workspace-stat-grid"><article><span>{t.activeProducts}</span><strong>{activeProducts.size}</strong></article><article><span>{t.role}</span><strong>{role}</strong></article><article><span>{t.currency}</span><strong>{currency}</strong></article></div>
        <section className="workspace-section" id="products">
          <div className="workspace-section-heading"><div><p className="eyebrow">{t.toolkit}</p><h2>{t.productsTitle}</h2></div><span>{products.length} {t.count}</span></div>
          <div className="workspace-cadence">
            <span>{t.cadence}</span>
            {(["monthly", "quarterly", "annual"] as const).map(option => <Link key={option} className={cadence === option ? "workspace-cadence-active" : "workspace-cadence-link"} href={root + "?cadence=" + option}>{t[option]}</Link>)}
          </div>
          <div className="workspace-products">{products.map(product => {
            const current = currentByProduct.get(product.slug);
            const productPlans = plansByProduct.get(product.slug) ?? [];
            const productUrl = activeProducts.has(product.slug) ? (appRoutes[product.slug] ?? "/" + product.slug) : (fr ? "/fr/" + product.slug : "/" + product.slug);
            const endLabel = dateLabel(current?.period_ends_at ?? null, locale);
            return <article className="workspace-product-card workspace-product-card-expanded" key={product.slug}>
              <div className="workspace-product-heading"><span className="workspace-product-number">{product.number} / CYFER</span><h3>{product.name}</h3><p>{current ? (current.cancel_at_period_end ? t.cancellationScheduled : t.active) + (endLabel ? " · " + endLabel : "") : t.inactive}</p></div>
              <div className="workspace-plan-list">
                {productPlans.map(plan => {
                  const isCurrentPlan = current?.plan_id === plan.id;
                  const canCheckout = canManageBilling && (!current || isCurrentPlan);
                  const amount = priceLabel(plan.amount_minor, plan.currency, locale);
                  const unavailableLabel = endLabel ? t.changeAt + " · " + endLabel : t.changeNoDate;
                  return <div className="workspace-plan-option" key={plan.id}>
                    <span><strong>{plan.tier}</strong><small>{amount} / {t[plan.cadence]}</small></span>
                    {canCheckout ? <CheckoutButton organizationId={membership.organization_id} planId={plan.id} locale={locale}>{current ? t.renewPlan : t.choosePlan}</CheckoutButton>
                      : current && !isCurrentPlan ? <span className="workspace-plan-note">{unavailableLabel}</span>
                      : current && isCurrentPlan ? <span className="workspace-plan-current">{t.currentPlan}</span>
                      : !canManageBilling ? <span className="workspace-plan-note">{t.support}</span> : null}
                  </div>;
                })}
                {productPlans.length === 0 && <p className="workspace-empty-note">{t.planNotConfigured}</p>}
                <Link className="button button-small button-outline workspace-product-open" href={productUrl}>{activeProducts.has(product.slug) ? t.open : t.view}</Link>
              </div>
            </article>;
          })}</div>
        </section>
        {canManageBilling && <OrganizationTeamPanel organizationId={membership.organization_id} actorId={userId} actorRole={membership.role} locale={locale} snapshot={teamSnapshot} unavailable={Boolean(teamError)} />}
        <CustomerSupportPanel organizationId={membership.organization_id} locale={locale} requests={(supportRequests ?? []) as Parameters<typeof CustomerSupportPanel>[0]["requests"]} unavailable={Boolean(supportError)} />
        <section className="workspace-section workspace-billing" id="billing">
          <div className="workspace-section-heading"><div><p className="eyebrow">{t.billing.toUpperCase()}</p><h2>{t.billingTitle}</h2></div></div>
          <p>{t.billingText}</p>
          {!canManageBilling && <p>{t.support}</p>}
          <div className="workspace-subscription-list">
            {(subscriptions ?? []).map((subscription: Subscription) => {
              const product = products.find(item => item.slug === subscription.product_id);
              const plan = planById.get(subscription.plan_id);
              const endLabel = dateLabel(subscription.period_ends_at, locale);
              const renewable = canManageBilling && ["active", "trialing", "past_due"].includes(subscription.status) && Boolean(subscription.period_ends_at) && new Date(subscription.period_ends_at!).getTime() > now;
              return <article className="workspace-subscription-row" key={subscription.id}>
                <div><strong>{product?.name ?? subscription.product_id}{plan ? " · " + plan.tier : ""}</strong><span>{statusLabel(subscription.status, t)}{endLabel ? " · " + endLabel : ""}</span>{subscription.cancel_at_period_end && <small>{t.cancellationScheduled}</small>}</div>
                <div>{priceLabel(subscription.amount_minor, subscription.currency, locale)}</div>
                {renewable && <SubscriptionActionForm subscriptionId={subscription.id} cancelAtPeriodEnd={subscription.cancel_at_period_end} locale={locale} />}
              </article>;
            })}
            {(!subscriptions || subscriptions.length === 0) && <p className="workspace-empty-note">{t.noSubscriptions}</p>}
          </div>
          <div className="workspace-payment-heading"><h3>{t.paymentHistory}</h3><p>{t.renewalNotice}</p></div>
          <div className="workspace-payment-list">{(payments ?? []).map((payment: {
            id: string; provider: string; status: string; amount_minor: number | string; currency: "XAF" | "EUR" | "USD";
            provider_reference: string; checkout_url: string | null; created_at: string;
          }) => {
            const resumeUrl = payment.status === "pending" && isSafeNotchPayCheckoutUrl(payment.checkout_url) ? payment.checkout_url : null;
            return <article key={payment.id}><div><strong>{priceLabel(payment.amount_minor, payment.currency, locale)}</strong><span>{statusLabel(payment.status, t)} · {dateLabel(payment.created_at, locale) ?? t.dateUnknown}</span><small>{payment.provider_reference}</small></div>{resumeUrl && <a className="button button-small button-outline" href={resumeUrl} target="_blank" rel="noopener noreferrer">{t.continuePayment}</a>}</article>;
          })}{(!payments || payments.length === 0) && <p className="workspace-empty-note">{t.noPayments}</p>}</div>
        </section>
        <section className="workspace-section workspace-billing" id="account"><p className="eyebrow">{t.account.toUpperCase()}</p><h2>{t.accountTitle}</h2><ProfileForm fullName={profile?.full_name ?? ""} locale={profile?.locale === "fr" ? "fr" : "en"} email={typeof email === "string" ? email : ""} /></section>
      </section>
    </div>
  </main>;
}
