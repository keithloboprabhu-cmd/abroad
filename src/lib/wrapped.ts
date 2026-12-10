/**
 * Semester stats: the numbers behind the home summary and Abroad Wrapped.
 * Pure functions over the plan, so they can be tested and reused anywhere.
 */
import { diffDays } from "./dates";
import { distanceKm } from "./draftPlan";
import { friendsIn } from "./friends";
import type { City, Friend, FriendPresence, ISODate, TravelWindow, Trip } from "./model";
import { sortWindows, windowDays } from "./windows";
import { tripCityIds } from "./model";

export interface NextTrip {
  trip: Trip;
  window: TravelWindow;
  city: City;
  /** Days until it starts. 0 means it starts today or is under way. */
  days: number;
}

export interface HomeStats {
  /** The next trip you have committed to, or failing that the next idea. */
  next: NextTrip | null;
  /** Upcoming windows with no committed trip. */
  windowsLeft: number;
  /** Countries you have been to this semester, beyond the one you live in. */
  countries: string[];
  citiesDone: number;
}

export function homeStats(home: City, windows: TravelWindow[], trips: Trip[], cities: Record<string, City>, today: ISODate): HomeStats {
  const byWindow = new Map(trips.map((t) => [t.windowId, t]));
  const upcoming = sortWindows(windows).filter((w) => w.end >= today);
  const candidates = upcoming.flatMap((w) => {
    const trip = byWindow.get(w.id);
    const city = trip && cities[trip.cityId];
    return trip && city && trip.status !== "done" ? [{ trip, window: w, city, days: Math.max(0, diffDays(today, w.start)) }] : [];
  });
  const next = candidates.find((c) => c.trip.status !== "idea") ?? candidates[0] ?? null;

  const done = trips.filter((t) => t.status === "done" && cities[t.cityId]);
  const countries = [...new Set(done.map((t) => cities[t.cityId].country))].filter((c) => c !== home.country);
  const committed = new Set(trips.filter((t) => t.status !== "idea").map((t) => t.windowId));
  return {
    next,
    windowsLeft: upcoming.filter((w) => !committed.has(w.id)).length,
    countries,
    citiesDone: new Set(done.flatMap(tripCityIds)).size,
  };
}

export interface WrappedInput {
  home: City;
  cities: Record<string, City>;
  windows: TravelWindow[];
  /** The trips to count: finished ones for the real thing, or the whole plan for a preview. */
  trips: Trip[];
  fareFor: (city: City, w: TravelWindow) => number | null;
  /** Logged spend per window, in the budget currency. */
  spentByWindow: Record<string, number>;
  friends: Friend[];
  presences: FriendPresence[];
}

export interface WrappedStats {
  trips: number;
  /** In the order you went. */
  cityIds: string[];
  /** Every country, including the one you lived in. */
  countries: string[];
  /** Round-trip distance, straight line. */
  km: number;
  daysAway: number;
  /** Total logged against these trips. */
  spent: number;
  farthest: { cityId: string; km: number } | null;
  cheapest: { cityId: string; fare: number } | null;
  longest: { cityId: string; days: number } | null;
  /** Friends who were in the same city as you on a trip. */
  friendsMet: { name: string; cityId: string }[];
}

export function wrappedStats(input: WrappedInput): WrappedStats {
  const { home, cities } = input;
  const windowById = new Map(input.windows.map((w) => [w.id, w]));
  const rows = input.trips
    .flatMap((t) => {
      const w = windowById.get(t.windowId);
      const city = cities[t.cityId];
      return w && city ? [{ t, w, city }] : [];
    })
    .sort((a, b) => (a.w.start < b.w.start ? -1 : 1));

  let km = 0;
  let daysAway = 0;
  let spent = 0;
  let farthest: WrappedStats["farthest"] = null;
  let cheapest: WrappedStats["cheapest"] = null;
  let longest: WrappedStats["longest"] = null;
  const friendsMet: WrappedStats["friendsMet"] = [];

  for (const { w, city } of rows) {
    const oneWay = distanceKm(home, city);
    km += oneWay * 2;
    const days = windowDays(w);
    daysAway += days;
    spent += input.spentByWindow[w.id] ?? 0;
    if (!farthest || oneWay > farthest.km) farthest = { cityId: city.id, km: Math.round(oneWay) };
    if (!longest || days > longest.days) longest = { cityId: city.id, days };
    const fare = input.fareFor(city, w);
    if (fare !== null && (!cheapest || fare < cheapest.fare)) cheapest = { cityId: city.id, fare };
    for (const spot of friendsIn(city.id, w, input.friends, input.presences)) {
      if (!friendsMet.some((f) => f.name === spot.friend.name && f.cityId === city.id)) {
        friendsMet.push({ name: spot.friend.name, cityId: city.id });
      }
    }
  }

  return {
    trips: rows.length,
    cityIds: [...new Set(rows.map((r) => r.city.id))],
    countries: [...new Set([home.country, ...rows.map((r) => r.city.country)])],
    km: Math.round(km),
    daysAway,
    spent,
    farthest,
    cheapest,
    longest,
    friendsMet,
  };
}

/** A plain-text version to share. */
export function wrappedText(home: City, cities: Record<string, City>, s: WrappedStats): string {
  if (s.trips === 0) return `My semester in ${home.name} is just getting started. Planned with Abroad!`;
  const names = s.cityIds.map((id) => cities[id]?.name ?? id);
  const list = names.length <= 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return [
    `My semester in ${home.name}: ${s.trips} ${s.trips === 1 ? "trip" : "trips"}, ${s.countries.length} ${s.countries.length === 1 ? "country" : "countries"}, ${s.km.toLocaleString("en-US")} km.`,
    `${list}.`,
    "Planned with Abroad!",
  ].join(" ");
}
