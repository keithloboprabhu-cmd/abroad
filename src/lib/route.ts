/**
 * Turns a pile of places into days: a short loop through them, split into
 * contiguous runs so each day stays in one part of town, balanced against
 * how much each day can hold, then tidied so nothing lands on a day it is
 * closed. Distances are straight-line estimates; see legBetween.
 */
import { addDays } from "./dates";
import { distanceKm } from "./draftPlan";
import { dayCapacity, legBetween } from "./itinerary";
import type { ISODate, Place, TripStop } from "./model";
import { closedOn, parseHours } from "./openingHours";

export interface Point {
  lat: number;
  lon: number;
}

const cost = (a: Point, b: Point) => distanceKm(a, b);

/** Length of a path, optionally starting at `from` and returning there. */
function pathLength(order: Point[], from: Point | null, back: boolean): number {
  let total = 0;
  let prev = from;
  for (const p of order) {
    if (prev) total += cost(prev, p);
    prev = p;
  }
  if (back && from && prev) total += cost(prev, from);
  return total;
}

/**
 * A short path through every point: nearest neighbour, then 2-opt until no
 * swap helps. Starts from `from` when given (the place you are staying) and,
 * with `back`, plans to return there.
 */
export function shortPath<T extends Point>(points: T[], from: Point | null = null, back = false): T[] {
  if (points.length <= 1) return [...points];
  const left = [...points];
  let start = 0;
  if (from) {
    for (let i = 1; i < left.length; i++) if (cost(from, left[i]) < cost(from, left[start])) start = i;
  } else {
    // With no base, start from an end: the westernmost point.
    for (let i = 1; i < left.length; i++) if (left[i].lon < left[start].lon) start = i;
  }
  const order: T[] = [left.splice(start, 1)[0]];
  while (left.length) {
    const last = order[order.length - 1];
    let best = 0;
    for (let i = 1; i < left.length; i++) if (cost(last, left[i]) < cost(last, left[best])) best = i;
    order.push(left.splice(best, 1)[0]);
  }
  // 2-opt: reverse any stretch that makes the path shorter.
  let improved = true;
  let guard = 0;
  while (improved && guard++ < 200) {
    improved = false;
    for (let i = 0; i < order.length - 1; i++) {
      for (let j = i + 1; j < order.length; j++) {
        const next = [...order.slice(0, i), ...order.slice(i, j + 1).reverse(), ...order.slice(j + 1)];
        if (pathLength(next, from, back) + 1e-9 < pathLength(order, from, back)) {
          order.splice(0, order.length, ...next);
          improved = true;
        }
      }
    }
  }
  return order;
}

/** Time a run of places takes: on site plus the walks or rides between them. */
export function runMinutes(run: Place[], from: Point | null): number {
  let total = 0;
  let prev: Point | null = from;
  for (const p of run) {
    if (prev) total += legBetween(prev, p).minutes;
    total += p.minutes;
    prev = p;
  }
  return total;
}

/**
 * Splits an ordered path into `days` contiguous runs so the fullest day,
 * measured against what that day can hold, is as light as possible.
 */
function balancedSplit(path: Place[], dayNumbers: number[], totalDays: number, base: Point | null): Place[][] {
  const n = path.length;
  const days = dayNumbers.length;
  const cap = (d: number) => dayCapacity(dayNumbers[d - 1], totalDays);
  // best[d][i]: the lowest worst-load using days 1..d for the first i places.
  const best: number[][] = Array.from({ length: days + 1 }, () => Array(n + 1).fill(Infinity));
  const cut: number[][] = Array.from({ length: days + 1 }, () => Array(n + 1).fill(0));
  best[0][0] = 0;
  for (let d = 1; d <= days; d++) {
    for (let i = 0; i <= n; i++) {
      for (let j = 0; j <= i; j++) {
        if (best[d - 1][j] === Infinity) continue;
        const run = path.slice(j, i);
        const load = run.length ? runMinutes(run, base) / cap(d) : 0;
        const worst = Math.max(best[d - 1][j], load);
        if (worst < best[d][i] - 1e-9) {
          best[d][i] = worst;
          cut[d][i] = j;
        }
      }
    }
  }
  const runs: Place[][] = [];
  let i = n;
  for (let d = days; d >= 1; d--) {
    const j = cut[d][i];
    runs.unshift(path.slice(j, i));
    i = j;
  }
  return runs;
}

export interface PlanOptions {
  /** Where you sleep; each day starts and ends there. */
  base?: Point | null;
  /** The trip's first day, so opening hours can be checked. */
  start?: ISODate;
  /**
   * Keep only what fits, taking places in the order given (most wanted
   * first). For a first pass from a whole city's list; places you picked
   * yourself are never dropped.
   */
  fitOnly?: boolean;
  /** Days taken by something else (a day trip): nothing is planned on them. */
  skipDays?: number[];
}

