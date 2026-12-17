export type RenewalReminder = {
  organization_name: string;
  product_name: string;
  plan_tier: string;
  period_ends_at: string;
  locale: string;
};

export function buildRenewalReminderEmail(reminder: RenewalReminder, dashboardUrl: string) {
  const locale = reminder.locale === "fr" ? "fr" : "en";
  const periodEnd = new Date(reminder.period_ends_at);
  if (!Number.isFinite(periodEnd.getTime())) throw new Error("Invalid subscription period end");
  const date = new Intl.DateTimeFormat(locale === "fr" ? "fr-FR" : "en-US", { dateStyle: "long", timeZone: "UTC" }).format(periodEnd);
  return locale === "fr" ? {
    subject: `CYFER · renouvellement à venir pour ${reminder.product_name}`,
    text: [
      `Bonjour ${reminder.organization_name},`, "",
      `Votre accès à ${reminder.product_name} (${reminder.plan_tier}) est payé jusqu’au ${date}.`,
      "CYFER n’effectue pas de prélèvement automatique Mobile Money. Pour garder l’accès, ouvrez votre espace et payez votre renouvellement avant cette date.",
      "Si vous avez déjà renouvelé ou programmé une résiliation, vous pouvez ignorer ce message.", "",
      `Espace CYFER : ${dashboardUrl}`,
    ].join("\n"),
  } : {
    subject: `CYFER · upcoming renewal for ${reminder.product_name}`,
    text: [
      `Hello ${reminder.organization_name},`, "",
      `Your ${reminder.product_name} (${reminder.plan_tier}) access is paid through ${date}.`,
      "CYFER does not automatically charge Mobile Money. To keep access, open your workspace and pay the renewal before that date.",
      "If you have already renewed or scheduled cancellation, you can ignore this message.", "",
      `CYFER workspace: ${dashboardUrl}`,
    ].join("\n"),
  };
}
