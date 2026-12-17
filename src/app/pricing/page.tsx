import type { Metadata } from "next";
import { CorporatePageContent } from "@/components/corporate-page-content";

export const metadata: Metadata = {
  title: "Pricing",
  description: "Review configurable CYFER SaaS plans and monthly XAF starting prices.",
};

export default function Page() {
  return <CorporatePageContent page="pricing" />;
}
