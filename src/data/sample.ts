/**
 * Sample fares and weather until the fare cache lands in Phase 2.
 * These are plausible stand-ins, not live data; the UI says so wherever a
 * price appears.
 */
import { month } from "@/lib/dates";
import { distanceKm } from "@/lib/draftPlan";
import type { City, TravelWindow } from "@/lib/model";

/** When the sample fares were "fetched". Every price shows this date. */
export const faresFetchedAt = "2026-11-22";

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

/** Sample return fare in EUR. Grows with distance; stable for a given city and window. */
export function sampleFare(home: City, city: City, w: Pick<TravelWindow, "start">): number {
  const base = 24 + distanceKm(home, city) * 0.046;
  return Math.round(base * (0.84 + 0.36 * hash(`${home.id}:${city.id}:${w.start}`)));
}

/** Average high in °C for the window's month. */
export function sampleHigh(city: City, w: Pick<TravelWindow, "start">): number {
  return city.highs[month(w.start)];
}
