/**
 * The fares a semester needs, as the query string the app sends to its own
 * /api/fares route, and the server's check of that query. Shared so both ends
 * agree on the limits.
 */
import { CITIES, CITY_LIST } from "@/data/cities";
import { addDays } from "./dates";
import { tripCityIds, type ISODate, type Semester, type Trip, type WishlistItem } from "./model";

/** Most destinations one request may ask for. Matches the watch_fares function. */
export const MAX_DESTINATIONS = 60;
/** Longest date span one request may cover, in days. Matches the watch_fares function. */
export const MAX_SPAN_DAYS = 400;
/** Fares from a few days before the semester, for a trip right at the start. */
export const LEAD_DAYS = 4;

export interface FareQuery {
  origin: string;
  destinations: string[];
  start: ISODate;
  end: ISODate;
}

interface PlanSlice {
  semester: Semester | null;
  wishlist: WishlistItem[];
  trips: Trip[];
  clock: ISODate | null;
}

/**
 * What to ask for: home to every wishlist and trip city, over the semester.
 * Null for the demo (it runs on a fixed clock and sample fares), before a home
 * base exists, and once the semester is over.
 */
export function fareQueryFor(s: PlanSlice, today: ISODate): FareQuery | null {
  if (s.clock || !s.semester) return null;
  const home = CITIES[s.semester.cityId];
  if (!home || s.semester.end < today) return null;
  const ids = [...s.wishlist.map((w) => w.cityId), ...s.trips.flatMap(tripCityIds)];
  const destinations = [...new Set(ids.map((id) => CITIES[id]?.code).filter((c): c is string => Boolean(c) && c !== home.code))].sort();
  return { origin: home.code, destinations: destinations.slice(0, MAX_DESTINATIONS), start: addDays(s.semester.start, -LEAD_DAYS), end: s.semester.end };
}

export function fareQueryString(q: FareQuery): string {
  return new URLSearchParams({ from: q.origin, to: q.destinations.join(","), start: q.start, end: q.end }).toString();
}

const CODES = new Set(CITY_LIST.map((c) => c.code));
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const dayNumber = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 86_400_000;

/** The server's reading of a query string: only the app's own cities, a sane date span. */
export function parseFareQuery(params: URLSearchParams): FareQuery | { error: string } {
  const origin = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  const start = params.get("start") ?? "";
  const end = params.get("end") ?? "";
  if (!CODES.has(origin)) return { error: "from must be one of the app's city codes" };
  const destinations = to ? [...new Set(to.split(","))] : [];
  if (destinations.length > MAX_DESTINATIONS) return { error: `at most ${MAX_DESTINATIONS} destinations` };
  if (destinations.some((d) => !CODES.has(d) || d === origin)) return { error: "to must list the app's city codes, other than from" };
  if (!ISO.test(start) || !ISO.test(end) || Number.isNaN(dayNumber(start)) || Number.isNaN(dayNumber(end))) return { error: "start and end must be dates" };
  const span = dayNumber(end) - dayNumber(start);
  if (span < 0 || span > MAX_SPAN_DAYS) return { error: `end must fall 0 to ${MAX_SPAN_DAYS} days after start` };
  return { origin, destinations: destinations.sort(), start, end };
}
