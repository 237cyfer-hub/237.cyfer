import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./flow.css";
import "./booking.css";
import "./marketing.css";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"),
  title: { default: "CYFER — Your Technological Secret Weapon", template: "%s | CYFER" },
  description: "AI, automation and business software for ambitious teams.",
};

export const viewport: Viewport = {
  themeColor: "#070b12",
  colorScheme: "dark",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
