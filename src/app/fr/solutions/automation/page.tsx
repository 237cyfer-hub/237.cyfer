import type { Metadata } from "next";
import { CorporatePageContent } from "@/components/corporate-page-content";

export const metadata: Metadata = {
  title: "Solutions d’automatisation",
  description: "Reliez les tâches métier répétitives avec des flux enregistrés et mesurables.",
};

export default function Page() {
  return <CorporatePageContent page="solutions-automation" locale="fr" />;
}
