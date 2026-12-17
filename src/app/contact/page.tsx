import type { Metadata } from "next";
import { CorporatePageContent } from "@/components/corporate-page-content";

export const metadata: Metadata = {
  title: "Contact CYFER",
  description: "Contact CYFER about products, automation and business requests.",
};

export default function Page() {
  return <CorporatePageContent page="contact" />;
}
