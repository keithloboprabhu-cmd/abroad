/**
 * City catalog: every place you can live in or put on a wishlist.
 *
 * Built from the knowledge base index (src/kb/index.generated.json), which
 * `npm run kb:index` writes from data/catalog.json, the climate data and the
 * researched guides. Temperatures are five-year monthly average highs.
 */
import type { KbIndexEntry } from "@kb/schema";
import type { AccentName } from "@/design/tokens";
import index from "@/kb/index.generated.json";
import { tripCityIds, type City, type Trip } from "@/lib/model";

export const KB_INDEX = index as KbIndexEntry[];

/** Hand-picked where a city has a strong color of its own; the rest cycle. */
const ACCENT_OVERRIDE: Record<string, AccentName> = {
  london: "coral",
  edinburgh: "lilac",
  dublin: "mint",
  rome: "coral",
  paris: "sky",
  barcelona: "sunflower",
  amsterdam: "sunflower",
  lisbon: "mint",
};
const CYCLE: AccentName[] = ["sky", "coral", "sunflower", "mint", "lilac"];

/** A mild default for the rare city whose climate has not been fetched yet. */
const NO_CLIMATE = Array<number>(12).fill(18);

const costLevel = (tier: number): 1 | 2 | 3 => (tier <= 2 ? 1 : tier === 3 ? 2 : 3);

export const CITY_LIST: City[] = KB_INDEX.map((c, i) => ({
  id: c.id,
  name: c.name,
  country: c.country,
  lat: c.lat,
  lon: c.lng,
  tz: c.timezone,
  airports: c.airports,
  code: c.fare_code,
  costLevel: costLevel(c.budget_tier),
  // Whole degrees: the board and labels show these as they are.
  highs: c.climate?.high.map(Math.round) ?? NO_CLIMATE,
  rainDays: c.climate?.rain_days,
  accent: ACCENT_OVERRIDE[c.id] ?? CYCLE[i % CYCLE.length],
  region: c.region,
  aliases: c.aliases,
  kbStatus: c.status,
  budgetTier: c.budget_tier,
  minStay: c.min_stay_days,
  bestMonths: c.best_months,
  avoidMonths: c.avoid_months,
  tags: c.trip_tags,
  kb: c.guide && {
    tagline: c.guide.tagline,
    currency: c.guide.currency,
    idealStay: c.guide.ideal_stay_days,
    dailyBudget: c.guide.daily_budget,
    hostelBed: c.guide.hostel_bed,
    costsCurrency: c.guide.costs_currency,
    touristTax: c.guide.tourist_tax,
    touristTaxCurrency: c.guide.tourist_tax_currency ?? c.guide.currency,
    airportTransfer: c.guide.airport_transfer,
    quality: c.guide.quality,
    lastResearched: c.guide.last_researched,
  },
}));

export const CITIES: Record<string, City> = Object.fromEntries(CITY_LIST.map((c) => [c.id, c]));

/** Catalog regions in the order they are browsed. */
export const REGIONS: string[] = [...new Set(CITY_LIST.map((c) => c.region ?? "Other"))];

/** "Bruges + Ghent": every city a trip visits, main one first. */
export function tripTitle(t: Pick<Trip, "cityId" | "also">): string {
  return tripCityIds(t)
    .map((id) => CITIES[id]?.name)
    .filter(Boolean)
    .join(" + ");
}
