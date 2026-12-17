"use client";

import { useActionState, useState } from "react";
import {
  createBusinessCatalogItemAction,
  createBusinessCustomerAction,
  createBusinessInvoiceAction,
  createBusinessQuoteAction,
  convertBusinessQuoteAction,
  recordBusinessInvoicePaymentAction,
  updateBusinessQuoteStatusAction,
  type BusinessDeskActionState,
} from "@/app/actions/business-desk";

type Locale = "en" | "fr";

function Status({ state }: { state: BusinessDeskActionState | undefined }) {
  if (!state?.message) return null;
  return <p className={state.success ? "desk-success" : "desk-error"} role="status">{state.message}</p>;
}

export function CustomerForm({ organizationId, locale = "en" }: { organizationId: string; locale?: Locale }) {
  const [state, action, pending] = useActionState(createBusinessCustomerAction, undefined);
  const fr = locale === "fr";
  return <form action={action} className="desk-form">
    <input type="hidden" name="organizationId" value={organizationId} /><input type="hidden" name="locale" value={locale} />
    <label>{fr ? "Nom du client" : "Customer name"}<input name="name" required minLength={2} maxLength={160} /></label>
    <label>{fr ? "E-mail" : "Email"}<input name="email" type="email" maxLength={254} /></label>
    <label>{fr ? "Téléphone / WhatsApp" : "Phone / WhatsApp"}<input name="phone" maxLength={40} /></label>
    <label>{fr ? "Adresse" : "Address"}<input name="address" maxLength={300} /></label>
    <label className="desk-form-wide">{fr ? "Notes" : "Notes"}<textarea name="notes" rows={2} maxLength={1500} /></label>
    <button className="button button-small button-primary" disabled={pending}>{pending ? (fr ? "Enregistrement…" : "Saving…") : (fr ? "Ajouter le client" : "Add customer")}</button>
    <Status state={state} />
  </form>;
}

export function CatalogItemForm({ organizationId, currency = "XAF", locale = "en" }: { organizationId: string; currency?: string; locale?: Locale }) {
  const [state, action, pending] = useActionState(createBusinessCatalogItemAction, undefined);
  const fr = locale === "fr";
  return <form action={action} className="desk-form">
    <input type="hidden" name="organizationId" value={organizationId} /><input type="hidden" name="locale" value={locale} />
    <label>{fr ? "Nom" : "Name"}<input name="name" required minLength={2} maxLength={160} /></label>
    <label>{fr ? "Type" : "Type"}<select name="kind"><option value="service">{fr ? "Service" : "Service"}</option><option value="product">{fr ? "Produit" : "Product"}</option></select></label>
    <label>{fr ? `Prix unitaire (${currency})` : `Unit price (${currency})`}<input name="amountMajor" type="number" min="0" max="1000000000" step={currency === "XAF" ? "1" : "0.01"} required /></label>
    <label className="desk-form-wide">{fr ? "Description" : "Description"}<textarea name="description" rows={2} maxLength={1000} /></label>
    <button className="button button-small button-primary" disabled={pending}>{pending ? (fr ? "Enregistrement…" : "Saving…") : (fr ? "Ajouter au catalogue" : "Add to catalog")}</button>
    <Status state={state} />
  </form>;
}

type CustomerOption = { id: string; name: string };
type CatalogOption = { id: string; name: string; unit_price_minor: number | string; currency: string };
type DocumentLine = { catalogItemId: string; quantity: string; taxRate: string };

function DocumentLineEditor({ items, locale, lines, setLines }: {
  items: CatalogOption[];
  locale: Locale;
  lines: DocumentLine[];
  setLines: (lines: DocumentLine[]) => void;
}) {
  const fr = locale === "fr";
  const updateLine = (index: number, key: keyof DocumentLine, value: string) => {
    setLines(lines.map((line, lineIndex) => lineIndex === index ? { ...line, [key]: value } : line));
  };
  return <div className="desk-document-lines">
    {lines.map((line, index) => <div className="desk-document-line" key={index}>
      <label>{fr ? `Élément ${index + 1}` : `Line item ${index + 1}`}<select name="catalogItemId" value={line.catalogItemId} onChange={event => updateLine(index, "catalogItemId", event.target.value)} required>
        <option value="" disabled>{fr ? "Choisir un élément" : "Select an item"}</option>{items.map(item => <option key={item.id} value={item.id}>{item.name} · {formatMoney(item.unit_price_minor, item.currency, locale)}</option>)}
      </select></label>
      <label>{fr ? "Quantité" : "Quantity"}<input name="quantity" type="number" min="0.01" max="10000" step="0.01" value={line.quantity} onChange={event => updateLine(index, "quantity", event.target.value)} required /></label>
      <label>{fr ? "Taxe (%)" : "Tax (%)"}<input name="taxRate" type="number" min="0" max="100" step="0.001" value={line.taxRate} onChange={event => updateLine(index, "taxRate", event.target.value)} /></label>
      {lines.length > 1 && <button className="button button-small button-outline" type="button" onClick={() => setLines(lines.filter((_, lineIndex) => lineIndex !== index))}>{fr ? "Retirer" : "Remove"}</button>}
    </div>)}
    {lines.length < 10 && <button className="button button-small button-outline" type="button" onClick={() => setLines([...lines, { catalogItemId: "", quantity: "1", taxRate: "0" }])}>{fr ? "+ Ajouter une ligne" : "+ Add line item"}</button>}
  </div>;
}

