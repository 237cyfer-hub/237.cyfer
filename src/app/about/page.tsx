import type { Metadata } from "next";
import { CorporatePageContent } from "@/components/corporate-page-content";

export const metadata: Metadata = {
  title: "About CYFER",
  description: "CYFER brings practical AI, automation and business software to teams in Cameroon and beyond.",
};

export default function Page() {
  return <CorporatePageContent page="about" />;
}
