/**
 * Semester optimizer: assigns wishlist cities to free windows.
 *
 * It is an assignment problem. Every free window and every unplaced city get
 * a score (see score.ts), impossible pairs are ruled out, and the Hungarian
 * algorithm picks the set of pairings with the best total. Anything you have
 * locked, pinned, planned or booked stays exactly where it is, and everything
 * else is re-planned around it.
 */
import { isFar } from "../draftPlan";
import { tierOf, type City, type ISODate, type TravelWindow, type Trip, type WishlistItem } from "../model";
import { sortWindows, windowDays } from "../windows";
import { assignMax } from "./hungarian";
import {
  budgetScore,
  fitScore,
  priceScore,
  featureScore,
  rankValue,
  weatherScore,
  type ScoreParts,
  type Weights,
} from "./score";

export interface OptimizeInput {
  windows: TravelWindow[];
  wishlist: WishlistItem[];
  /** Current trips. Anything not at the idea stage, or locked, is kept. */
  trips: Trip[];
  /** Windows you chose to keep open. */
  skipped: string[];
  cities: Record<string, City>;
  home: City;
  weights: Weights;
  /** Cached fare for a city on a window, or null if none is known. */
  fareFor: (city: City, w: TravelWindow) => number | null;
  /** Average high for a city on a window. */
  highFor: (city: City, w: TravelWindow) => number;
  /**
   * Weather comfort, 0 to 1, when there is more to go on than the high:
   * rainy days, and the months the knowledge base marks best or to avoid.
   */
  weatherFor?: (city: City, w: TravelWindow) => number;
  /** Rough all-in cost of the trip, in the same currency as `safeSpend`. */
  costFor: (city: City, w: TravelWindow, fare: number | null) => number;
  /** Safe spend per window, or null when no budget is set. */
  safeSpend: number | null;
  /** Windows that ended before this day are history and never re-planned. */
  today?: ISODate;
}

export interface OptimizeResult {
  /** Every trip, in window order. */
  trips: Trip[];
  /** Score breakdown per window that has a trip. */
  parts: Record<string, ScoreParts>;
  /** Wishlist cities that no window could take, best-ranked first. */
  unplaced: string[];
  /** The same cities with the reason each one is waiting. */
  bench: BenchEntry[];
}

export type BenchReason = "no-windows" | "too-short" | "outranked" | "can-fit";

export interface BenchEntry {
  cityId: string;
  reason: BenchReason;
  /** Days the city needs, for "too-short". */
  needs?: number;
}

/** Shortest window the city can take from this home base. */
export function daysNeeded(home: City, city: City): number {
  return Math.max(isFar(home, city) ? 4 : 2, city.minStay ?? 1);
}

/** "Needs 4 days, and no free window is that long." */
export function benchText(entry: BenchEntry): string {
  if (entry.reason === "no-windows") return "No free window is left.";
  if (entry.reason === "too-short") return `Needs ${entry.needs} days, and no free window is that long.`;
  if (entry.reason === "can-fit") return "A free window fits it. Fill your open windows to place it.";
  return "Cities higher on your list took every window it fits.";
}

/** Is this trip fixed in place as far as the optimizer is concerned? */
export function isFixed(t: Trip): boolean {
  return t.status !== "idea" || Boolean(t.locked);
}

