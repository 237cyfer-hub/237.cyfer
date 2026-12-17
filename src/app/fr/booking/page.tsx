import type { Metadata } from "next";
import { ProductPageContent } from "@/components/product-page-content";

export const metadata: Metadata = { title: "CYFER Booking AI", description: "Gérez vos services, disponibilités et réservations." };

export default function Page() { return <ProductPageContent slug="booking" locale="fr" />; }
