/**
 * Fare cache logic. The app never asks an airline API for a live price; it
 * reads the cheapest fares a nightly job stored from the Travelpayouts
 * (Aviasales) API, shows each with the day it was seen, and flags the ones
 * well under the usual price for the route. Booking happens on the airline
 * or search site, where the live price is. These helpers work the same on a
 * quote list from Postgres or from the seeded sample.
 */
import { addDays, diffDays } from "./dates";
import type { FareQuote, ISODate, TravelWindow } from "./model";

export const fareKey = (q: Pick<FareQuote, "origin" | "destination" | "departDate" | "returnDate">) =>
  `${q.origin}|${q.destination}|${q.departDate}|${q.returnDate}`;

/** Combines two quote lists, keeping the most recently fetched price for each route and date pair. */
export function mergeQuotes(existing: FareQuote[], incoming: FareQuote[]): FareQuote[] {
  const byKey = new Map<string, FareQuote>();
  for (const q of [...existing, ...incoming]) {
    const k = fareKey(q);
    const prev = byKey.get(k);
    if (!prev || q.fetchedAt > prev.fetchedAt) byKey.set(k, q);
  }
  return [...byKey.values()];
}

/** A quote older than this should be refreshed, and is shown as old. */
export const FRESH_DAYS = 3;

export function ageInDays(q: FareQuote, now: Date): number {
  return (now.getTime() - Date.parse(q.fetchedAt)) / 86_400_000;
}

export function isStale(q: FareQuote, now: Date, maxAgeDays = FRESH_DAYS): boolean {
  return ageInDays(q, now) > maxAgeDays;
}

/** Route and date pairs the nightly job should fetch again, oldest first. */
export function refreshQueue(quotes: FareQuote[], now: Date, limit = 200): FareQuote[] {
  return quotes
    .filter((q) => isStale(q, now) && q.departDate >= now.toISOString().slice(0, 10))
    .sort((a, b) => (a.fetchedAt < b.fetchedAt ? -1 : 1))
    .slice(0, limit);
}

/** A fare is a good deal when it is at least this far under the route's usual price. */
export const DEAL_SHARE = 0.85;

/** The fare for a trip, set against what the route usually costs. */
export interface Deal {
  quote: FareQuote;
  /** The route's usual round trip on that day of the week: the middle of the fares seen. */
  usual: number | null;
  /** Euros under the usual price; 0 when it is not under. */
  saving: number;
  good: boolean;
}

/** Fast lookups over a quote list: the cheapest fare per route and departure day. */
/** Nights away on a round trip. */
const nightsOf = (q: Pick<FareQuote, "departDate" | "returnDate">) => diffDays(q.departDate, q.returnDate);

/**
 * How far a fare's trip may be from the trip you want and still count: a day
 * either way. The cache keeps the cheapest round trip per departure day, which
 * can be a two-week trip; that price says nothing about a weekend.
 */
export const LENGTH_SLACK = 1;

const fits = (q: FareQuote, nights: number | undefined) => nights === undefined || Math.abs(nightsOf(q) - nights) <= LENGTH_SLACK;

const cheapestOf = (quotes: FareQuote[] | undefined, nights: number | undefined): FareQuote | null => {
  let best: FareQuote | null = null;
  for (const q of quotes ?? []) if (fits(q, nights) && (!best || q.price < best.price)) best = q;
  return best;
};

/** A window's trip length in nights, if it has an end. */
const windowNights = (w: Pick<TravelWindow, "start"> & Partial<Pick<TravelWindow, "end">>) => (w.end ? diffDays(w.start, w.end) : undefined);

export class FareIndex {
  private byDay = new Map<string, FareQuote[]>();
  private byWeekday = new Map<string, FareQuote[]>();

  constructor(quotes: FareQuote[]) {
    for (const q of quotes) {
      const day = `${q.origin}|${q.destination}|${q.departDate}`;
      // Weekends cost more than midweek, so "usual" compares like with like: the same day of the week.
      const weekday = `${q.origin}|${q.destination}|${new Date(`${q.departDate}T00:00:00Z`).getUTCDay()}`;
      for (const [map, key] of [
        [this.byDay, day],
        [this.byWeekday, weekday],
      ] as const) {
        const list = map.get(key);
        if (list) list.push(q);
        else map.set(key, [q]);
      }
    }
  }

  /** Cheapest round trip leaving on that day, if one is cached; of about `nights` nights when given. */
  on(origin: string, destination: string, departDate: ISODate, nights?: number): FareQuote | null {
    return cheapestOf(this.byDay.get(`${origin}|${destination}|${departDate}`), nights);
  }

  /**
   * The fare for a window: leaving on its first day, for about as many nights
   * as the window has. If that day is missing, the nearest cached day within
   * one day either side.
   */
  forWindow(origin: string, destination: string, w: Pick<TravelWindow, "start"> & Partial<Pick<TravelWindow, "end">>): FareQuote | null {
    const n = windowNights(w);
    return this.on(origin, destination, w.start, n) ?? this.on(origin, destination, addDays(w.start, -1), n) ?? this.on(origin, destination, addDays(w.start, 1), n);
  }

  /** One entry per day in the range, null where nothing is cached; of about `nights` nights when given. */
  calendar(origin: string, destination: string, from: ISODate, to: ISODate, nights?: number): { date: ISODate; quote: FareQuote | null }[] {
    const out: { date: ISODate; quote: FareQuote | null }[] = [];
    for (let d = from; d <= to; d = addDays(d, 1)) out.push({ date: d, quote: this.on(origin, destination, d, nights) });
    return out;
  }

  /**
   * The route's usual round trip leaving on that day of the week, for trips
   * of about `nights` nights when given: the median of every such fare seen,
   * or null with fewer than three.
   */
  usualFor(origin: string, destination: string, departDate: ISODate, nights?: number): number | null {
    const day = new Date(`${departDate}T00:00:00Z`).getUTCDay();
    const prices = (this.byWeekday.get(`${origin}|${destination}|${day}`) ?? [])
      .filter((q) => fits(q, nights))
      .map((q) => q.price)
      .sort((a, b) => a - b);
    if (prices.length < 3) return null;
    const mid = Math.floor(prices.length / 2);
    return Math.round(prices.length % 2 ? prices[mid] : (prices[mid - 1] + prices[mid]) / 2);
  }

  /** The window's fare, and whether it is a good deal against the usual price for a trip that long. */
  dealFor(origin: string, destination: string, w: Pick<TravelWindow, "start"> & Partial<Pick<TravelWindow, "end">>): Deal | null {
    const quote = this.forWindow(origin, destination, w);
    if (!quote) return null;
    const usual = this.usualFor(origin, destination, quote.departDate, windowNights(w));
    const good = usual !== null && quote.price <= usual * DEAL_SHARE;
    return { quote, usual, saving: usual !== null ? Math.max(0, usual - quote.price) : 0, good };
  }

  /** The window with the lowest fare for this route, for "cheapest the weekend of..." nudges. */
  cheapestWindow<T extends Pick<TravelWindow, "start"> & Partial<Pick<TravelWindow, "end">>>(
    origin: string,
    destination: string,
    windows: T[],
  ): { window: T; quote: FareQuote } | null {
    let best: { window: T; quote: FareQuote } | null = null;
    for (const w of windows) {
      const quote = this.forWindow(origin, destination, w);
      if (quote && (!best || quote.price < best.quote.price)) best = { window: w, quote };
    }
    return best;
  }
}
