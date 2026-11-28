/**
 * One small shape per kind of place, so a pin says what it is without
 * relying on color. 16×16, drawn with currentColor.
 */
import type { PlaceCategory } from "@/lib/model";

export const CATEGORY_LABEL: Record<PlaceCategory, string> = {
  sight: "Sight",
  museum: "Museum",
  park: "Park or garden",
  view: "Viewpoint",
  market: "Market",
  cafe: "Café",
  food: "Food",
  night: "Night out",
  area: "Neighborhood",
};

export const GLYPH_PATH: Record<PlaceCategory, string> = {
  // A star.
  sight: "M8 1.8l1.9 3.9 4.3.6-3.1 3 .7 4.3L8 11.6l-3.8 2 .7-4.3-3.1-3 4.3-.6z",
  // A portico.
  museum: "M8 1.5 1.5 5v1.5h13V5zM3 8h2v5H3zm4 0h2v5H7zm4 0h2v5h-2zM1.5 14h13v1.5h-13z",
  // A tree.
  park: "M8 1.5c-2.6 0-4.5 2-4.5 4.4 0 2 1.3 3.6 3.2 4.1V14H5v1.5h6V14H9.3v-4c1.9-.5 3.2-2.1 3.2-4.1C12.5 3.5 10.6 1.5 8 1.5z",
  // A hill with the sun.
  view: "M11.5 2a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM1 14l4.5-7 3 4.2L10 9l5 5z",
  // A basket.
  market: "M5.2 2.4 3.3 6H1.5v2h.8l1.3 6.5h8.8L13.7 8h.8V6h-1.8l-1.9-3.6-1.3.7L11 6H5l1.5-2.9z",
  // A cup.
  cafe: "M2 5h9v4.5A3.5 3.5 0 0 1 7.5 13h-2A3.5 3.5 0 0 1 2 9.5zm9 1h1.3a2 2 0 0 1 0 4H11V8.6h1.3a.6.6 0 0 0 0-1.2H11zM2 14h9v1.5H2z",
  // A fork and knife.
  food: "M4 1.5h1.2v4h.9v-4h1.2v4.8a1.8 1.8 0 0 1-1.2 1.7v7.5H4.6V8A1.8 1.8 0 0 1 3.4 6.3V1.5H4zm7.6 0c1.3 0 2 2 2 4.5 0 1.6-.6 2.6-1.4 3v6.5h-1.5z",
  // A crescent moon.
  night: "M10.5 1.8A6.3 6.3 0 1 0 14.2 11 5.2 5.2 0 0 1 10.5 1.8z",
  // A dotted ring.
  area: "M8 2a6 6 0 1 1 0 12A6 6 0 0 1 8 2zm0 2a4 4 0 1 0 0 8 4 4 0 0 0 0-8z",
};

export function Glyph({ category, size = 16 }: { category: PlaceCategory; size?: number }) {
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} aria-hidden="true" focusable="false">
      <path d={GLYPH_PATH[category]} fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}

/** The same shape as an SVG string, for map markers built outside React. */
export const glyphSvg = (category: PlaceCategory) =>
  `<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false"><path d="${GLYPH_PATH[category]}" fill="currentColor" fill-rule="evenodd"/></svg>`;

/** Day colors on maps and timelines: the city accents in a fixed order. Days are always labelled too. */
export const DAY_ACCENTS = ["sky", "coral", "mint", "lilac", "sunflower"] as const;
export const dayAccent = (day: number) => DAY_ACCENTS[(day - 1) % DAY_ACCENTS.length];
