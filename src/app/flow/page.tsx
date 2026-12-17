import type { Metadata } from "next";
import { ProductPageContent } from "@/components/product-page-content";

export const metadata: Metadata = { title: "CYFER Flow", description: "Business workflows that connect forms, schedules, and actions." };
export default function Page() { return <ProductPageContent slug="flow" />; }