/** Rough travel allowance per stop when choosing what fits, before the route is known. */
const TRAVEL_ALLOWANCE = 15;

/**
 * Every place gets a day: nothing is dropped, even when a day runs long (the
 * schedule says so instead). Places closed all day on their day move to the
 * lightest day they are open, when there is one.
 */
export function planDays(places: Place[], days: number, options: PlanOptions = {}): TripStop[] {
  if (places.length === 0 || days < 1) return [];
  const base = options.base ?? null;
  const skip = new Set(options.skipDays ?? []);
  let free = Array.from({ length: days }, (_, i) => i + 1).filter((d) => !skip.has(d));
  if (free.length === 0) free = [1];
  if (options.fitOnly) {
    let room = free.map((d) => dayCapacity(d, days)).reduce((a, b) => a + b, 0);
    const kept: Place[] = [];
    for (const p of places) {
      const need = p.minutes + TRAVEL_ALLOWANCE;
      if (need <= room) {
        kept.push(p);
        room -= need;
      }
    }
    places = kept;
  }
  const path = shortPath(places, base, Boolean(base));
  const runs = balancedSplit(path, free, days, base);

  if (options.start) {
    const hoursOf = new Map(places.map((p) => [p.id, parseHours(p.hours)]));
    const closedOnDay = (p: Place, day: number) => {
      const h = hoursOf.get(p.id);
      return h ? closedOn(h, addDays(options.start!, free[day - 1] - 1)) : false;
    };
    for (let d = 0; d < runs.length; d++) {
      for (const p of [...runs[d]]) {
        if (!closedOnDay(p, d + 1)) continue;
        const target = runs
          .map((run, k) => ({ k, load: runMinutes(run, base) / dayCapacity(free[k], days) }))
          .filter(({ k }) => k !== d && !closedOnDay(p, k + 1))
          .sort((a, b) => a.load - b.load)[0];
        if (!target) continue;
        runs[d] = runs[d].filter((x) => x !== p);
        runs[target.k] = [...runs[target.k], p];
      }
    }
  }

  return runs.flatMap((run, d) => shortPath(run, base, Boolean(base)).map((p, order) => ({ day: free[d], order, placeId: p.id })));
}

/** Re-orders one day's stops into the shortest loop from the base, keeping the day. */
export function tidyDay(stops: TripStop[], day: number, places: Map<string, Place>, base: Point | null): TripStop[] {
  const todays = stops.filter((s) => s.day === day && places.has(s.placeId));
  const ordered = shortPath(
    todays.map((s) => places.get(s.placeId)!),
    base,
    Boolean(base),
  );
  const rank = new Map(ordered.map((p, i) => [p.id, i]));
  return stops.map((s) => (s.day === day && rank.has(s.placeId) ? { ...s, order: rank.get(s.placeId)! } : s));
}

/**
 * Adds a place to the plan where it costs least: on the day whose route
 * passes closest, weighed against how full that day already is, then
 * re-orders that day. Returns the new stops.
 */
export function insertStop(stops: TripStop[], place: Place, places: Map<string, Place>, days: number, base: Point | null, skipDays: number[] = []): TripStop[] {
  const all = new Map(places);
  all.set(place.id, place);
  let bestDay = 1;
  let bestCost = Infinity;
  for (let day = 1; day <= days; day++) {
    if (skipDays.includes(day) && skipDays.length < days) continue;
    const run = stops
      .filter((s) => s.day === day && all.has(s.placeId))
      .sort((a, b) => a.order - b.order)
      .map((s) => all.get(s.placeId)!);
    const loop: Point[] = base ? [base, ...run, base] : run;
    // Detour of the cheapest spot to slot it in, in km.
    let detour = loop.length ? Infinity : 0;
    if (loop.length === 1) detour = cost(loop[0], place);
    for (let i = 0; i < loop.length - 1; i++) {
      detour = Math.min(detour, cost(loop[i], place) + cost(place, loop[i + 1]) - cost(loop[i], loop[i + 1]));
    }
    // A full day costs more: each hour past capacity counts as 2 km of walking.
    const over = Math.max(0, runMinutes([...run, place], base) - dayCapacity(day, days));
    const total = detour + (over / 60) * 2 + (run.length === 0 ? 0.5 : 0);
    if (total < bestCost - 1e-9) {
      bestCost = total;
      bestDay = day;
    }
  }
  const next = [...stops.filter((s) => s.placeId !== place.id), { day: bestDay, order: 999, placeId: place.id }];
  return tidyDay(next, bestDay, all, base);
}
