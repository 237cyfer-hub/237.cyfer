import type { Metadata } from "next";
import { ProductPageContent } from "@/components/product-page-content";

export const metadata: Metadata = { title: "CYFER Marketing AI", description: "Préparez vos contenus marketing en français et en anglais." };

export default function Page() { return <ProductPageContent slug="marketing-ai" locale="fr" />; }
