import type { Metadata } from "next";
import { CorporatePageContent } from "@/components/corporate-page-content";

export const metadata: Metadata = {
  title: "Politique de confidentialité",
  description: "Projet d’informations sur la confidentialité ; précisez les détails réels avant lancement.",
};

export default function Page() {
  return <CorporatePageContent page="privacy" locale="fr" />;
}
