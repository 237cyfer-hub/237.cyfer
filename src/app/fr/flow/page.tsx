import type { Metadata } from "next";
import { ProductPageContent } from "@/components/product-page-content";

export const metadata: Metadata = { title: "CYFER Flow", description: "Automatisez les tâches répétitives avec des flux de travail enregistrés." };

export default function Page() { return <ProductPageContent slug="flow" locale="fr" />; }
