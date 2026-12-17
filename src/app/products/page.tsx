import type { Metadata } from "next";
import { CorporatePageContent } from "@/components/corporate-page-content";

export const metadata: Metadata = {
  title: "CYFER SaaS Products",
  description: "Explore five focused SaaS products in one CYFER account.",
};

export default function Page() {
  return <CorporatePageContent page="products" />;
}
