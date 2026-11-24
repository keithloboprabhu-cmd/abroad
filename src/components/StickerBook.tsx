"use client";

import { useEffect, useRef } from "react";
import { cities, home, type City } from "@/data/seed";
import { drawSticker } from "@/globe/stickerArt";
import "./stickers.css";

function Sticker({ city }: { city: City }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (el && ctx) drawSticker(ctx, el.width, city.id, city.accent);
  }, [city]);
  return (
    <li className="sticker-card">
      <canvas ref={canvas} width={480} height={480} role="img" aria-label={`${city.name} sticker`} />
      <span>{city.name}</span>
    </li>
  );
}

/** The sticker book: one die-cut sticker per city. */
export function StickerBook() {
  const all = [home, ...Object.values(cities)];
  return (
    <main className="sticker-book">
      <h1>Sticker book</h1>
      <ul>
        {all.map((c) => (
          <Sticker key={c.id} city={c} />
        ))}
      </ul>
    </main>
  );
}
