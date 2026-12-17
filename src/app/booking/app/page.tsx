import type { Metadata } from "next";
import { BookingWorkspace } from "@/components/booking-workspace";

export const metadata: Metadata = { title: "CYFER Booking AI Workspace", description: "Manage your booking page, services, availability, and appointments." };
export default function Page() { return <BookingWorkspace />; }
