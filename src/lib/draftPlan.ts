/**
 * First-draft semester plan: put wishlist cities into free windows.
 *
 * This is a simple greedy pass so onboarding can end on something real. The
 * Phase 2 optimizer (assignment problem scored on fare, weather and fit)
 * replaces it; both return the same Trip rows.
 */
import type { City, Trip, TravelWindow, WishlistItem } from "./model";
import { sortWindows, windowDays } from "./windows";

const EARTH_KM = 6371;

/** Great-circle distance in km. */
export function distanceKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Beyond this, a city needs a 4 to 5 day window to be worth the travel time. */
export const FAR_KM = 1100;

export function isFar(home: City, city: City): boolean {
  return distanceKm(home, city) > FAR_KM;
}

/** Shortest window a city should get from this home base. */
export function minDaysFor(home: City, city: City): number {
  return Math.max(isFar(home, city) ? 4 : 2, city.minStay ?? 1);
}

/**
 * Assigns cities to windows in wishlist order.
 * A pinned city takes its pinned window first. Then each city, best-ranked
 * first, takes the earliest free window that is long enough for it. Cities
 * that fit nowhere are left out; `existing` trips are kept as they are.
 */
export function draftPlan(
  windows: TravelWindow[],
  wishlist: WishlistItem[],
  cities: Record<string, City>,
  home: City,
  existing: Trip[] = [],
): Trip[] {
  const ordered = sortWindows(windows);
  const validIds = new Set(ordered.map((w) => w.id));
  const kept = existing.filter((t) => validIds.has(t.windowId) && cities[t.cityId]);
  const taken = new Set(kept.map((t) => t.windowId));
  const placed = new Set(kept.map((t) => t.cityId));
  const trips = [...kept];

  const ranked = [...wishlist].filter((w) => cities[w.cityId]).sort((a, b) => a.rank - b.rank);
  const place = (cityId: string, windowId: string) => {
    trips.push({ id: `${windowId}:${cityId}`, windowId, cityId, status: "idea" });
    taken.add(windowId);
    placed.add(cityId);
  };

  for (const item of ranked) {
    const pinned = item.pin?.windowId;
    if (pinned && validIds.has(pinned) && !taken.has(pinned) && !placed.has(item.cityId)) {
      place(item.cityId, pinned);
    }
  }

  for (const item of ranked) {
    if (placed.has(item.cityId)) continue;
    const need = minDaysFor(home, cities[item.cityId]);
    const fit = ordered.find((w) => !taken.has(w.id) && windowDays(w) >= need);
    if (fit) place(item.cityId, fit.id);
  }

  const order = new Map(ordered.map((w, i) => [w.id, i]));
  return trips.sort((a, b) => (order.get(a.windowId) ?? 0) - (order.get(b.windowId) ?? 0));
}
