import type { Metadata } from "next";
import { CorporatePageContent } from "@/components/corporate-page-content";

export const metadata: Metadata = {
  title: "Book a Consultation",
  description: "Request a CYFER consultation; a time is confirmed by follow-up.",
};

export default function Page() {
  return <CorporatePageContent page="consultation" />;
}