export function optimize(input: OptimizeInput): OptimizeResult {
  const { cities, home, weights, safeSpend } = input;
  const windows = sortWindows(input.windows);
  const windowById = new Map(windows.map((w) => [w.id, w]));
  const ranked = input.wishlist.filter((w) => cities[w.cityId]).sort((a, b) => a.rank - b.rank);
  // Rank by position in the sorted list, so gaps in saved ranks cannot skew it.
  const valueOf = new Map(ranked.map((w, i) => [w.cityId, rankValue(i + 1, tierOf(w))]));

  const isPast = (w: TravelWindow) => Boolean(input.today && w.end < input.today);

  // 1. Keep what is fixed: locked, past the idea stage, or already in the past.
  const kept: Trip[] = [];
  for (const t of input.trips) {
    const w = windowById.get(t.windowId);
    if (!w || !cities[t.cityId]) continue;
    if (isFixed(t) || isPast(w)) kept.push(t);
  }
  const takenWindows = new Set(kept.map((t) => t.windowId));
  const placedCities = new Set(kept.map((t) => t.cityId));

  // 2. Honor wishlist pins ("visiting a friend in Paris in April").
  for (const item of ranked) {
    const pinned = item.pin?.windowId;
    if (!pinned || placedCities.has(item.cityId) || takenWindows.has(pinned)) continue;
    const w = windowById.get(pinned);
    if (!w || isPast(w)) continue;
    kept.push({ id: `${pinned}:${item.cityId}`, windowId: pinned, cityId: item.cityId, status: "idea", locked: true });
    takenWindows.add(pinned);
    placedCities.add(item.cityId);
  }

  // 3. Score every free window against every unplaced city.
  const skipped = new Set(input.skipped);
  const freeWindows = windows.filter((w) => !takenWindows.has(w.id) && !skipped.has(w.id) && !isPast(w));
  const freeCities = ranked.filter((w) => !placedCities.has(w.cityId)).map((w) => cities[w.cityId]);

  const fares = freeCities.map((c) => freeWindows.map((w) => input.fareFor(c, w)));
  const partsFor = (city: City, w: TravelWindow, fare: number | null, cityFares: (number | null)[]): ScoreParts | null => {
    const fit = fitScore(windowDays(w), isFar(home, city), city.minStay);
    if (fit === null) return null;
    const known = cityFares.filter((f): f is number => f !== null);
    const min = known.length ? Math.min(...known) : 0;
    const max = known.length ? Math.max(...known) : 0;
    const high = input.highFor(city, w);
    const cost = input.costFor(city, w, fare);
    const parts = {
      price: priceScore(fare, min, max),
      weather: input.weatherFor ? input.weatherFor(city, w) : weatherScore(high),
      fit,
      budget: budgetScore(cost, safeSpend),
      // A city placed by hand that is not on the wishlist is scored as a Want at the end.
      rank: valueOf.get(city.id) ?? rankValue(ranked.length + 1, "want"),
    };
    const feature = featureScore(parts, weights);
    return { ...parts, feature, total: feature * parts.rank, fare, high, cost };
  };

  const grid = freeWindows.map((w, wi) => freeCities.map((c, ci) => partsFor(c, w, fares[ci][wi], fares[ci])));
  const picks = assignMax(grid.map((row) => row.map((p) => (p ? p.total : null))));

  // 4. Build the result, carrying over any planning already done for a city.
  const previous = new Map(input.trips.filter((t) => !isFixed(t)).map((t) => [t.cityId, t]));
  const trips = [...kept];
  const parts: Record<string, ScoreParts> = {};
  picks.forEach((ci, wi) => {
    if (ci < 0) return;
    const w = freeWindows[wi];
    const city = freeCities[ci];
    const before = previous.get(city.id);
    trips.push({
      ...(before && before.windowId === w.id ? before : {}),
      id: `${w.id}:${city.id}`,
      windowId: w.id,
      cityId: city.id,
      status: "idea",
      locked: false,
    });
    parts[w.id] = grid[wi][ci]!;
    placedCities.add(city.id);
  });

  // Score the fixed trips too, so the board can explain every row.
  for (const t of kept) {
    const w = windowById.get(t.windowId)!;
    const city = cities[t.cityId];
    const allFares = windows.map((x) => input.fareFor(city, x));
    const fare = input.fareFor(city, w);
    const p = partsFor(city, w, fare, allFares);
    if (p) parts[w.id] = p;
  }

  const order = new Map(windows.map((w, i) => [w.id, i]));
  trips.sort((a, b) => (order.get(a.windowId) ?? 0) - (order.get(b.windowId) ?? 0));
  const bench: BenchEntry[] = ranked
    .filter((w) => !placedCities.has(w.cityId))
    .map((w) => {
      const city = cities[w.cityId];
      const ci = freeCities.indexOf(city);
      if (freeWindows.length === 0) return { cityId: city.id, reason: "no-windows" };
      const fits = ci >= 0 && grid.some((row) => row[ci] !== null);
      return fits ? { cityId: city.id, reason: "outranked" } : { cityId: city.id, reason: "too-short", needs: daysNeeded(home, city) };
    });
  return { trips, parts, unplaced: bench.map((b) => b.cityId), bench };
}
