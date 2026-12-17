import { z } from "zod";

const uuid = z.string().uuid();
const slug = z.string().trim().toLowerCase().min(3).max(50).regex(/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])$/);

export const bookingProfileSchema = z.object({
  organizationId: uuid,
  slug,
  timezone: z.string().trim().min(1).max(80).refine(isSupportedTimezone),
  currency: z.enum(["XAF", "EUR", "USD"]),
});

export const bookingServiceSchema = z.object({
  organizationId: uuid,
  serviceId: uuid.optional(),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(500),
  durationMinutes: z.number().int().min(15).max(480).multipleOf(15),
  priceMinor: z.number().int().min(0).max(9_000_000_000_000),
  currency: z.enum(["XAF", "EUR", "USD"]),
  active: z.boolean(),
});

export const availabilityRulesSchema = z.object({
  organizationId: uuid,
  rules: z.array(z.object({
    weekday: z.number().int().min(0).max(6),
    startsLocal: z.string().regex(/^(?:[01]\d|2[0-3]):(?:00|15|30|45)$/),
    endsLocal: z.string().regex(/^(?:[01]\d|2[0-3]):(?:00|15|30|45)$/),
  })).max(7).refine(rules => new Set(rules.map(rule => rule.weekday)).size === rules.length)
    .refine(rules => rules.every(rule => rule.endsLocal > rule.startsLocal)),
});

export const publicBookingSchema = z.object({
  serviceId: uuid,
  startsAt: z.string().datetime({ offset: true }),
  name: z.string().trim().min(2).max(160),
  email: z.string().trim().email().max(254),
  phone: z.string().trim().max(50).default(""),
  note: z.string().trim().max(1000).default(""),
  locale: z.enum(["en", "fr"]).default("en"),
  website: z.string().max(0).optional().default(""),
  consent: z.literal(true),
});

export const publicBookingManageSchema = z.object({
  token: z.string().regex(/^[a-f0-9]{64}$/),
  action: z.enum(["cancel", "reschedule"]),
  startsAt: z.string().datetime({ offset: true }).optional(),
}).refine(value => value.action === "cancel" || Boolean(value.startsAt));

export function isSupportedTimezone(value: string) {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value }).format(0);
    return true;
  } catch {
    return false;
  }
}

export function parseBookingDate(value: string | null) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : null;
}

export function parsePublicBooking(value: unknown) {
  return publicBookingSchema.safeParse(value);
}
