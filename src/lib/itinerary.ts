/**
 * Day-by-day itineraries. Travel times are estimates from straight-line
 * distance, not routed directions; routing joins in a later phase.
 */
import { distanceKm } from "./draftPlan";
import type { Place, TripStop } from "./model";

export interface Leg {
  mode: "walk" | "transit";
  minutes: number;
  km: number;
}

/** Streets are never straight: real routes run about 30% longer than the crow flies. */
const DETOUR = 1.3;
/** Past this, most people take transit. */
const WALK_LIMIT_KM = 2.2;

/** Estimated time between two places: a walk if it is close, transit if not. */
export function legBetween(a: { lat: number; lon: number }, b: { lat: number; lon: number }): Leg {
  const km = distanceKm(a, b) * DETOUR;
  if (km <= WALK_LIMIT_KM) return { mode: "walk", minutes: Math.max(1, Math.round((km / 4.8) * 60)), km };
  // Transit: a wait plus roughly 18 km/h door to door.
  return { mode: "transit", minutes: Math.round(8 + (km / 18) * 60), km };
}

/** Minutes of sightseeing a day can hold. The first and last days are half days. */
export function dayCapacity(day: number, days: number): number {
  if (days <= 2) return 240;
  if (day === 1) return 200;
  if (day === days) return 160;
  return 420;
}

/**
 * Spreads places over the trip's days.
 * Orders them as a nearest-neighbour walk starting from the westernmost place
 * (so each day stays in one part of town), then fills each day up to its
 * capacity, counting time on site plus travel between stops. Anything that
 * does not fit is left off rather than crammed in.
 */
export function autoItinerary(places: Place[], days: number): TripStop[] {
  if (places.length === 0 || days < 1) return [];
  const remaining = [...places].sort((a, b) => a.lon - b.lon);
  const route: Place[] = [remaining.shift()!];
  while (remaining.length) {
    const last = route[route.length - 1];
    let best = 0;
    for (let i = 1; i < remaining.length; i++) {
      if (distanceKm(last, remaining[i]) < distanceKm(last, remaining[best])) best = i;
    }
    route.push(remaining.splice(best, 1)[0]);
  }

  const stops: TripStop[] = [];
  let day = 1;
  let used = 0;
  let order = 0;
  let prev: Place | null = null;
  for (const place of route) {
    for (;;) {
      const travel = prev && order > 0 ? legBetween(prev, place).minutes : 0;
      const need = travel + place.minutes;
      if (used + need <= dayCapacity(day, days) || order === 0) {
        stops.push({ day, order, placeId: place.id });
        used += need;
        order++;
        prev = place;
        break;
      }
      day++;
      used = 0;
      order = 0;
      if (day > days) return stops;
    }
  }
  return stops;
}

export interface DayPlan {
  day: number;
  items: { place: Place; stop: TripStop; leg: Leg | null }[];
  /** Time on site plus travel. */
  minutes: number;
}

/** Groups stops by day in order, with the travel leg into each stop. */
export function dayPlans(stops: TripStop[], places: Place[], days: number): DayPlan[] {
  const byId = new Map(places.map((p) => [p.id, p]));
  return Array.from({ length: days }, (_, i) => {
    const day = i + 1;
    const todays = stops
      .filter((s) => s.day === day && byId.has(s.placeId))
      .sort((a, b) => a.order - b.order);
    let minutes = 0;
    const items = todays.map((stop, j) => {
      const place = byId.get(stop.placeId)!;
      const leg = j > 0 ? legBetween(byId.get(todays[j - 1].placeId)!, place) : null;
      minutes += place.minutes + (leg?.minutes ?? 0);
      return { place, stop, leg };
    });
    return { day, items, minutes };
  });
}

/** Renumbers `order` within each day so it runs 0, 1, 2... */
export function normalizeStops(stops: TripStop[]): TripStop[] {
  const out: TripStop[] = [];
  const days = [...new Set(stops.map((s) => s.day))].sort((a, b) => a - b);
  for (const day of days) {
    stops
      .filter((s) => s.day === day)
      .sort((a, b) => a.order - b.order)
      .forEach((s, i) => out.push({ ...s, order: i }));
  }
  return out;
}

/** "2 h 15 min", "45 min". */
export function formatMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}
