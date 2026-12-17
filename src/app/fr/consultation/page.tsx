import type { Metadata } from "next";
import { CorporatePageContent } from "@/components/corporate-page-content";

export const metadata: Metadata = {
  title: "Prendre rendez-vous",
  description: "Demandez une consultation CYFER ; l’horaire sera confirmé ensuite.",
};

export default function Page() {
  return <CorporatePageContent page="consultation" locale="fr" />;
}
