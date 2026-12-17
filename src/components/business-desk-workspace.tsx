import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { signOutAction } from "@/app/actions/auth";
import { CatalogItemForm, ConvertQuoteForm, CustomerForm, InvoiceForm, InvoicePaymentForm, PrintBusinessDocumentButton, QuoteForm, QuoteStatusForm } from "@/components/business-desk-forms";
import { CheckoutButton } from "@/components/checkout-button";
import { getBusinessCustomerHistory } from "@/lib/business-desk-history";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Locale = "en" | "fr";
type InvoiceRecord = { id: string; invoice_number: string; status: string; currency: string; total_minor: number | string; subtotal_minor: number | string; tax_minor: number | string; issued_on: string; due_on: string | null; notes: string; customer_id: string; created_at: string };
type InvoiceLineRecord = { id: string; invoice_id: string; description: string; quantity: number | string; unit_price_minor: number | string; tax_rate: number | string };
type QuoteRecord = { id: string; quote_number: string; status: string; currency: string; total_minor: number | string; subtotal_minor: number | string; tax_minor: number | string; issued_on: string; valid_until: string | null; notes: string; customer_id: string; created_at: string };
type QuoteLineRecord = { id: string; quote_id: string; description: string; quantity: number | string; unit_price_minor: number | string; tax_rate: number | string };

