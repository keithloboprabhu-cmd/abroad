import type { Metadata } from "next";
import { StickerBook } from "@/components/StickerBook";

export const metadata: Metadata = { title: "Sticker book | Abroad!" };

/** Your profile: the stickers you have earned and the ones still to go. */
export default function StickersPage() {
  return <StickerBook />;
}
