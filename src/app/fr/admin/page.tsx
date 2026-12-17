import { AdminConsole } from "@/components/admin-console";

export const dynamic = "force-dynamic";
export const metadata = { title: "Console d’administration" };

type SearchParams = Promise<{ currency?: string | string[]; cadence?: string | string[] }>;

export default async function FrenchAdminPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const currencyValue = Array.isArray(params.currency) ? params.currency[0] : params.currency;
  const cadenceValue = Array.isArray(params.cadence) ? params.cadence[0] : params.cadence;
  const currency = currencyValue === "EUR" || currencyValue === "USD" ? currencyValue : "XAF";
  const cadence = cadenceValue === "quarterly" || cadenceValue === "annual" ? cadenceValue : "monthly";
  return <AdminConsole locale="fr" currency={currency} cadence={cadence} />;
}
