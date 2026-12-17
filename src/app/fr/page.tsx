import type { Metadata } from "next";
import { HomePage } from "@/components/home-page";

export const metadata: Metadata = {
  title: "CYFER — Votre arme secrète technologique",
  description: "IA, automatisation et logiciels métier pour les entreprises au Cameroun et ailleurs.",
};

export const dynamic = "force-dynamic";

export default function FrenchPage() {
  return <HomePage locale="fr" />;
}
