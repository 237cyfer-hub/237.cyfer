import type { Metadata } from "next";
import { CorporatePageContent } from "@/components/corporate-page-content";

export const metadata: Metadata = {
  title: "Ressources",
  description: "Des fiches pratiques pour préparer l’automatisation et l’IA en entreprise.",
};

export default function Page() {
  return <CorporatePageContent page="resources" locale="fr" />;
}
