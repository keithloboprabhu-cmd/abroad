/**
 * The fares a semester needs, as the query string the app sends to its own
 * /api/fares route, and the server's check of that query. Shared so both ends
 * agree on the limits.
 *
 * The query names each free weekend by its exact dates: the fare cache is
 * looked up trip by trip, because the cheapest fare on a day is often for a
 * much longer trip than a weekend.
 */
import { CITIES, CITY_LIST } from "@/data/cities";
import { addDays } from "./dates";
import { tripCityIds, type ISODate, type Semester, type Trip, type TravelWindow, type WishlistItem } from "./model";

/** Most destinations one request may ask for. Matches the watch_fares function. */
export const MAX_DESTINATIONS = 60;
/** Most weekends one request may ask for. Matches the watch_fares function. */
export const MAX_WINDOWS = 40;
/** Longest trip, in nights. Matches the fare_watch table. */
export const MAX_NIGHTS = 21;
/** Fares this many days either side of a weekend, for "leaving a day earlier is cheaper". */
export const AROUND_DAYS = 3;

export interface FareTrip {
  start: ISODate;
  end: ISODate;
}

export interface FareQuery {
  origin: string;
  destinations: string[];
  /** Each weekend's dates, earliest first. */
  windows: FareTrip[];
}

interface PlanSlice {
  semester: Semester | null;
  wishlist: WishlistItem[];
  trips: Trip[];
  windows: Pick<TravelWindow, "id" | "start" | "end">[];
  skipped: string[];
  clock: ISODate | null;
}

/**
 * What to ask for: home to every wishlist and trip city, on every free
 * weekend that hasn't ended. Null for the demo (it runs on a fixed clock and
 * sample fares) and before a home base exists. Pass "" as today to skip the
 * date check (during render, where reading the clock is not allowed).
 */
export function fareQueryFor(s: PlanSlice, today: ISODate): FareQuery | null {
  if (s.clock || !s.semester) return null;
  const home = CITIES[s.semester.cityId];
  if (!home) return null;
  const ids = [...s.wishlist.map((w) => w.cityId), ...s.trips.flatMap(tripCityIds)];
  const destinations = [...new Set(ids.map((id) => CITIES[id]?.code).filter((c): c is string => Boolean(c) && c !== home.code))].sort();
  const skipped = new Set(s.skipped);
  const windows = s.windows
    .filter((w) => !skipped.has(w.id) && w.end >= today && w.end >= w.start)
    .map((w) => ({ start: w.start, end: w.end }))
    .sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0))
    .slice(0, MAX_WINDOWS);
  return { origin: home.code, destinations: destinations.slice(0, MAX_DESTINATIONS), windows };
}

export function fareQueryString(q: FareQuery): string {
  return new URLSearchParams({ from: q.origin, to: q.destinations.join(","), w: q.windows.map((w) => `${w.start}_${w.end}`).join(",") }).toString();
}

/** The departure days to read from the cache: every weekend, a few days either side. */
export function readRange(q: FareQuery): { from: ISODate; to: ISODate } | null {
  if (q.windows.length === 0) return null;
  return { from: addDays(q.windows[0].start, -AROUND_DAYS), to: addDays(q.windows[q.windows.length - 1].start, AROUND_DAYS) };
}

const CODES = new Set(CITY_LIST.map((c) => c.code));
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const dayNumber = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 86_400_000;
const isDay = (iso: string) => ISO.test(iso) && !Number.isNaN(dayNumber(iso));

/** The server's reading of a query string: only the app's own cities, sane weekends. */
export function parseFareQuery(params: URLSearchParams): FareQuery | { error: string } {
  const origin = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  const w = params.get("w") ?? "";
  if (!CODES.has(origin)) return { error: "from must be one of the app's city codes" };
  const destinations = to ? [...new Set(to.split(","))] : [];
  if (destinations.length > MAX_DESTINATIONS) return { error: `at most ${MAX_DESTINATIONS} destinations` };
  if (destinations.some((d) => !CODES.has(d) || d === origin)) return { error: "to must list the app's city codes, other than from" };

  const pairs = w ? [...new Set(w.split(","))] : [];
  if (pairs.length > MAX_WINDOWS) return { error: `at most ${MAX_WINDOWS} weekends` };
  const windows: FareTrip[] = [];
  for (const p of pairs) {
    const [start, end, extra] = p.split("_");
    if (extra !== undefined || !start || !end || !isDay(start) || !isDay(end)) return { error: "w must list weekends as start_end dates" };
    const nights = dayNumber(end) - dayNumber(start);
    if (nights < 0 || nights > MAX_NIGHTS) return { error: `each weekend must last 0 to ${MAX_NIGHTS} nights` };
    windows.push({ start, end });
  }
  windows.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
  return { origin, destinations: destinations.sort(), windows };
}
