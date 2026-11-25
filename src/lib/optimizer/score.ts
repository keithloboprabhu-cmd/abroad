/**
 * How good is this city in this window? Each part is 0 to 1, higher is better.
 * Events will join these parts after the MVP.
 */

/** Slider positions, 0 to 100. Only their balance matters. */
export interface Weights {
  price: number;
  weather: number;
}

export const DEFAULT_WEIGHTS: Weights = { price: 60, weather: 40 };

export interface ScoreParts {
  /** Cheap for this city, and cheap in absolute terms. */
  price: number;
  /** Comfortable temperature. */
  weather: number;
  /** Does the window length suit the travel time? */
  fit: number;
  /** Does the trip's cost fit the safe spend per weekend? */
  budget: number;
  /** Wishlist position. */
  rank: number;
  total: number;
  /** The numbers behind the score, for showing to people. */
  fare: number | null;
  high: number;
  cost: number;
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** 1 between 18 and 26°C, falling to 0 at 2°C or 38°C. */
export function weatherScore(high: number): number {
  if (high >= 18 && high <= 26) return 1;
  return high < 18 ? clamp01((high - 2) / 16) : clamp01((38 - high) / 12);
}

/**
 * Window length against travel time. Far cities need 4 days or more (null
 * means not allowed) and deserve the 5-day windows; near cities are best in
 * 2 to 3 days, so long windows are left for the places that need them.
 */
export function fitScore(days: number, far: boolean): number | null {
  if (far) return days < 4 ? null : days === 4 ? 0.85 : 1;
  if (days < 2) return null;
  return days <= 3 ? 1 : days === 4 ? 0.75 : 0.6;
}

/**
 * Half "is this a cheap date for this city" (against the city's own range
 * across your windows), half "is this cheap, full stop" (against 300 EUR).
 * An unknown fare scores a neutral 0.4.
 */
export function priceScore(fare: number | null, cityMin: number, cityMax: number): number {
  if (fare === null) return 0.4;
  const relative = cityMax > cityMin ? (cityMax - fare) / (cityMax - cityMin) : 0.5;
  const absolute = clamp01(1 - fare / 300);
  return clamp01(0.5 * relative + 0.5 * absolute);
}

/** 1 at or under the safe spend, falling to 0 at twice it. Neutral 0.7 with no budget set. */
export function budgetScore(cost: number, safeSpend: number | null): number {
  if (safeSpend === null) return 0.7;
  if (safeSpend <= 0) return 0;
  return clamp01(2 - cost / safeSpend);
}

/** 1 for the top of the wishlist, down to just above 0 for the bottom. */
export function rankScore(rank: number, count: number): number {
  return count <= 1 ? 1 : clamp01(1 - (rank - 1) / count);
}

/**
 * Blends the parts. Price and weather share 55% between them in the
 * proportion the sliders set; fit, wishlist rank and budget take the rest.
 */
export function totalScore(p: Pick<ScoreParts, "price" | "weather" | "fit" | "budget" | "rank">, w: Weights): number {
  const wp = Math.max(0, w.price);
  const ww = Math.max(0, w.weather);
  const blend = wp + ww > 0 ? (wp * p.price + ww * p.weather) / (wp + ww) : (p.price + p.weather) / 2;
  return 0.55 * blend + 0.2 * p.fit + 0.15 * p.rank + 0.1 * p.budget;
}

/** A short, plain reason for a pick, e.g. "Cheap that weekend, good weather". */
export function explain(p: ScoreParts): string {
  const notes: string[] = [];
  if (p.fare !== null && p.price >= 0.66) notes.push("cheap that weekend");
  else if (p.fare !== null && p.price < 0.33) notes.push("pricey that weekend");
  if (p.weather >= 0.8) notes.push("good weather");
  else if (p.weather < 0.35) notes.push("cold then");
  if (p.budget < 0.5) notes.push("over your safe spend");
  if (notes.length === 0) notes.push("a fair fit");
  const text = notes.join(", ");
  return text[0].toUpperCase() + text.slice(1);
}
