import type { Metadata } from "next";
import { CorporatePageContent } from "@/components/corporate-page-content";

export const metadata: Metadata = {
  title: "Contacter CYFER",
  description: "Contactez CYFER au sujet des produits, de l’automatisation et de votre activité.",
};

export default function Page() {
  return <CorporatePageContent page="contact" locale="fr" />;
}
