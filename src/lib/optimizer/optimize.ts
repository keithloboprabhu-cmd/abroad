/**
 * Semester optimizer: assigns wishlist cities to free windows.
 *
 * Cities close to each other are grouped first, so one weekend can take
 * several of them (Bruges and Ghent, Florence and Siena). Each group takes
 * the days its cities need: 3 for London and Paris, 2 for other big cities,
 * 1 for the rest. Then it is an assignment problem: every free window and
 * every group get a score (see score.ts), impossible pairs are ruled out, and
 * the Hungarian algorithm picks the set of pairings with the best total.
 * Anything you have locked, pinned, planned or booked stays exactly where it
 * is, and everything else is re-planned around it.
 */
import { bundleDays, distanceKm, minDaysFor, NEARBY_KM } from "../draftPlan";
import { tierOf, tripCityIds, type City, type ISODate, type TravelWindow, type Trip, type WishlistItem } from "../model";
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

/** Days the city takes from this home base. */
export const daysNeeded = minDaysFor;

/** "Needs 4 days, and no free weekend is that long." */
export function benchText(entry: BenchEntry): string {
  if (entry.reason === "no-windows") return "No free weekend is left.";
  if (entry.reason === "too-short") return `Takes ${entry.needs} ${entry.needs === 1 ? "day" : "days"}, and no free weekend is that long.`;
  if (entry.reason === "can-fit") return "A free weekend fits it. Press Re-plan to place it.";
  return "Cities higher on your list took every weekend it fits.";
}

/** Is this trip fixed in place as far as the optimizer is concerned? */
export function isFixed(t: Trip): boolean {
  return t.status !== "idea" || Boolean(t.locked);
}

/**
 * Groups cities that can share a weekend. Best-ranked first, each city that is
 * not yet in a group starts one, then takes the best-ranked cities within
 * NEARBY_KM of it while the group still fits in `maxDays`.
 */
export function groupNearby(home: City, ranked: City[], maxDays: number): City[][] {
  const claimed = new Set<string>();
  const groups: City[][] = [];
  for (const anchor of ranked) {
    if (claimed.has(anchor.id)) continue;
    const group = [anchor];
    claimed.add(anchor.id);
    for (const c of ranked) {
      if (claimed.has(c.id) || distanceKm(anchor, c) > NEARBY_KM) continue;
      if (bundleDays(home, [...group, c]) > maxDays) continue;
      group.push(c);
      claimed.add(c.id);
    }
    groups.push(group);
  }
  return groups;
}

