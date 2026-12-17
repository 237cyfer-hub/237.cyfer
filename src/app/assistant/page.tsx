import type { Metadata } from "next";
import { ProductPageContent } from "@/components/product-page-content";

export const metadata: Metadata = { title: "CYFER AI Assistant", description: "Knowledge-backed customer support and lead capture." };
export default function Page() { return <ProductPageContent slug="assistant" />; }
