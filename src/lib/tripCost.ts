/**
 * A rough all-in cost for a trip, so the budget and the optimizer have a
 * number to work with before you book anything. All amounts are in EUR.
 */
import type { City, LodgingBand } from "./model";

/** Food, transit and tickets per day, by how expensive the city is. */
export const DAILY_SPEND: Record<1 | 2 | 3, number> = { 1: 35, 2: 50, 3: 65 };

/** The same, by the knowledge base's five budget tiers. */
export const DAILY_SPEND_BY_TIER: Record<number, number> = { 1: 28, 2: 38, 3: 50, 4: 62, 5: 78 };

/** Fare to assume when none is cached. */
export const UNKNOWN_FARE = 120;

export interface CostBreakdown {
  flights: number;
  stay: number;
  daily: number;
  total: number;
  nights: number;
}

/** `nightly` is the price per night of wherever you plan to stay. */
export function estimateTripCost(city: City, days: number, fare: number | null, nightly: number): CostBreakdown {
  const nights = Math.max(1, days - 1);
  const flights = fare ?? UNKNOWN_FARE;
  const stay = nights * nightly;
  const daily = days * (DAILY_SPEND_BY_TIER[city.budgetTier ?? 0] ?? DAILY_SPEND[city.costLevel]);
  return { flights, stay, daily, total: Math.round(flights + stay + daily), nights };
}

/** The cheapest hostel bed among a city's neighborhoods: the default assumption. */
export function cheapestBed(bands: LodgingBand[]): number {
  return bands.length ? Math.min(...bands.map((b) => b.hostel)) : 30;
}
