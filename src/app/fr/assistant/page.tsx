import type { Metadata } from "next";
import { ProductPageContent } from "@/components/product-page-content";

export const metadata: Metadata = { title: "CYFER AI Assistant", description: "Un assistant de support fondé sur vos informations métier." };

export default function Page() { return <ProductPageContent slug="assistant" locale="fr" />; }
