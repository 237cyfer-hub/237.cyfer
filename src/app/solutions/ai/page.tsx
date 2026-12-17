import type { Metadata } from "next";
import { CorporatePageContent } from "@/components/corporate-page-content";

export const metadata: Metadata = {
  title: "AI Solutions",
  description: "Explore practical AI assistants and bilingual marketing tools for business.",
};

export default function Page() {
  return <CorporatePageContent page="solutions-ai" />;
}
