import type { Metadata } from "next";
import { CorporatePageContent } from "@/components/corporate-page-content";

export const metadata: Metadata = {
  title: "Produits SaaS CYFER",
  description: "Découvrez cinq produits SaaS ciblés avec un compte CYFER.",
};

export default function Page() {
  return <CorporatePageContent page="products" locale="fr" />;
}
