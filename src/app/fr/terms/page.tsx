import type { Metadata } from "next";
import { CorporatePageContent } from "@/components/corporate-page-content";

export const metadata: Metadata = {
  title: "Conditions d’utilisation",
  description: "Projet de conditions CYFER ; une vérification juridique et métier est requise avant lancement.",
};

export default function Page() {
  return <CorporatePageContent page="terms" locale="fr" />;
}
