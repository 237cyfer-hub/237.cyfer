import type { Metadata } from "next";
import { CorporatePageContent } from "@/components/corporate-page-content";

export const metadata: Metadata = {
  title: "À propos de CYFER",
  description: "CYFER réunit IA utile, automatisation et logiciels métier pour les entreprises au Cameroun et ailleurs.",
};

export default function Page() {
  return <CorporatePageContent page="about" locale="fr" />;
}
