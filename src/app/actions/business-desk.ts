"use server";

import { revalidatePath } from "next/cache";
import { catalogSchema, customerSchema, invoicePaymentSchema, invoiceSchema, majorToMinor, quoteConversionSchema, quoteSchema, quoteStatusSchema } from "@/lib/business-desk-validation";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type BusinessDeskActionState = { message?: string; success?: boolean };

function isFrench(formData: FormData) { return formData.get("locale") === "fr"; }

function submittedLines(formData: FormData) {
  const catalogItemIds = formData.getAll("catalogItemId");
  const quantities = formData.getAll("quantity");
  const taxRates = formData.getAll("taxRate");
  if (catalogItemIds.length < 1 || catalogItemIds.length > 10 || catalogItemIds.length !== quantities.length || quantities.length !== taxRates.length) return null;
  return catalogItemIds.map((catalogItemId, index) => ({ catalogItemId, quantity: quantities[index], taxRate: taxRates[index] }));
}

async function getBusinessDeskContext(organizationId: string, requireManager = false) {
  if (!getSupabaseConfig()) return null;
  const supabase = await createSupabaseServerClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (claimsError || typeof userId !== "string") return null;
  const { data: membership, error: memberError } = await supabase.from("organization_members")
    .select("organization_id, role")
    .eq("organization_id", organizationId)
    .eq("user_id", userId)
    .maybeSingle();
  if (memberError || !membership || (requireManager && membership.role === "member")) return null;
  const { data: allowed, error: accessError } = await supabase.rpc("has_product_access", {
    p_organization_id: organizationId,
    p_product_id: "business-desk",
  });
  if (accessError || allowed !== true) return null;
  return { supabase, userId, membership };
}

export async function createBusinessCustomerAction(_previous: BusinessDeskActionState | undefined, formData: FormData): Promise<BusinessDeskActionState> {
  const fr = isFrench(formData);
  const parsed = customerSchema.safeParse({
    organizationId: formData.get("organizationId"), name: formData.get("name"), email: formData.get("email"),
    phone: formData.get("phone"), address: formData.get("address"), notes: formData.get("notes"),
  });
  if (!parsed.success) return { message: fr ? "Vérifiez les informations du client." : "Check the customer details." };
  const context = await getBusinessDeskContext(parsed.data.organizationId);
  if (!context) return { message: fr ? "Un forfait Business Desk actif est requis." : "An active Business Desk plan is required." };
  const { error } = await context.supabase.from("business_customers").insert({
    organization_id: parsed.data.organizationId,
    name: parsed.data.name,
    email: parsed.data.email || null,
    phone: parsed.data.phone || null,
    address: parsed.data.address || null,
    notes: parsed.data.notes,
  });
  if (error) {
    console.error("business_desk_customer_create_failed", { code: error.code });
    return { message: fr ? "Impossible d’enregistrer ce client." : "Could not save this customer." };
  }
  revalidatePath(fr ? "/fr/business-desk/app" : "/business-desk/app");
  return { message: fr ? "Client enregistré." : "Customer saved.", success: true };
}

export async function createBusinessCatalogItemAction(_previous: BusinessDeskActionState | undefined, formData: FormData): Promise<BusinessDeskActionState> {
  const fr = isFrench(formData);
  const parsed = catalogSchema.safeParse({
    organizationId: formData.get("organizationId"), name: formData.get("name"), kind: formData.get("kind"),
    description: formData.get("description"), amountMajor: formData.get("amountMajor"),
  });
  if (!parsed.success) return { message: fr ? "Vérifiez le service et son prix." : "Check the item and price." };
  const context = await getBusinessDeskContext(parsed.data.organizationId);
  if (!context) return { message: fr ? "Un forfait Business Desk actif est requis." : "An active Business Desk plan is required." };
  const { data: organization, error: orgError } = await context.supabase.from("organizations").select("default_currency").eq("id", parsed.data.organizationId).maybeSingle();
  if (orgError || !organization) return { message: fr ? "Espace introuvable." : "Workspace not found." };
  const currency = organization.default_currency;
  if (currency === "XAF" && !Number.isInteger(parsed.data.amountMajor)) return { message: fr ? "Le prix XAF doit être un nombre entier." : "XAF prices must be whole numbers." };
  const amountMinor = majorToMinor(parsed.data.amountMajor, currency);
  if (amountMinor === null) return { message: fr ? "Ce prix est trop élevé ou invalide." : "That price is too large or invalid." };
  const { error } = await context.supabase.from("catalog_items").insert({
    organization_id: parsed.data.organizationId,
    kind: parsed.data.kind,
    name: parsed.data.name,
    description: parsed.data.description,
    unit_price_minor: amountMinor,
    currency,
  });
  if (error) {
    console.error("business_desk_catalog_create_failed", { code: error.code });
    return { message: fr ? "Impossible d’enregistrer cet élément." : "Could not save this item." };
  }
  revalidatePath(fr ? "/fr/business-desk/app" : "/business-desk/app");
  return { message: fr ? "Élément du catalogue enregistré." : "Catalog item saved.", success: true };
}

