import type { Metadata } from "next";
import { CorporatePageContent } from "@/components/corporate-page-content";

export const metadata: Metadata = {
  title: "Solutions d’intelligence artificielle",
  description: "Découvrez des assistants IA et outils marketing bilingues pour votre activité.",
};

export default function Page() {
  return <CorporatePageContent page="solutions-ai" locale="fr" />;
}