const copy = {
  en: {
    setup: "Business Desk is not connected yet", setupText: "Configure Supabase and apply migrations 0001–0014 to use customers, quotations and invoices.", back: "Back to CYFER", unavailable: "Business Desk data is unavailable", unavailableText: "Apply the database migrations and confirm that your workspace and product subscription are active.",
    title: "CYFER Business Desk", subtitle: "Customers, quotes, invoices and cash flow in one place.", home: "CYFER home", signOut: "Sign out", workspace: "Business workspace", revenue: "Payments received", outstanding: "Outstanding invoices", invoiceCount: "Invoices issued", customers: "Customers", newCustomer: "Add a customer", catalog: "Products and services", newCatalog: "Add to catalog", quotes: "Quotations", newQuote: "Create a quotation", noQuotes: "No quotations yet.", quote: "Quote", quoteDraft: "Draft", quoteSent: "Sent", quoteAccepted: "Accepted", quoteRejected: "Rejected", quoteConverted: "Converted", quoteExpired: "Expired", markSent: "Mark as sent", recordAccepted: "Record acceptance", rejectQuote: "Mark rejected", expireQuote: "Mark expired", validUntil: "Valid until", convertQuote: "Create invoice", invoiceDueDate: "Invoice due date", prepareQuoteEmail: "Prepare quote email", quotesIntro: "Prepare a priced proposal, track the customer’s decision, then convert accepted work into an invoice.", invoices: "Invoices", newInvoice: "Create an invoice", noCustomers: "Add a customer before creating an invoice.", noItems: "Add a product or service to the catalog first.", noInvoices: "No invoices yet.", noCustomersYet: "No customers saved yet.", noItemsYet: "No products or services saved yet.", starter: "Subscribe to unlock Business Desk", starterText: "Business Desk access is tied to an active plan. The initial hosted checkout accepts XAF.", buyStarter: "Start Starter plan", backWorkspace: "Customer workspace", billing: "XAF monthly Starter plan", customer: "Customer", item: "Service / product", date: "Date", total: "Total", status: "Status", paid: "Paid", due: "Due", amountReceived: "Received", paymentHistory: "Recent payments", invoice: "Invoice", print: "Print / export PDF", reminder: "Email payment reminder", remaining: "Remaining", amount: "Amount", currency: "Currency", type: "Type", unitPrice: "Unit price", name: "Name", service: "Service", product: "Product", actions: "Actions", email: "Email", phone: "Phone", mobileMoney: "Mobile Money", zeroRevenue: "No payments recorded yet.", issued: "Issued", partial: "Partially paid", overdue: "Overdue", paidStatus: "Paid", cancelled: "Cancelled", quoteNote: "Quotes and invoices support up to 10 saved catalog lines. Mark a quote as sent after sending it; record the customer's decision once it arrives. Emails open your mail app, and you must attach the exported PDF.", noPlan: "No active Business Desk subscription.", refresh: "Refresh",
  },
  fr: {
    setup: "Business Desk n’est pas encore connecté", setupText: "Configurez Supabase et appliquez les migrations 0001 à 0014 pour utiliser les clients, devis et factures.", back: "Retour à CYFER", unavailable: "Données Business Desk indisponibles", unavailableText: "Appliquez les migrations et vérifiez que l’espace et l’abonnement au produit sont actifs.",
    title: "CYFER Business Desk", subtitle: "Clients, devis, factures et trésorerie au même endroit.", home: "Accueil CYFER", signOut: "Déconnexion", workspace: "Espace professionnel", revenue: "Paiements reçus", outstanding: "Factures impayées", invoiceCount: "Factures émises", customers: "Clients", newCustomer: "Ajouter un client", catalog: "Produits et services", newCatalog: "Ajouter au catalogue", quotes: "Devis", newQuote: "Créer un devis", noQuotes: "Aucun devis pour le moment.", quote: "Devis", quoteDraft: "Brouillon", quoteSent: "Envoyé", quoteAccepted: "Accepté", quoteRejected: "Refusé", quoteConverted: "Converti", quoteExpired: "Expiré", markSent: "Marquer comme envoyé", recordAccepted: "Confirmer l’acceptation", rejectQuote: "Marquer comme refusé", expireQuote: "Marquer comme expiré", validUntil: "Valide jusqu’au", convertQuote: "Créer une facture", invoiceDueDate: "Échéance de facture", prepareQuoteEmail: "Préparer l’e-mail du devis", quotesIntro: "Préparez une proposition chiffrée, suivez la décision du client, puis convertissez le travail accepté en facture.", invoices: "Factures", newInvoice: "Créer une facture", noCustomers: "Ajoutez un client avant de créer une facture.", noItems: "Ajoutez d’abord un produit ou service au catalogue.", noInvoices: "Aucune facture pour le moment.", noCustomersYet: "Aucun client enregistré.", noItemsYet: "Aucun produit ou service enregistré.", starter: "Abonnez-vous pour activer Business Desk", starterText: "L’accès à Business Desk nécessite un forfait actif. Le paiement initial accepte le XAF.", buyStarter: "Choisir le forfait Starter", backWorkspace: "Espace client", billing: "Forfait Starter mensuel en XAF", customer: "Client", item: "Service / produit", date: "Date", total: "Total", status: "État", paid: "Payé", due: "Échéance", amountReceived: "Reçu", paymentHistory: "Paiements récents", invoice: "Facture", print: "Imprimer / exporter en PDF", reminder: "Envoyer un rappel par e-mail", remaining: "Restant dû", amount: "Montant", currency: "Devise", type: "Type", unitPrice: "Prix unitaire", name: "Nom", service: "Service", product: "Produit", actions: "Actions", email: "E-mail", phone: "Téléphone", mobileMoney: "Mobile Money", zeroRevenue: "Aucun paiement enregistré.", issued: "Émise", partial: "Partiellement payée", overdue: "En retard", paidStatus: "Payée", cancelled: "Annulée", quoteNote: "Devis et factures acceptent jusqu’à 10 lignes du catalogue. Marquez le devis comme envoyé après l’avoir transmis, puis enregistrez la décision du client. L’e-mail s’ouvre dans votre application; joignez le PDF exporté.", noPlan: "Aucun abonnement Business Desk actif.", refresh: "Actualiser",
  },
} as const;

const customerHistoryCopy = {
  en: { historyTitle: "Customer history", noHistory: "No quotes, invoices, or payments yet.", paymentEntry: "Payment" },
  fr: { historyTitle: "Historique client", noHistory: "Aucun devis, aucune facture ni aucun paiement pour le moment.", paymentEntry: "Paiement" },
} as const;

function money(amountMinor: number | string, currency: string, locale: Locale) {
  const amount = Number(amountMinor) / (currency === "XAF" ? 1 : 100);
  return new Intl.NumberFormat(locale === "fr" ? "fr-FR" : "en-US", { style: "currency", currency, maximumFractionDigits: currency === "XAF" ? 0 : 2 }).format(amount);
}

function statusName(status: string, t: typeof copy.en | typeof copy.fr) {
  if (status === "issued") return t.issued;
  if (status === "partially_paid") return t.partial;
  if (status === "overdue") return t.overdue;
  if (status === "paid") return t.paidStatus;
  if (status === "cancelled") return t.cancelled;
  return status;
}

