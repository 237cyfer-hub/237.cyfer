import type { Metadata } from "next";
import { CorporatePageContent } from "@/components/corporate-page-content";

export const metadata: Metadata = {
  title: "Automation Solutions",
  description: "Connect routine business tasks with recorded, measurable workflows.",
};

export default function Page() {
  return <CorporatePageContent page="solutions-automation" />;
}
