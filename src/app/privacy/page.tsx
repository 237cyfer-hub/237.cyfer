import type { Metadata } from "next";
import { CorporatePageContent } from "@/components/corporate-page-content";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "Working draft of CYFER privacy information; complete actual service details before launch.",
};

export default function Page() {
  return <CorporatePageContent page="privacy" />;
}
