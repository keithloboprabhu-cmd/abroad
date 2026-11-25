"use client";

import { useEffect, useRef } from "react";
import { drawSticker } from "@/globe/stickerArt";
import type { City } from "@/lib/model";

/** A city's die-cut sticker, drawn to a canvas. */
export function CitySticker({ city, size = 320, label }: { city: City; size?: number; label?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (el && ctx) drawSticker(ctx, el.width, city.id, city.accent);
  }, [city, size]);
  return <canvas ref={canvas} className="sticker" width={size} height={size} role="img" aria-label={label ?? `${city.name} sticker`} />;
}
