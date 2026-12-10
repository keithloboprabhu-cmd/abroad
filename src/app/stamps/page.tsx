import type { Metadata } from "next";
import { StickerBook } from "@/components/StickerBook";

export const metadata: Metadata = { title: "Stamp book | Abroad!" };

/** Your profile: the stamps you have earned and the ones still to go. */
export default function StampsPage() {
  return <StickerBook />;
}
