import type { Metadata } from "next";
import { ProductPageContent } from "@/components/product-page-content";

export const metadata: Metadata = { title: "CYFER Business Desk", description: "Gérez clients, devis, factures et paiements en XAF." };

export default function Page() { return <ProductPageContent slug="business-desk" locale="fr" />; }
