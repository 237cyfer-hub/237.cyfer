import type { Metadata } from "next";
import { CorporatePageContent } from "@/components/corporate-page-content";

export const metadata: Metadata = {
  title: "Free Business Automation Audit",
  description: "Request a free business automation audit from CYFER.",
};

export default function Page() {
  return <CorporatePageContent page="audit" />;
}
