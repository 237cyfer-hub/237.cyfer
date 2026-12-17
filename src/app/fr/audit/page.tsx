import type { Metadata } from "next";
import { CorporatePageContent } from "@/components/corporate-page-content";

export const metadata: Metadata = {
  title: "Audit gratuit d’automatisation",
  description: "Demandez gratuitement un audit d’automatisation à CYFER.",
};

export default function Page() {
  return <CorporatePageContent page="audit" locale="fr" />;
}
