/**
 * Sample fare cache and weather until the real fare cache is connected.
 * The quotes have the same shape as rows in the `fare_cache` table, so the
 * rest of the app cannot tell the difference. They are plausible stand-ins,
 * not live data, and the UI says so wherever a price appears.
 */
import { CITY_LIST } from "@/data/cities";
import { addDays, month, weekday } from "@/lib/dates";
import { distanceKm } from "@/lib/draftPlan";
import { FareIndex } from "@/lib/fares";
import { rainComfort, temperatureComfort } from "@/kb/climate";
import type { City, FareQuote, ISODate, TravelWindow } from "@/lib/model";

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

// Fridays cost more to leave on; midweek is cheapest.
const BY_WEEKDAY = [0.86, 0.82, 0.85, 1.0, 1.22, 1.05, 0.95];

/** School holidays push prices up. */
function season(day: ISODate): number {
  const md = day.slice(5);
  if (md >= "03-24" && md <= "04-06") return 1.3; // Easter
  if (md >= "12-18" || md <= "01-04") return 1.35; // winter holidays
  return 1;
}

/** One sample quote per destination and departure day across the range. */
export function sampleQuotes(home: City, from: ISODate, to: ISODate): FareQuote[] {
  const quotes: FareQuote[] = [];
  for (const city of CITY_LIST) {
    if (city.id === home.id) continue;
    const base = 24 + distanceKm(home, city) * 0.046;
    for (let d = addDays(from, -4); d <= to; d = addDays(d, 1)) {
      const noise = 0.84 + 0.36 * hash(`${home.id}:${city.id}:${d}`);
      quotes.push({
        origin: home.code,
        destination: city.code,
        departDate: d,
        returnDate: addDays(d, 3),
        price: Math.round(base * BY_WEEKDAY[weekday(d)] * season(d) * noise),
        currency: "EUR",
        fetchedAt: `${faresFetchedAt}T03:00:00Z`,
      });
    }
  }
  return quotes;
}

let cached: { key: string; index: FareIndex } | null = null;

/** The fare index for a semester. Built once and reused. */
export function sampleFareIndex(home: City, from: ISODate, to: ISODate): FareIndex {
  const key = `${home.id}:${from}:${to}`;
  if (cached?.key !== key) cached = { key, index: new FareIndex(sampleQuotes(home, from, to)) };
  return cached.index;
}

/** Average high in °C for the window's month. */
export function sampleHigh(city: City, w: Pick<TravelWindow, "start">): number {
  return city.highs[month(w.start)];
}

/**
 * Weather comfort for the window's month, 0 to 1: temperature and rainy days,
 * nudged by the months the knowledge base marks best or to avoid.
 */
export function weatherComfort(city: City, w: Pick<TravelWindow, "start">): number {
  const m = month(w.start);
  const base = temperatureComfort(city.highs[m]) * (city.rainDays ? rainComfort(city.rainDays[m]) : 1);
  if (city.avoidMonths?.includes(m + 1)) return base * 0.8;
  if (city.bestMonths?.includes(m + 1)) return Math.min(1, base * 1.1);
  return base;
}
