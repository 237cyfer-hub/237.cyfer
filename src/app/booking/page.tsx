import type { Metadata } from "next";
import { ProductPageContent } from "@/components/product-page-content";

export const metadata: Metadata = { title: "CYFER Booking AI", description: "Online service availability, appointments, and reminders." };
export default function Page() { return <ProductPageContent slug="booking" />; }
