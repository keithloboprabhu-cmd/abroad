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
  /** Food, local transport and sights. */
  daily: number;
  /** The city's tourist tax on the stay. */
  tax: number;
  /** Airport to town and back, at both ends where the price is known. */
  transfers: number;
  total: number;
  nights: number;
}

/** Costs the knowledge base adds on top of flights, a bed and daily spending. */
export interface CostExtras {
  /** Daily spending without lodging, when the city's guide gives one. */
  dailySpend?: number;
  tax?: number;
  transfers?: number;
}

/** `nightly` is the price per night of wherever you plan to stay. */
export function estimateTripCost(city: City, days: number, fare: number | null, nightly: number, extras: CostExtras = {}): CostBreakdown {
  const nights = Math.max(1, days - 1);
  const flights = fare ?? UNKNOWN_FARE;
  const stay = nights * nightly;
  const perDay = extras.dailySpend ?? DAILY_SPEND_BY_TIER[city.budgetTier ?? 0] ?? DAILY_SPEND[city.costLevel];
  const daily = Math.round(days * perDay);
  const tax = Math.round(extras.tax ?? 0);
  const transfers = Math.round(extras.transfers ?? 0);
  return { flights, stay, daily, tax, transfers, total: Math.round(flights + stay + daily + tax + transfers), nights };
}

/** The cheapest hostel bed among a city's neighborhoods: the default assumption. */
export function cheapestBed(bands: LodgingBand[]): number {
  return bands.length ? Math.min(...bands.map((b) => b.hostel)) : 30;
}

/** The cheapest private room in the city's neighborhoods; with none listed, the bed fallback. */
export function cheapestRoom(bands: LodgingBand[]): number {
  return bands.length ? Math.min(...bands.map((b) => b.privateRoom)) : cheapestBed(bands);
}
