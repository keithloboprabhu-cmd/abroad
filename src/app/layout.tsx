import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Geist_Mono } from "next/font/google";
import { OfflineSupport } from "@/components/OfflineSupport";
import { surface } from "@/design/tokens";
import "./globals.css";

const bricolage = Bricolage_Grotesque({
  variable: "--font-bricolage",
  subsets: ["latin"],
  axes: ["opsz", "wdth"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Abroad!",
  description: "Your whole semester abroad, on one living map.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: surface.day.paper,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${bricolage.variable} ${geistMono.variable}`}>
      <body>
        {children}
        <OfflineSupport />
        {/* TEMPORARY: Travelpayouts Drive, only long enough to verify the site. Remove right after. */}
        <script async src="https://tp-em.com/NjE1MDU3.js?t=615057" data-cmp-ab="2" />
      </body>
    </html>
  );
}
