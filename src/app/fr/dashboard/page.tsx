import { WorkspaceDashboard } from "@/components/workspace-dashboard";
export const dynamic = "force-dynamic";
export const metadata = { title: "Espace client" };
type SearchParams = Promise<{ cadence?: string | string[] }>;
export default async function FrenchDashboardPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const raw = Array.isArray(params.cadence) ? params.cadence[0] : params.cadence;
  const cadence = raw === "quarterly" || raw === "annual" ? raw : "monthly";
  return <WorkspaceDashboard locale="fr" cadence={cadence} />;
}
