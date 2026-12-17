import Link from "next/link";
import { redirect } from "next/navigation";
import { PaymentReturnStatus } from "@/components/payment-return-status";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function BillingReturnPage({ searchParams }: { searchParams: Promise<{ reference?: string; trxref?: string; locale?: string }> }) {
  const query = await searchParams;
  const locale = query.locale === "fr" ? "fr" : "en";
  const reference = query.trxref ?? query.reference ?? "";
  const validReference = /^cyfer_[0-9a-f-]{36}$/.test(reference);
  const title = locale === "fr" ? "Vérification du paiement" : "Payment verification";
  const dashboard = locale === "fr" ? "/fr/dashboard" : "/dashboard";
  if (!getSupabaseConfig()) return <main className="auth-page"><section className="auth-card"><h1>{title}</h1><p>{locale === "fr" ? "Le portail de paiement n’est pas encore configuré." : "The payment portal is not configured yet."}</p></section></main>;
  const supabase = await createSupabaseServerClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (typeof claims?.claims?.sub !== "string") redirect(locale === "fr" ? "/fr/login" : "/login");

  return <main className="auth-page"><section className="auth-card"><p className="eyebrow">CYFER / {locale === "fr" ? "FACTURATION" : "BILLING"}</p><h1>{title}</h1>{validReference ? <PaymentReturnStatus reference={reference} locale={locale} /> : <p>{locale === "fr" ? "Aucune référence de paiement valide n’a été reçue." : "No valid payment reference was received."}</p>}<Link className="button button-outline" href={dashboard}>{locale === "fr" ? "Retour à mon espace" : "Return to my workspace"}</Link></section></main>;
}
