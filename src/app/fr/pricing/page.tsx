import type { Metadata } from "next";
import { CorporatePageContent } from "@/components/corporate-page-content";

export const metadata: Metadata = {
  title: "Tarifs",
  description: "Consultez les offres CYFER configurables et les tarifs mensuels XAF à partir de.",
};

export default function Page() {
  return <CorporatePageContent page="pricing" locale="fr" />;
}
