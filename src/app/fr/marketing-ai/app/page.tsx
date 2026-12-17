import type { Metadata } from "next";
import { MarketingWorkspace } from "@/components/marketing-workspace";

export const metadata: Metadata = { title: "Espace Marketing AI", description: "Créez et organisez des brouillons marketing bilingues." };
export const dynamic = "force-dynamic";
export default function Page() { return <MarketingWorkspace locale="fr" />; }
