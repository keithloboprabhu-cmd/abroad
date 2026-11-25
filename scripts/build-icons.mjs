// Draws the app icon (the "!" whose dot is a map pin) and writes every size
// the browser and home screen need. Run with: npm run icons.
import { writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { surface, accent } from "../src/design/tokens.ts";

const { ink, paper } = surface.day;

/** `pad` is the empty margin around the mark, as a fraction of the icon. */
function svg({ pad, rounded }) {
  const size = 512;
  const h = size * (1 - 2 * pad);
  const scale = h / 73; // the mark is drawn in a 26 x 73 box
  const x = (size - 26 * scale) / 2;
  const y = size * pad;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">
  <rect width="${size}" height="${size}" rx="${rounded ? 112 : 0}" fill="${paper}"/>
  <g transform="translate(${x} ${y}) scale(${scale}) rotate(7 13 73)">
    <path d="M5.2 6.5A6.5 6.5 0 0 1 11.7 0h2.6a6.5 6.5 0 0 1 6.5 6.9l-1.9 30.6a5.9 5.9 0 0 1-11.8 0Z" fill="${ink}"/>
    <path d="M13 48A10 10 0 0 0 3 58c0 6 6.5 11.2 9 12.9a1.8 1.8 0 0 0 2 0c2.5-1.7 9-6.9 9-12.9A10 10 0 0 0 13 48Z" fill="${accent.coral}"/>
    <circle cx="13" cy="58" r="3.4" fill="${paper}"/>
  </g>
</svg>`;
}

const root = fileURLToPath(new URL("../", import.meta.url));
mkdirSync(`${root}public/icons`, { recursive: true });

const regular = Buffer.from(svg({ pad: 0.2, rounded: true }));
const full = Buffer.from(svg({ pad: 0.2, rounded: false }));
const maskable = Buffer.from(svg({ pad: 0.28, rounded: false })); // keeps the mark inside the safe zone

writeFileSync(`${root}src/app/icon.svg`, svg({ pad: 0.14, rounded: true }));
await sharp(regular).resize(192).png().toFile(`${root}public/icons/icon-192.png`);
await sharp(regular).resize(512).png().toFile(`${root}public/icons/icon-512.png`);
await sharp(maskable).resize(512).png().toFile(`${root}public/icons/maskable-512.png`);
await sharp(full).resize(180).png().toFile(`${root}src/app/apple-icon.png`);
console.log("icons written");
