import type { Metadata } from "next";
import { BookingWorkspace } from "@/components/booking-workspace";

export const metadata: Metadata = { title: "Espace CYFER Booking AI", description: "Gérez votre page, vos services, vos horaires et vos rendez-vous." };
export default function Page() { return <BookingWorkspace locale="fr" />; }