function quoteStatusName(status: string, t: typeof copy.en | typeof copy.fr) {
  if (status === "draft") return t.quoteDraft;
  if (status === "sent") return t.quoteSent;
  if (status === "accepted") return t.quoteAccepted;
  if (status === "rejected") return t.quoteRejected;
  if (status === "converted") return t.quoteConverted;
  return t.quoteExpired;
}

export async function BusinessDeskWorkspace({ locale = "en" }: { locale?: Locale }) {
  const fr = locale === "fr";
  const t = { ...copy[locale], ...customerHistoryCopy[locale] };
  if (!getSupabaseConfig()) return <main className="auth-page"><section className="auth-card"><p className="eyebrow">CYFER / BUSINESS DESK</p><h1>{t.setup}</h1><p>{t.setupText}</p><Link className="button button-outline" href={fr ? "/fr" : "/"}>{t.back}</Link></section></main>;
  const supabase = await createSupabaseServerClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (claimsError || typeof userId !== "string") redirect(fr ? "/fr/login" : "/login");
  const { data: memberships, error: memberError } = await supabase.from("organization_members").select("organization_id, role").eq("user_id", userId).limit(1);
  const membership = memberships?.[0];
  if (memberError) return <main className="auth-page"><section className="auth-card"><h1>{t.unavailable}</h1><p>{t.unavailableText}</p></section></main>;
  if (!membership) redirect(fr ? "/fr/onboarding" : "/onboarding");

  const [{ data: organization, error: orgError }, { data: access, error: accessError }] = await Promise.all([
    supabase.from("organizations").select("name, default_currency").eq("id", membership.organization_id).maybeSingle(),
    supabase.rpc("has_product_access", { p_organization_id: membership.organization_id, p_product_id: "business-desk" }),
  ]);
  if (orgError || accessError) return <main className="auth-page"><section className="auth-card"><h1>{t.unavailable}</h1><p>{t.unavailableText}</p></section></main>;
  const currency = organization?.default_currency || "XAF";
  const email = typeof claimsData?.claims?.email === "string" ? claimsData.claims.email : "CYFER";
  const canManage = membership.role === "owner" || membership.role === "admin";

  if (access !== true) {
    const { data: starter } = await supabase.from("plans").select("id, amount_minor").eq("product_id", "business-desk").eq("tier", "starter").eq("currency", "XAF").eq("cadence", "monthly").eq("is_active", true).maybeSingle();
    return <main className="auth-page"><section className="auth-card"><p className="eyebrow">CYFER / BUSINESS DESK</p><h1>{t.starter}</h1><p>{t.starterText}</p><p className="desk-price">{t.billing}: {starter ? money(starter.amount_minor, "XAF", locale) : "—"}</p>{starter && canManage && <CheckoutButton organizationId={membership.organization_id} planId={starter.id} locale={locale}>{t.buyStarter} · {money(starter.amount_minor, "XAF", locale)}</CheckoutButton>}<Link className="button button-outline" href={fr ? "/fr/dashboard" : "/dashboard"}>{t.backWorkspace}</Link></section></main>;
  }

  const [customersResult, catalogResult, quotesResult, quoteLinesResult, invoicesResult, invoiceLinesResult, paymentResult, summaryResult] = await Promise.all([
    supabase.from("business_customers").select("id, name, email, phone, address, created_at").eq("organization_id", membership.organization_id).order("created_at", { ascending: false }).limit(100),
    supabase.from("catalog_items").select("id, name, kind, unit_price_minor, currency, active, created_at").eq("organization_id", membership.organization_id).eq("active", true).order("created_at", { ascending: false }).limit(100),
    supabase.from("quotes").select("id, quote_number, status, currency, total_minor, subtotal_minor, tax_minor, issued_on, valid_until, notes, customer_id, created_at").eq("organization_id", membership.organization_id).order("created_at", { ascending: false }).limit(50),
    supabase.from("quote_lines").select("id, quote_id, description, quantity, unit_price_minor, tax_rate").eq("organization_id", membership.organization_id).limit(2500),
    supabase.from("invoices").select("id, invoice_number, status, currency, total_minor, subtotal_minor, tax_minor, issued_on, due_on, notes, customer_id, created_at").eq("organization_id", membership.organization_id).order("created_at", { ascending: false }).limit(50),
    supabase.from("invoice_lines").select("id, invoice_id, description, quantity, unit_price_minor, tax_rate").eq("organization_id", membership.organization_id).limit(2500),
    supabase.from("invoice_payments").select("id, invoice_id, amount_minor, currency, method, reference, paid_at").eq("organization_id", membership.organization_id).order("paid_at", { ascending: false }).limit(100),
    supabase.rpc("business_desk_summary", { p_organization_id: membership.organization_id }),
  ]);
  if (customersResult.error || catalogResult.error || quotesResult.error || quoteLinesResult.error || invoicesResult.error || invoiceLinesResult.error || paymentResult.error || summaryResult.error) {
    console.error("business_desk_data_load_failed", { codes: [customersResult.error?.code, catalogResult.error?.code, quotesResult.error?.code, quoteLinesResult.error?.code, invoicesResult.error?.code, invoiceLinesResult.error?.code, paymentResult.error?.code, summaryResult.error?.code].filter(Boolean) });
    return <main className="auth-page"><section className="auth-card"><h1>{t.unavailable}</h1><p>{t.unavailableText}</p></section></main>;
  }

  const customers = customersResult.data ?? [];
  const catalog = catalogResult.data ?? [];
  const quotes = (quotesResult.data ?? []) as QuoteRecord[];
  const quoteLines = (quoteLinesResult.data ?? []) as QuoteLineRecord[];
  const invoices = (invoicesResult.data ?? []) as InvoiceRecord[];
  const invoiceLines = (invoiceLinesResult.data ?? []) as InvoiceLineRecord[];
  const payments = paymentResult.data ?? [];
  const customerMap = new Map(customers.map(customer => [customer.id, customer]));
  const paymentsByInvoice = new Map<string, number>();
  for (const payment of payments) paymentsByInvoice.set(payment.invoice_id, (paymentsByInvoice.get(payment.invoice_id) ?? 0) + Number(payment.amount_minor));
  const linesByInvoice = new Map<string, InvoiceLineRecord[]>();
  for (const line of invoiceLines) linesByInvoice.set(line.invoice_id, [...(linesByInvoice.get(line.invoice_id) ?? []), line]);
  const linesByQuote = new Map<string, QuoteLineRecord[]>();
  for (const line of quoteLines) linesByQuote.set(line.quote_id, [...(linesByQuote.get(line.quote_id) ?? []), line]);
  const summary = (summaryResult.data ?? {}) as Record<string, number | string>;
  const totalPaid = Number(summary.revenue_minor ?? 0);
  const outstanding = Number(summary.outstanding_minor ?? 0);
  const formatDate = (date: string | null) => date ? new Intl.DateTimeFormat(fr ? "fr-FR" : "en-US", { dateStyle: "medium" }).format(new Date(`${date}T00:00:00`)) : "—";

  return <main className="desk-page">
    <header className="desk-header"><Link className="desk-logo" href={fr ? "/fr" : "/"}><Image src="/brand/cyfer-logo-original.png" alt={t.home} width={1536} height={1024} priority /></Link><div><span>{email}</span><form action={signOutAction}><input type="hidden" name="locale" value={locale} /><button className="button button-small button-outline">{t.signOut}</button></form></div></header>
    <div className="desk-shell"><aside className="desk-sidebar"><p className="eyebrow">{t.workspace.toUpperCase()}</p><a href="#overview">{t.title}</a><a href="#customers">{t.customers}</a><a href="#catalog">{t.catalog}</a><a href="#quotes">{t.quotes}</a><a href="#invoices">{t.invoices}</a><Link href={fr ? "/fr/dashboard" : "/dashboard"}>{t.backWorkspace}</Link></aside>
      <div className="desk-main"><section className="desk-welcome" id="overview"><div><p className="eyebrow"><span className="pulse-dot" />{t.workspace.toUpperCase()}</p><h1>{t.title}</h1><p>{organization?.name} · {t.subtitle}</p></div><span className="workspace-role">{currency} · {membership.role}</span></section>
        <div className="desk-metrics"><article><span>{t.revenue}</span><strong>{money(totalPaid, currency, locale)}</strong></article><article><span>{t.outstanding}</span><strong>{money(outstanding, currency, locale)}</strong></article><article><span>{t.invoiceCount}</span><strong>{Number(summary.invoice_count ?? 0)}</strong></article><article><span>{t.customers}</span><strong>{Number(summary.customer_count ?? 0)}</strong></article></div>

        <section className="desk-panel" id="quotes"><div className="desk-panel-heading"><div><p className="eyebrow">{t.quotes.toUpperCase()}</p><h2>{t.quotes}</h2></div><span>{quotes.length} / 50</span></div>
          <p className="desk-note">{t.quotesIntro}</p>
          {canManage && customers.length > 0 && catalog.length > 0 && <details className="desk-create"><summary>{t.newQuote}</summary><QuoteForm organizationId={membership.organization_id} customers={customers.map(customer => ({ id: customer.id, name: customer.name }))} items={catalog} currency={currency} locale={locale} /></details>}
          {customers.length === 0 && <p className="desk-note">{t.noCustomers}</p>}{catalog.length === 0 && <p className="desk-note">{t.noItems}</p>}
          <div className="desk-invoice-list">{quotes.map(quote => {
            const customer = customerMap.get(quote.customer_id);
            const expired = quote.status === "sent" && Boolean(quote.valid_until && quote.valid_until < new Date().toISOString().slice(0, 10));
            const effectiveStatus = expired ? "expired" : quote.status;
            const mailSubject = encodeURIComponent(`${t.quote} ${quote.quote_number} · ${organization?.name || "CYFER"}`);
            const mailBody = encodeURIComponent(`${fr ? "Bonjour" : "Hello"} ${customer?.name || ""},\n\n${fr ? `Veuillez trouver ci-joint le devis ${quote.quote_number} d’un montant de ${money(quote.total_minor, quote.currency, locale)}.` : `Please find attached quote ${quote.quote_number} for ${money(quote.total_minor, quote.currency, locale)}.`}\n${fr ? "Merci." : "Thank you."}`);
            const quoteActions = canManage && quote.status === "draft"
              ? <QuoteStatusForm organizationId={membership.organization_id} quoteId={quote.id} status="sent" label={t.markSent} locale={locale} />
              : canManage && quote.status === "sent" && !expired
                ? <><QuoteStatusForm organizationId={membership.organization_id} quoteId={quote.id} status="accepted" label={t.recordAccepted} locale={locale} /><QuoteStatusForm organizationId={membership.organization_id} quoteId={quote.id} status="rejected" label={t.rejectQuote} locale={locale} /></>
                : canManage && expired
                  ? <QuoteStatusForm organizationId={membership.organization_id} quoteId={quote.id} status="expired" label={t.expireQuote} locale={locale} />
                  : null;
            return <article className="desk-invoice-card invoice-print-card" data-print-document={quote.id} key={quote.id}>
              <div className="desk-invoice-top"><div><p className="eyebrow">{t.quote.toUpperCase()} · {organization?.name}</p><h3>{quote.quote_number}</h3></div><span className={`admin-status status-${effectiveStatus}`}>{quoteStatusName(effectiveStatus, t)}</span></div>
              <div className="desk-invoice-meta"><div><span>{t.customer}</span><strong>{customer?.name ?? "—"}</strong>{customer?.email && <small>{customer.email}</small>}{customer?.address && <small>{customer.address}</small>}</div><div><span>{t.date}</span><strong>{formatDate(quote.issued_on)}</strong><small>{t.validUntil}: {formatDate(quote.valid_until)}</small></div></div>
              {(linesByQuote.get(quote.id) ?? []).map(line => <div className="desk-line-item desk-item-detail" key={line.id}><span>{line.description}<small>{line.quantity} × {money(line.unit_price_minor, quote.currency, locale)}{Number(line.tax_rate) > 0 ? ` · ${line.tax_rate}%` : ""}</small></span><strong>{money(Math.round(Number(line.unit_price_minor) * Number(line.quantity)), quote.currency, locale)}</strong></div>)}
              <div className="desk-line-item"><span>{fr ? "Sous-total" : "Subtotal"}</span><strong>{money(quote.subtotal_minor, quote.currency, locale)}</strong></div><div className="desk-line-item"><span>{fr ? "Taxe" : "Tax"}</span><span>{money(quote.tax_minor, quote.currency, locale)}</span></div><div className="desk-invoice-total"><span>{t.total}</span><strong>{money(quote.total_minor, quote.currency, locale)}</strong></div>
              {quote.notes && <p className="desk-invoice-notes">{quote.notes}</p>}
              <div className="desk-invoice-footer"><span>{t.status}: {quoteStatusName(effectiveStatus, t)}</span>{customer?.email && quote.status !== "converted" && <a className="desk-reminder" href={`mailto:${encodeURIComponent(customer.email)}?subject=${mailSubject}&body=${mailBody}`}>{t.prepareQuoteEmail}</a>}<PrintBusinessDocumentButton locale={locale} label={t.print} /></div>
              {quoteActions && <div className="desk-quote-actions">{quoteActions}</div>}
              {canManage && quote.status === "accepted" && <div className="desk-quote-actions"><ConvertQuoteForm organizationId={membership.organization_id} quoteId={quote.id} locale={locale} /></div>}
            </article>;
          })}{!quotes.length && <p className="desk-note">{t.noQuotes}</p>}</div>
        </section>

        <section className="desk-panel" id="invoices"><div className="desk-panel-heading"><div><p className="eyebrow">{t.invoices.toUpperCase()}</p><h2>{t.invoices}</h2></div><span>{invoices.length} / 50</span></div>
          {canManage && customers.length > 0 && catalog.length > 0 && <details className="desk-create"><summary>{t.newInvoice}</summary><InvoiceForm organizationId={membership.organization_id} customers={customers.map(customer => ({ id: customer.id, name: customer.name }))} items={catalog} currency={currency} locale={locale} /></details>}
          {customers.length === 0 && <p className="desk-note">{t.noCustomers}</p>}{catalog.length === 0 && <p className="desk-note">{t.noItems}</p>}
          <div className="desk-invoice-list">{invoices.map(invoice => {
            const customer = customerMap.get(invoice.customer_id);
            const paid = paymentsByInvoice.get(invoice.id) ?? 0;
            const remaining = Math.max(0, Number(invoice.total_minor) - paid);
            const effectiveStatus = invoice.due_on && invoice.due_on < new Date().toISOString().slice(0, 10) && remaining > 0 && (invoice.status === "issued" || invoice.status === "partially_paid") ? "overdue" : invoice.status;
            const reminderSubject = encodeURIComponent(`${t.invoice} ${invoice.invoice_number} · CYFER`);
            const reminderBody = encodeURIComponent(`${fr ? "Bonjour" : "Hello"} ${customer?.name || ""},\n\n${fr ? "Rappel de paiement pour la facture" : "Payment reminder for invoice"} ${invoice.invoice_number}: ${money(remaining, invoice.currency, locale)}.\n${fr ? "Merci." : "Thank you."}`);
            return <article className="desk-invoice-card invoice-print-card" data-print-document={invoice.id} key={invoice.id}>
              <div className="desk-invoice-top"><div><p className="eyebrow">{t.invoice.toUpperCase()}</p><h3>{invoice.invoice_number}</h3></div><span className={`admin-status status-${effectiveStatus}`}>{statusName(effectiveStatus, t)}</span></div>
              <div className="desk-invoice-meta"><div><span>{t.customer}</span><strong>{customer?.name ?? "—"}</strong>{customer?.email && <small>{customer.email}</small>}{customer?.address && <small>{customer.address}</small>}</div><div><span>{t.date}</span><strong>{formatDate(invoice.issued_on)}</strong><small>{t.due}: {formatDate(invoice.due_on)}</small></div></div>
              {(linesByInvoice.get(invoice.id) ?? []).map(line => <div className="desk-line-item desk-item-detail" key={line.id}><span>{line.description}<small>{line.quantity} × {money(line.unit_price_minor, invoice.currency, locale)}{Number(line.tax_rate) > 0 ? ` · ${line.tax_rate}%` : ""}</small></span><strong>{money(Math.round(Number(line.unit_price_minor) * Number(line.quantity)), invoice.currency, locale)}</strong></div>)}
              <div className="desk-line-item"><span>{fr ? "Sous-total" : "Subtotal"}</span><strong>{money(invoice.subtotal_minor, invoice.currency, locale)}</strong></div><div className="desk-line-item"><span>{fr ? "Taxe" : "Tax"}</span><span>{money(invoice.tax_minor, invoice.currency, locale)}</span></div><div className="desk-invoice-total"><span>{t.total}</span><strong>{money(invoice.total_minor, invoice.currency, locale)}</strong></div>
              {invoice.notes && <p className="desk-invoice-notes">{invoice.notes}</p>}
              <div className="desk-invoice-footer"><span>{t.amountReceived}: {money(paid, invoice.currency, locale)} · {t.remaining}: {money(remaining, invoice.currency, locale)}</span><PrintBusinessDocumentButton locale={locale} label={t.print} /></div>
              {canManage && remaining > 0 && <div className="desk-invoice-actions"><InvoicePaymentForm organizationId={membership.organization_id} invoiceId={invoice.id} currency={invoice.currency} outstandingMinor={remaining} locale={locale} />{customer?.email && <a className="desk-reminder" href={`mailto:${encodeURIComponent(customer.email)}?subject=${reminderSubject}&body=${reminderBody}`}>{t.reminder}</a>}</div>}
            </article>;
          })}{!invoices.length && <p className="desk-note">{t.noInvoices}</p>}</div>
          <p className="desk-note">{t.quoteNote}</p>
        </section>

        <div className="desk-two-column"><section className="desk-panel" id="customers"><div className="desk-panel-heading"><div><p className="eyebrow">{t.customers.toUpperCase()}</p><h2>{t.customers}</h2></div><span>{customers.length}</span></div>{canManage && <details className="desk-create"><summary>{t.newCustomer}</summary><CustomerForm organizationId={membership.organization_id} locale={locale} /></details>}<div className="desk-record-list">{customers.map(customer => {
          const history = getBusinessCustomerHistory(customer.id, quotes, invoices, payments);
          return <article className="desk-customer-record" key={customer.id}>
            <div><strong>{customer.name}</strong><small>{customer.email || customer.phone || "—"}</small></div>
            <span>{invoices.filter(invoice => invoice.customer_id === customer.id).length} {t.invoices.toLowerCase()}</span>
            <details className="desk-customer-history"><summary>{t.historyTitle} · {history.length}</summary>
              {history.length ? <ul className="desk-customer-history-list">{history.map(entry => <li key={entry.id}>
                <span><strong>{entry.kind === "quote" ? t.quote : entry.kind === "invoice" ? t.invoice : t.paymentEntry} · {entry.reference}</strong>
                  <small>{formatDate(entry.date.slice(0, 10))} · {entry.kind === "payment" ? (entry.method === "mobile_money" ? t.mobileMoney : entry.method) : entry.kind === "quote" ? quoteStatusName(entry.status ?? "", t) : statusName(entry.status ?? "", t)}</small></span>
                <b>{money(entry.amount_minor, entry.currency, locale)}</b>
              </li>)}</ul> : <p className="desk-note">{t.noHistory}</p>}
            </details>
          </article>;
        })}{!customers.length && <p className="desk-note">{t.noCustomersYet}</p>}</div></section>
          <section className="desk-panel" id="catalog"><div className="desk-panel-heading"><div><p className="eyebrow">{t.catalog.toUpperCase()}</p><h2>{t.catalog}</h2></div><span>{catalog.length}</span></div>{canManage && <details className="desk-create"><summary>{t.newCatalog}</summary><CatalogItemForm organizationId={membership.organization_id} currency={currency} locale={locale} /></details>}<div className="desk-record-list">{catalog.map(item => <article key={item.id}><div><strong>{item.name}</strong><small>{item.kind === "service" ? t.service : t.product}</small></div><span>{t.unitPrice}: {money(item.unit_price_minor, item.currency, locale)}</span></article>)}{!catalog.length && <p className="desk-note">{t.noItemsYet}</p>}</div></section></div>

        <section className="desk-panel"><div className="desk-panel-heading"><div><p className="eyebrow">{t.paymentHistory.toUpperCase()}</p><h2>{t.paymentHistory}</h2></div></div><div className="desk-table-wrap"><table className="desk-table"><thead><tr><th>{t.invoice}</th><th>{t.amountReceived}</th><th>{t.type}</th><th>{t.date}</th></tr></thead><tbody>{payments.slice(0, 20).map(payment => <tr key={payment.id}><td>{invoices.find(invoice => invoice.id === payment.invoice_id)?.invoice_number ?? "—"}</td><td>{money(payment.amount_minor, payment.currency, locale)}</td><td>{payment.method === "mobile_money" ? t.mobileMoney : payment.method}</td><td>{formatDate(payment.paid_at.slice(0, 10))}</td></tr>)}{!payments.length && <tr><td colSpan={4}>{t.zeroRevenue}</td></tr>}</tbody></table></div></section>
      </div>
    </div>
  </main>;
}
