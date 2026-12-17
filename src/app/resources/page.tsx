import type { Metadata } from "next";
import { CorporatePageContent } from "@/components/corporate-page-content";

export const metadata: Metadata = {
  title: "Resources",
  description: "Practical notes and checklists for business automation and AI.",
};

export default function Page() {
  return <CorporatePageContent page="resources" />;
}