export async function createBusinessInvoiceAction(_previous: BusinessDeskActionState | undefined, formData: FormData): Promise<BusinessDeskActionState> {
  const fr = isFrench(formData);
  const parsed = invoiceSchema.safeParse({
    organizationId: formData.get("organizationId"), customerId: formData.get("customerId"),
    lines: submittedLines(formData), dueOn: formData.get("dueOn"), notes: formData.get("notes"),
  });
  if (!parsed.success) return { message: fr ? "Vérifiez le client, l’élément et les montants." : "Check the customer, item and amounts." };
  const context = await getBusinessDeskContext(parsed.data.organizationId, true);
  if (!context) return { message: fr ? "Un accès administrateur Business Desk est requis." : "Business Desk administrator access is required." };
  const { data: organization, error: orgError } = await context.supabase.from("organizations").select("default_currency").eq("id", parsed.data.organizationId).maybeSingle();
  if (orgError || !organization) return { message: fr ? "Espace introuvable." : "Workspace not found." };
  const { error } = await context.supabase.rpc("create_business_invoice", {
    p_organization_id: parsed.data.organizationId,
    p_customer_id: parsed.data.customerId,
    p_currency: organization.default_currency,
    p_lines: parsed.data.lines.map(line => ({ catalog_item_id: line.catalogItemId, quantity: line.quantity, tax_rate: line.taxRate })),
    p_due_on: parsed.data.dueOn || null,
    p_notes: parsed.data.notes,
  });
  if (error) {
    console.error("business_desk_invoice_create_failed", { code: error.code });
    return { message: fr ? "Impossible de créer cette facture. Vérifiez les données du catalogue." : "Could not create this invoice. Check the catalog details." };
  }
  revalidatePath(fr ? "/fr/business-desk/app" : "/business-desk/app");
  return { message: fr ? "Facture créée et enregistrée." : "Invoice created and saved.", success: true };
}

export async function createBusinessQuoteAction(_previous: BusinessDeskActionState | undefined, formData: FormData): Promise<BusinessDeskActionState> {
  const fr = isFrench(formData);
  const parsed = quoteSchema.safeParse({
    organizationId: formData.get("organizationId"), customerId: formData.get("customerId"),
    lines: submittedLines(formData), validUntil: formData.get("validUntil"), notes: formData.get("notes"),
  });
  if (!parsed.success) return { message: fr ? "Vérifiez le client, les éléments et la date de validité." : "Check the customer, line items and validity date." };
  const context = await getBusinessDeskContext(parsed.data.organizationId, true);
  if (!context) return { message: fr ? "Un accès administrateur Business Desk est requis." : "Business Desk administrator access is required." };
  const { data: organization, error: orgError } = await context.supabase.from("organizations").select("default_currency").eq("id", parsed.data.organizationId).maybeSingle();
  if (orgError || !organization) return { message: fr ? "Espace introuvable." : "Workspace not found." };
  const { error } = await context.supabase.rpc("create_business_quote", {
    p_organization_id: parsed.data.organizationId,
    p_customer_id: parsed.data.customerId,
    p_currency: organization.default_currency,
    p_lines: parsed.data.lines.map(line => ({ catalog_item_id: line.catalogItemId, quantity: line.quantity, tax_rate: line.taxRate })),
    p_valid_until: parsed.data.validUntil || null,
    p_notes: parsed.data.notes,
  });
  if (error) {
    console.error("business_desk_quote_create_failed", { code: error.code });
    return { message: fr ? "Impossible de créer ce devis. Vérifiez le catalogue et la date." : "Could not create this quote. Check the catalog and date." };
  }
  revalidatePath(fr ? "/fr/business-desk/app" : "/business-desk/app");
  return { message: fr ? "Devis créé en brouillon." : "Quote created as a draft.", success: true };
}

