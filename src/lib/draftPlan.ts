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

/** Long-haul: beyond this the flight itself eats about a day each way. */
export const FAR_KM = 3000;

export function isFar(home: City, city: City): boolean {
  return distanceKm(home, city) > FAR_KM;
}

/** Days spent getting there and back: two on a long-haul trip, none otherwise. */
export function travelDays(home: City, city: City): number {
  return isFar(home, city) ? 2 : 0;
}

/**
 * Days a city takes: 3 for London and Paris, 2 for other big cities, 1 for
 * the rest (the guide's `min_stay_days`), plus the travel days of a long-haul trip.
 */
export function minDaysFor(home: City, city: City): number {
  return (city.minStay ?? 1) + travelDays(home, city);
}

/** Two cities this close (about three hours by train or bus) can share a weekend. */
export const NEARBY_KM = 300;

/** Days a weekend visiting all these cities takes. The first is the main city; the rest are nearby. */
export function bundleDays(home: City, cities: City[]): number {
  if (cities.length === 0) return 0;
  return travelDays(home, cities[0]) + cities.reduce((sum, c) => sum + (c.minStay ?? 1), 0);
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