export function InvoiceForm({ organizationId, customers, items, currency, locale = "en" }: {
  organizationId: string;
  customers: CustomerOption[];
  items: CatalogOption[];
  currency: string;
  locale?: Locale;
}) {
  const [state, action, pending] = useActionState(createBusinessInvoiceAction, undefined);
  const [lines, setLines] = useState<DocumentLine[]>([{ catalogItemId: "", quantity: "1", taxRate: "0" }]);
  const fr = locale === "fr";
  return <form action={action} className="desk-form">
    <input type="hidden" name="organizationId" value={organizationId} /><input type="hidden" name="locale" value={locale} />
    <label>{fr ? "Client" : "Customer"}<select name="customerId" required defaultValue=""><option value="" disabled>{fr ? "Choisir un client" : "Select a customer"}</option>{customers.map(customer => <option key={customer.id} value={customer.id}>{customer.name}</option>)}</select></label>
    <div className="desk-form-wide"><DocumentLineEditor items={items} locale={locale} lines={lines} setLines={setLines} /></div>
    <label>{fr ? "Échéance" : "Due date"}<input name="dueOn" type="date" /></label>
    <label className="desk-form-wide">{fr ? "Notes de facture" : "Invoice notes"}<textarea name="notes" rows={2} maxLength={2000} /></label>
    <p className="desk-form-note">{fr ? `Devise de la facture : ${currency}. Jusqu’à 10 lignes; le total est calculé côté serveur.` : `Invoice currency: ${currency}. Up to 10 line items; totals are calculated on the server.`}</p>
    <button className="button button-small button-primary" disabled={pending}>{pending ? (fr ? "Création…" : "Creating…") : (fr ? "Créer la facture" : "Create invoice")}</button>
    <Status state={state} />
  </form>;
}

export function QuoteForm({ organizationId, customers, items, currency, locale = "en" }: {
  organizationId: string;
  customers: CustomerOption[];
  items: CatalogOption[];
  currency: string;
  locale?: Locale;
}) {
  const [state, action, pending] = useActionState(createBusinessQuoteAction, undefined);
  const [lines, setLines] = useState<DocumentLine[]>([{ catalogItemId: "", quantity: "1", taxRate: "0" }]);
  const fr = locale === "fr";
  return <form action={action} className="desk-form">
    <input type="hidden" name="organizationId" value={organizationId} /><input type="hidden" name="locale" value={locale} />
    <label>{fr ? "Client" : "Customer"}<select name="customerId" required defaultValue=""><option value="" disabled>{fr ? "Choisir un client" : "Select a customer"}</option>{customers.map(customer => <option key={customer.id} value={customer.id}>{customer.name}</option>)}</select></label>
    <div className="desk-form-wide"><DocumentLineEditor items={items} locale={locale} lines={lines} setLines={setLines} /></div>
    <label>{fr ? "Valide jusqu’au" : "Valid until"}<input name="validUntil" type="date" /></label>
    <label className="desk-form-wide">{fr ? "Notes du devis" : "Quote notes"}<textarea name="notes" rows={2} maxLength={2000} /></label>
    <p className="desk-form-note">{fr ? `Devise du devis : ${currency}. Le total est calculé côté serveur à partir du catalogue.` : `Quote currency: ${currency}. The server calculates totals from the catalog.`}</p>
    <button className="button button-small button-primary" disabled={pending}>{pending ? (fr ? "Création…" : "Creating…") : (fr ? "Créer le devis" : "Create quote")}</button>
    <Status state={state} />
  </form>;
}