export function optimize(input: OptimizeInput): OptimizeResult {
  const { cities, home, weights, safeSpend } = input;
  const windows = sortWindows(input.windows);
  const windowById = new Map(windows.map((w) => [w.id, w]));
  const ranked = input.wishlist.filter((w) => cities[w.cityId]).sort((a, b) => a.rank - b.rank);
  // Rank by position in the sorted list, so gaps in saved ranks cannot skew it.
  const valueOf = new Map(ranked.map((w, i) => [w.cityId, rankValue(i + 1, tierOf(w))]));
  const rankOf = (city: City) => valueOf.get(city.id) ?? rankValue(ranked.length + 1, "want");

  const isPast = (w: TravelWindow) => Boolean(input.today && w.end < input.today);

  // 1. Keep what is fixed: locked, past the idea stage, or already in the past.
  const kept: Trip[] = [];
  for (const t of input.trips) {
    const w = windowById.get(t.windowId);
    if (!w || !cities[t.cityId]) continue;
    if (isFixed(t) || isPast(w)) kept.push(t);
  }
  const takenWindows = new Set(kept.map((t) => t.windowId));
  const placedCities = new Set(kept.flatMap(tripCityIds));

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

  // 3. Group nearby cities, then score every free window against every group.
  const skipped = new Set(input.skipped);
  const freeWindows = windows.filter((w) => !takenWindows.has(w.id) && !skipped.has(w.id) && !isPast(w));
  const freeCities = ranked.filter((w) => !placedCities.has(w.cityId)).map((w) => cities[w.cityId]);
  // Groups are sized to the usual free weekend, so most of them fit most weekends.
  const groups = groupNearby(home, freeCities, usualDays(freeWindows));

  /** Scores a trip by its main city's fare, weather and cost; every city on it adds its rank value. */
  const partsFor = (group: City[], w: TravelWindow, fare: number | null, cityFares: (number | null)[]): ScoreParts | null => {
    const city = group[0];
    const fit = fitScore(windowDays(w), bundleDays(home, group));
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
      rank: group.reduce((sum, c) => sum + rankOf(c), 0),
    };
    const feature = featureScore(parts, weights);
    return { ...parts, feature, total: feature * parts.rank, fare, high, cost };
  };

  const fares = groups.map((g) => freeWindows.map((w) => input.fareFor(g[0], w)));
  const grid = freeWindows.map((w, wi) => groups.map((g, gi) => partsFor(g, w, fares[gi][wi], fares[gi])));
  const picks = assignMax(grid.map((row) => row.map((p) => (p ? p.total : null))));

  // 4. Build the result, carrying over any planning already done for a city.
  const previous = new Map(input.trips.filter((t) => !isFixed(t)).map((t) => [t.cityId, t]));
  const trips = [...kept];
  const parts: Record<string, ScoreParts> = {};
  // Claim every picked group first, so filling one weekend never takes a city another weekend got.
  picks.forEach((gi) => gi >= 0 && groups[gi].forEach((c) => placedCities.add(c.id)));
  picks.forEach((gi, wi) => {
    if (gi < 0) return;
    const w = freeWindows[wi];
    const group = [...groups[gi]];
    // A longer weekend than the group needs takes more nearby cities, best-ranked first.
    for (const c of freeCities) {
      if (placedCities.has(c.id) || distanceKm(group[0], c) > NEARBY_KM) continue;
      if (bundleDays(home, [...group, c]) > windowDays(w)) continue;
      group.push(c);
      placedCities.add(c.id);
    }
    const city = group[0];
    const before = previous.get(city.id);
    const also = group.slice(1).map((c) => c.id);
    trips.push({
      ...(before && before.windowId === w.id ? before : {}),
      id: `${w.id}:${city.id}`,
      windowId: w.id,
      cityId: city.id,
      also: also.length ? also : undefined,
      status: "idea",
      locked: false,
    });
    parts[w.id] = group.length === groups[gi].length ? grid[wi][gi]! : (partsFor(group, w, fares[gi][wi], fares[gi]) ?? grid[wi][gi]!);
  });

  // Score the fixed trips too, so the board can explain every row.
  for (const t of kept) {
    const w = windowById.get(t.windowId)!;
    const group = tripCityIds(t)
      .map((id) => cities[id])
      .filter(Boolean);
    const allFares = windows.map((x) => input.fareFor(group[0], x));
    const fare = input.fareFor(group[0], w);
    const p = partsFor(group, w, fare, allFares);
    if (p) parts[w.id] = p;
  }

  const order = new Map(windows.map((w, i) => [w.id, i]));
  trips.sort((a, b) => (order.get(a.windowId) ?? 0) - (order.get(b.windowId) ?? 0));
  const bench: BenchEntry[] = ranked
    .filter((w) => !placedCities.has(w.cityId))
    .map((w) => {
      const city = cities[w.cityId];
      if (freeWindows.length === 0) return { cityId: city.id, reason: "no-windows" };
      const needs = daysNeeded(home, city);
      const fits = freeWindows.some((x) => windowDays(x) >= needs);
      return fits ? { cityId: city.id, reason: "outranked" } : { cityId: city.id, reason: "too-short", needs };
    });
  return { trips, parts, unplaced: bench.map((b) => b.cityId), bench };
}

/** The most common length among these windows (the longer one on a tie), or 0 with none. */
function usualDays(windows: TravelWindow[]): number {
  const counts = new Map<number, number>();
  for (const w of windows) counts.set(windowDays(w), (counts.get(windowDays(w)) ?? 0) + 1);
  let best = 0;
  let most = 0;
  for (const [days, n] of counts) if (n > most || (n === most && days > best)) [best, most] = [days, n];
  return best;
}
