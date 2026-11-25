/**
 * Fare cache logic. The app never asks an airline API for a live price; it
 * reads cheapest-seen fares that a nightly job stored, and always shows when
 * each one was fetched. These helpers work the same on a quote list from
 * Postgres or from the seeded sample.
 */
import { addDays } from "./dates";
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

/** Fast lookups over a quote list: the cheapest fare per route and departure day. */
export class FareIndex {
  private cheapest = new Map<string, FareQuote>();

  constructor(quotes: FareQuote[]) {
    for (const q of quotes) {
      const k = `${q.origin}|${q.destination}|${q.departDate}`;
      const prev = this.cheapest.get(k);
      if (!prev || q.price < prev.price) this.cheapest.set(k, q);
    }
  }

  /** Cheapest round trip leaving on that day, if one is cached. */
  on(origin: string, destination: string, departDate: ISODate): FareQuote | null {
    return this.cheapest.get(`${origin}|${destination}|${departDate}`) ?? null;
  }

  /**
   * The fare for a window: leaving on its first day. If that exact day is
   * missing from the cache, the nearest cached day within one day either side.
   */
  forWindow(origin: string, destination: string, w: Pick<TravelWindow, "start">): FareQuote | null {
    return (
      this.on(origin, destination, w.start) ??
      this.on(origin, destination, addDays(w.start, -1)) ??
      this.on(origin, destination, addDays(w.start, 1))
    );
  }

  /** One entry per day in the range, null where nothing is cached. */
  calendar(origin: string, destination: string, from: ISODate, to: ISODate): { date: ISODate; quote: FareQuote | null }[] {
    const out: { date: ISODate; quote: FareQuote | null }[] = [];
    for (let d = from; d <= to; d = addDays(d, 1)) out.push({ date: d, quote: this.on(origin, destination, d) });
    return out;
  }

  /** The window with the lowest fare for this route, for "cheapest the weekend of..." nudges. */
  cheapestWindow<T extends Pick<TravelWindow, "start">>(origin: string, destination: string, windows: T[]): { window: T; quote: FareQuote } | null {
    let best: { window: T; quote: FareQuote } | null = null;
    for (const w of windows) {
      const quote = this.forWindow(origin, destination, w);
      if (quote && (!best || quote.price < best.quote.price)) best = { window: w, quote };
    }
    return best;
  }
}
