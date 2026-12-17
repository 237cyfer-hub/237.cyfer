import { sendTransactionalEmail } from "@/lib/email/send";

export const sendBookingEmail = sendTransactionalEmail;

export function formatBookingDate(value: string, locale: "en" | "fr", timezone: string) {
  return new Intl.DateTimeFormat(locale === "fr" ? "fr-FR" : "en-US", { dateStyle: "medium", timeStyle: "short", timeZone: timezone }).format(new Date(value));
}