export async function updateBusinessQuoteStatusAction(_previous: BusinessDeskActionState | undefined, formData: FormData): Promise<BusinessDeskActionState> {
  const fr = isFrench(formData);
  const parsed = quoteStatusSchema.safeParse({
    organizationId: formData.get("organizationId"), quoteId: formData.get("quoteId"), status: formData.get("status"),
  });
  if (!parsed.success) return { message: fr ? "État de devis invalide." : "Invalid quote status." };
  const context = await getBusinessDeskContext(parsed.data.organizationId, true);
  if (!context) return { message: fr ? "Un accès administrateur Business Desk est requis." : "Business Desk administrator access is required." };
  const { error } = await context.supabase.rpc("update_business_quote_status", {
    p_organization_id: parsed.data.organizationId, p_quote_id: parsed.data.quoteId, p_status: parsed.data.status,
  });
  if (error) {
    console.error("business_desk_quote_status_failed", { code: error.code });
    return { message: fr ? "Impossible de modifier l’état de ce devis." : "Could not change this quote status." };
  }
  revalidatePath(fr ? "/fr/business-desk/app" : "/business-desk/app");
  return { message: fr ? "État du devis mis à jour." : "Quote status updated.", success: true };
}

export async function convertBusinessQuoteAction(_previous: BusinessDeskActionState | undefined, formData: FormData): Promise<BusinessDeskActionState> {
  const fr = isFrench(formData);
  const parsed = quoteConversionSchema.safeParse({
    organizationId: formData.get("organizationId"), quoteId: formData.get("quoteId"), dueOn: formData.get("dueOn"),
  });
  if (!parsed.success) return { message: fr ? "Vérifiez la date d’échéance." : "Check the invoice due date." };
  const context = await getBusinessDeskContext(parsed.data.organizationId, true);
  if (!context) return { message: fr ? "Un accès administrateur Business Desk est requis." : "Business Desk administrator access is required." };
  const { error } = await context.supabase.rpc("convert_accepted_business_quote", {
    p_organization_id: parsed.data.organizationId, p_quote_id: parsed.data.quoteId, p_due_on: parsed.data.dueOn || null,
  });
  if (error) {
    console.error("business_desk_quote_conversion_failed", { code: error.code });
    return { message: fr ? "Seul un devis accepté et encore valide peut devenir une facture." : "Only an accepted, unexpired quote can become an invoice." };
  }
  revalidatePath(fr ? "/fr/business-desk/app" : "/business-desk/app");
  return { message: fr ? "Facture créée à partir du devis accepté." : "Invoice created from the accepted quote.", success: true };
}

export async function recordBusinessInvoicePaymentAction(_previous: BusinessDeskActionState | undefined, formData: FormData): Promise<BusinessDeskActionState> {
  const fr = isFrench(formData);
  const parsed = invoicePaymentSchema.safeParse({
    organizationId: formData.get("organizationId"), invoiceId: formData.get("invoiceId"),
    amountMajor: formData.get("amountMajor"), method: formData.get("method"), reference: formData.get("reference"),
  });
  if (!parsed.success) return { message: fr ? "Vérifiez le montant et le mode de paiement." : "Check the amount and payment method." };
  const context = await getBusinessDeskContext(parsed.data.organizationId, true);
  if (!context) return { message: fr ? "Un accès administrateur Business Desk est requis." : "Business Desk administrator access is required." };
  const { data: invoice, error: invoiceError } = await context.supabase.from("invoices")
    .select("id, currency")
    .eq("id", parsed.data.invoiceId)
    .eq("organization_id", parsed.data.organizationId)
    .maybeSingle();
  if (invoiceError || !invoice) return { message: fr ? "Facture introuvable." : "Invoice not found." };
  const amountMinor = majorToMinor(parsed.data.amountMajor, invoice.currency);
  if (amountMinor === null) return { message: fr ? "Le montant est trop élevé ou invalide." : "That amount is too large or invalid." };
  const { error } = await context.supabase.rpc("record_invoice_payment", {
    p_organization_id: parsed.data.organizationId,
    p_invoice_id: parsed.data.invoiceId,
    p_amount_minor: amountMinor,
    p_method: parsed.data.method,
    p_reference: parsed.data.reference,
  });
  if (error) {
    console.error("business_desk_payment_record_failed", { code: error.code });
    return { message: fr ? "Impossible d’enregistrer ce paiement. Vérifiez le solde restant." : "Could not record this payment. Check the remaining balance." };
  }
  revalidatePath(fr ? "/fr/business-desk/app" : "/business-desk/app");
  return { message: fr ? "Paiement enregistré." : "Payment recorded.", success: true };
}
