import type { MetadataRoute } from "next";
import { surface } from "@/design/tokens";

/** Makes Abroad! installable on a phone's home screen. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Abroad!",
    short_name: "Abroad!",
    description: "Your whole semester abroad, on one living map.",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: surface.day.paper,
    theme_color: surface.day.paper,
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
