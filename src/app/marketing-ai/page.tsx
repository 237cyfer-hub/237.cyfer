import type { Metadata } from "next";
import { ProductPageContent } from "@/components/product-page-content";

export const metadata: Metadata = { title: "CYFER Marketing AI", description: "Bilingual marketing copy and campaign planning." };
export default function Page() { return <ProductPageContent slug="marketing-ai" />; }
