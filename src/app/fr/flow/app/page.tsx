import type { Metadata } from "next";
import { FlowWorkspace } from "@/components/flow-workspace";

export const metadata: Metadata = { title: "Espace CYFER Flow", description: "Créez, exécutez et suivez vos automatisations CYFER Flow." };
export default function Page() { return <FlowWorkspace locale="fr" />; }
