import type { Metadata } from "next";
import { CorporatePageContent } from "@/components/corporate-page-content";

export const metadata: Metadata = {
  title: "Terms and Conditions",
  description: "Working draft of CYFER service terms; legal and business review is required before launch.",
};

export default function Page() {
  return <CorporatePageContent page="terms" />;
}