export function QuoteStatusForm({ organizationId, quoteId, status, label, locale = "en" }: {
  organizationId: string;
  quoteId: string;
  status: "sent" | "accepted" | "rejected" | "expired";
  label: string;
  locale?: Locale;
}) {
  const [state, action, pending] = useActionState(updateBusinessQuoteStatusAction, undefined);
  return <form action={action} className="desk-inline-action">
    <input type="hidden" name="organizationId" value={organizationId} /><input type="hidden" name="quoteId" value={quoteId} /><input type="hidden" name="status" value={status} /><input type="hidden" name="locale" value={locale} />
    <button className="button button-small button-outline" disabled={pending}>{pending ? (locale === "fr" ? "Mise à jour…" : "Updating…") : label}</button><Status state={state} />
  </form>;
}

export function ConvertQuoteForm({ organizationId, quoteId, locale = "en" }: { organizationId: string; quoteId: string; locale?: Locale }) {
  const [state, action, pending] = useActionState(convertBusinessQuoteAction, undefined);
  const fr = locale === "fr";
  return <form action={action} className="desk-inline-action">
    <input type="hidden" name="organizationId" value={organizationId} /><input type="hidden" name="quoteId" value={quoteId} /><input type="hidden" name="locale" value={locale} />
    <label>{fr ? "Échéance de facture" : "Invoice due date"}<input name="dueOn" type="date" /></label>
    <button className="button button-small button-primary" disabled={pending}>{pending ? (fr ? "Conversion…" : "Converting…") : (fr ? "Créer une facture" : "Create invoice")}</button><Status state={state} />
  </form>;
}

function formatMoney(amountMinor: number | string, currency: string, locale: Locale) {
  const amount = Number(amountMinor) / (currency === "XAF" ? 1 : 100);
  return new Intl.NumberFormat(locale === "fr" ? "fr-FR" : "en-US", { style: "currency", currency, maximumFractionDigits: currency === "XAF" ? 0 : 2 }).format(amount);
}

export function InvoicePaymentForm({ organizationId, invoiceId, currency, outstandingMinor, locale = "en" }: {
  organizationId: string;
  invoiceId: string;
  currency: string;
  outstandingMinor: number;
  locale?: Locale;
}) {
  const [state, action, pending] = useActionState(recordBusinessInvoicePaymentAction, undefined);
  const fr = locale === "fr";
  const defaultMajor = outstandingMinor / (currency === "XAF" ? 1 : 100);
  return <form action={action} className="desk-payment-form">
    <input type="hidden" name="organizationId" value={organizationId} /><input type="hidden" name="invoiceId" value={invoiceId} /><input type="hidden" name="locale" value={locale} />
    <label>{fr ? `Montant (${currency})` : `Amount (${currency})`}<input name="amountMajor" type="number" min={currency === "XAF" ? "1" : "0.01"} max={defaultMajor} step={currency === "XAF" ? "1" : "0.01"} defaultValue={defaultMajor} required /></label>
    <label>{fr ? "Mode" : "Method"}<select name="method"><option value="mobile_money">Mobile Money</option><option value="cash">{fr ? "Espèces" : "Cash"}</option><option value="bank_transfer">{fr ? "Virement" : "Bank transfer"}</option><option value="card">{fr ? "Carte" : "Card"}</option><option value="other">{fr ? "Autre" : "Other"}</option></select></label>
    <label>{fr ? "Référence (facultatif)" : "Reference (optional)"}<input name="reference" maxLength={120} /></label>
    <button className="button button-small button-outline" disabled={pending}>{pending ? (fr ? "Enregistrement…" : "Saving…") : (fr ? "Enregistrer un paiement" : "Record payment")}</button>
    <Status state={state} />
  </form>;
}

export function PrintBusinessDocumentButton({ locale = "en", label }: { locale?: Locale; label?: string }) {
  return <button type="button" className="button button-small button-outline print-invoice-button" onClick={() => {
    const card = document.activeElement instanceof HTMLElement ? document.activeElement.closest<HTMLElement>("[data-print-document]") : null;
    const target = card || document.querySelector<HTMLElement>("[data-print-document]");
    target?.classList.add("document-selected-to-print");
    document.body.classList.add("printing-business-document");
    window.print();
    window.setTimeout(() => {
      document.body.classList.remove("printing-business-document");
      target?.classList.remove("document-selected-to-print");
    }, 1000);
  }}>{label || (locale === "fr" ? "Exporter en PDF / Imprimer" : "Export PDF / Print")}</button>;
}
