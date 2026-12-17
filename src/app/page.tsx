import type { Metadata } from "next";
import { HomePage } from "@/components/home-page";

export const metadata: Metadata = {
  title: "CYFER — Your Technological Secret Weapon",
  description: "Practical AI, automation and business software for teams in Cameroon and beyond.",
};

export const dynamic = "force-dynamic";

export default function Page() {
  return <HomePage />;
}
