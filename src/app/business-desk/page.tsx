import type { Metadata } from "next";
import { ProductPageContent } from "@/components/product-page-content";

export const metadata: Metadata = { title: "CYFER Business Desk", description: "Customer, quotation, invoice, and revenue management." };
export default function Page() { return <ProductPageContent slug="business-desk" />; }
