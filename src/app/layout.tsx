import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Geist_Mono } from "next/font/google";
import { LiveFares } from "@/components/LiveFares";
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

/** Reads the theme the store saved (see `useTheme`) and sets it on <html>; anything unexpected leaves the day default. */
const THEME_SCRIPT = `(function(){try{var t=JSON.parse(localStorage.getItem("abroad-theme-v1")||"{}");t=t&&t.state&&t.state.theme;if(t==="night"||t==="day")document.documentElement.setAttribute("data-theme",t)}catch(e){}})()`;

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
    <html lang="en" className={`${bricolage.variable} ${geistMono.variable}`} suppressHydrationWarning>
      <head>
        {/* Applies the saved day or night theme before the first paint, so night mode never opens with a bright flash. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        {children}
        <OfflineSupport />
        <LiveFares />
      </body>
    </html>
  );
}
