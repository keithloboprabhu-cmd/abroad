/**
 * Abroad! design tokens: the single source of truth.
 *
 * Everything visual reads from here. `scripts/build-tokens.mjs` turns this file
 * into `src/design/tokens.css` (CSS variables + the Tailwind theme), and the
 * globe shaders import the same values directly. Never hard-code a color,
 * radius, size or spring anywhere else.
 */

export type ThemeName = "day" | "night";

/** Surfaces and text. One set per theme. */
export const surface = {
  day: {
    paper: "#FBF7EE",
    raised: "#FFFFFF",
    ink: "#172033",
    inkSoft: "#566079",
    line: "rgba(23, 32, 51, 0.12)",
    board: "#172033",
    boardSoft: "#A7B1C8",
    flap: "#253150",
    flapText: "#FBF7EE",
    flapSeam: "rgba(8, 12, 24, 0.55)",
    boardLine: "#86A8FF",
    boardBooked: "#FF6A5C",
    /** Blue as text or a focus ring on this theme's surfaces: airmail blue by day, a lighter blue at night. */
    accentText: "#1F4FD1",
  },
  night: {
    paper: "#0D1630",
    raised: "#18244A",
    ink: "#F6F1E6",
    inkSoft: "#A9B3CC",
    line: "rgba(246, 241, 230, 0.14)",
    board: "#18244A",
    boardSoft: "#A9B3CC",
    flap: "#0B1228",
    flapText: "#F6F1E6",
    flapSeam: "rgba(0, 0, 0, 0.6)",
    boardLine: "#86A8FF",
    boardBooked: "#FF6A5C",
    accentText: "#86A8FF",
  },
} as const;

/** City accents. One per city, always paired with a shape or label. */
export const accent = {
  sky: "#4FB4F2",
  coral: "#FF7B62",
  sunflower: "#FFC83A",
  mint: "#58D3A4",
  lilac: "#B49AF0",
} as const;

export type AccentName = keyof typeof accent;

/** Airmail red and blue: trip arcs and the primary action only. */
export const airmail = {
  red: "#E2372B",
  blue: "#1F4FD1",
  white: "#FFFDF8",
} as const;

/**
 * Trip-arc colors on the globe. Commitment reads as color and weight: ideas
 * are pencil-grey dots, planned trips are a blue line, booked trips are a
 * heavier red line. `fade` is what unselected arcs sink toward when one trip
 * is in focus.
 */
export const arc = {
  day: { idea: "#6F7A94", line: "#1F4FD1", booked: "#E2372B", fade: "#CDE8F6", shadow: "#172033" },
  night: { idea: "#8E9AC0", line: "#86A8FF", booked: "#FF6A5C", fade: "#111D42", shadow: "#050914" },
} as const;

/** Globe materials: flat, crisp land sitting a layer above the water. */
export const globe = {
  day: {
    ocean: "#CDE8F6",
    land: "#FFFCF5",
    /** The visible edge of the land layer. */
    wall: "#D9C6A3",
    border: "#DCCFB6",
    /** Water in the land's shadow. */
    shadow: "#A9CBE0",
    /** Tint on the side of the planet where it is night. */
    shade: "#9DB4D6",
    lights: "#FFD88A",
  },
  night: {
    ocean: "#111D42",
    land: "#4A5C98",
    wall: "#1B2650",
    border: "#6072B2",
    shadow: "#0A1230",
    shade: "#060B1C",
    lights: "#FFD88A",
  },
} as const;

/** Corner radii in px. Big and friendly. */
export const radius = {
  sm: 10,
  md: 16,
  lg: 24,
  xl: 32,
  pill: 999,
} as const;

/** Type scale in px. No thin weights: 500 is the floor. */
export const type = {
  size: {
    xs: 13,
    sm: 15,
    base: 17,
    md: 21,
    lg: 28,
    xl: 38,
    xxl: 52,
  },
  weight: {
    regular: 500,
    strong: 650,
    heavy: 800,
  },
} as const;

/** Spacing step in px. Layout uses multiples of this. */
export const space = 4;

/** Soft, chunky shadows. The alpha color comes from the theme's ink. */
export const shadow = {
  card: "0 1px 0 rgba(23, 32, 51, 0.05), 0 14px 34px -12px rgba(23, 32, 51, 0.28)",
  lift: "0 2px 0 rgba(23, 32, 51, 0.06), 0 24px 48px -16px rgba(23, 32, 51, 0.36)",
  pill: "0 1px 0 rgba(23, 32, 51, 0.06), 0 6px 14px -6px rgba(23, 32, 51, 0.3)",
} as const;

/** Motion. Springs for Framer Motion, durations and easings for CSS. */
export const motion = {
  spring: {
    /** Buttons, toggles, small UI. */
    snappy: { type: "spring", stiffness: 520, damping: 34, mass: 1 },
    /** Stickers, selection, anything that should feel alive. */
    bouncy: { type: "spring", stiffness: 380, damping: 18, mass: 1 },
    /** Sheets and large surfaces. */
    gentle: { type: "spring", stiffness: 190, damping: 26, mass: 1 },
  },
  /** Reduced-motion replacement for every spring. */
  fade: { duration: 0.18, ease: "linear" },
  duration: {
    quick: 140,
    base: 240,
    slow: 420,
    /** One half of a split-flap flip. */
    flap: 52,
  },
  ease: {
    out: "cubic-bezier(0.2, 0.8, 0.2, 1)",
    bounce: "cubic-bezier(0.34, 1.56, 0.64, 1)",
  },
  /** Globe physics, in globe units and seconds. */
  globe: {
    friction: 3.4,
    flyStiffness: 34,
    flyDamping: 9.5,
    zoomStiffness: 60,
    zoomDamping: 12.5,
    edgeStiffness: 90,
    edgeDamping: 11,
  },
} as const;

/** "#RRGGBB" to [r, g, b] in 0..1, for shader uniforms. */
export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
