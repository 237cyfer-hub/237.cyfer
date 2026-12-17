import { z } from "zod";

const uuid = z.string().uuid();
const dateOnly = z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]).default("").refine(value => {
  if (!value) return true;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
});

export const customerSchema = z.object({
  organizationId: uuid,
  name: z.string().trim().min(2).max(160),
  email: z.union([z.literal(""), z.string().trim().email().max(254)]).default(""),
  phone: z.string().trim().max(40).default(""),
  address: z.string().trim().max(300).default(""),
  notes: z.string().trim().max(1500).default(""),
});

export const catalogSchema = z.object({
  organizationId: uuid,
  name: z.string().trim().min(2).max(160),
  kind: z.enum(["product", "service"]),
  description: z.string().trim().max(1000).default(""),
  amountMajor: z.coerce.number().finite().min(0).max(1_000_000_000),
});

const businessDocumentLineSchema = z.object({
  catalogItemId: uuid,
  quantity: z.coerce.number().finite().gt(0).max(10000).refine(value => Math.round(value * 100) === value * 100),
  taxRate: z.coerce.number().finite().min(0).max(100).default(0).refine(value => Math.round(value * 1000) === value * 1000),
});

const businessDocumentLinesSchema = z.array(businessDocumentLineSchema).min(1).max(10);

export const invoiceSchema = z.object({
  organizationId: uuid,
  customerId: uuid,
  lines: businessDocumentLinesSchema,
  dueOn: dateOnly,
  notes: z.string().trim().max(2000).default(""),
});

export const quoteSchema = z.object({
  organizationId: uuid,
  customerId: uuid,
  lines: businessDocumentLinesSchema,
  validUntil: dateOnly,
  notes: z.string().trim().max(2000).default(""),
});

export const quoteStatusSchema = z.object({
  organizationId: uuid,
  quoteId: uuid,
  status: z.enum(["sent", "accepted", "rejected", "expired"]),
});

export const quoteConversionSchema = z.object({
  organizationId: uuid,
  quoteId: uuid,
  dueOn: dateOnly,
});

export const invoicePaymentSchema = z.object({
  organizationId: uuid,
  invoiceId: uuid,
  amountMajor: z.coerce.number().finite().gt(0).max(1_000_000_000),
  method: z.enum(["cash", "mobile_money", "bank_transfer", "card", "other"]),
  reference: z.string().trim().max(120).default(""),
});

export function majorToMinor(amountMajor: number, currency: string) {
  if (!Number.isFinite(amountMajor) || amountMajor < 0 || (currency === "XAF" && !Number.isInteger(amountMajor))) return null;
  const amountMinor = Math.round(amountMajor * (currency === "XAF" ? 1 : 100));
  return Number.isSafeInteger(amountMinor) ? amountMinor : null;
}
