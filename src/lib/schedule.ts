/**
 * The hour-by-hour plan for a trip: arrival and the ride in, each stop with
 * its walk or ride, lunch near wherever you are at midday, dinner, an
 * optional evening out, and the trip back to the airport on the last day.
 *
 * Opening hours (from OpenStreetMap, when known) push a visit to when the
 * place opens, or flag it when it is closed. Travel times are straight-line
 * estimates (see legBetween), so every time here is a plan, not a timetable.
 *
 * Gaps of an hour or more come with places from the guide that fit in them,
 * a viewpoint is timed for sunset when the evening allows, outdoor stops
 * carry an indoor swap for rain, and a day can go to a day trip instead.
 */
import { addDays } from "./dates";
import { distanceKm } from "./draftPlan";
import { formatMinutes, legBetween, normalizeStops, type Leg } from "./itinerary";
import type { DayTrip, ISODate, Pace, Place, TripStop } from "./model";
import { clock, clockOf, closedOn, nextFit, parseHours, spansOn, toMinutes } from "./openingHours";
import { sunsetLocal } from "./sun";

type Point = { lat: number; lon: number; name: string };

export interface Base {
  lat: number;
  lon: number;
  name: string;
}

export interface ScheduleInput {
  start: ISODate;
  days: number;
  stops: TripStop[];
  places: Place[];
  /** Where you sleep. */
  base: Base;
  /** "HH:MM". Unset means assumed: arriving 11:00, leaving 17:00. */
  arrive?: string;
  leave?: string;
  /** The usual way between the airport and the center. */
  transfer?: { minutes: number; label: string } | null;
  pace?: Pace;
  evenings?: boolean;
  /** Food places to suggest for lunch and dinner. */
  eateries?: Place[];
  /** Where to go out in the evening. */
  nightArea?: Place | null;
  /** The city's IANA zone, for sunset times. */
  tz?: string;
  /** Days spent out of the city. */
  dayTrips?: DayTrip[];
  /** Offer places for free time and rain. On unless false. */
  suggest?: boolean;
}

/** A place that fits a gap: how far it is and how long you would stay. */
export interface Suggestion {
  place: Place;
  minutes: number;
  mode: Leg["mode"];
  stay: number;
}

export type Problem = "closed" | "closes" | "late" | "wait";

export type Block =
  | { kind: "arrive"; start: number; end: number; label: string; assumed: boolean }
  | { kind: "settle"; start: number; end: number; label: string }
  | { kind: "travel"; start: number; end: number; mode: Leg["mode"] | "transfer"; km: number; to: string; label?: string }
  | { kind: "wait"; start: number; end: number; label: string }
  | {
      kind: "visit";
      start: number;
      end: number;
      place: Place;
      stop: TripStop;
      note?: string;
      problem?: Problem;
      hoursToday?: string;
      /** An indoor place nearby, for an outdoor stop on a wet day. */
      rainSwap?: Suggestion;
    }
  | { kind: "meal"; start: number; end: number; meal: "lunch" | "dinner"; place: Place | null; near: string }
  /** `order` is where a suggestion goes among the day's stops when added. */
  | { kind: "free"; start: number; end: number; label: string; suggestions?: Suggestion[]; order?: number }
  | { kind: "sunset"; start: number; end: number; place: Place; at: number }
  | { kind: "daytrip"; start: number; end: number; trip: DayTrip }
  | { kind: "evening"; start: number; end: number; place: Place }
  | { kind: "home"; start: number; end: number; label: string }
  | { kind: "depart"; start: number; end: number; label: string; assumed: boolean };

export interface DaySchedule {
  day: number;
  date: ISODate;
  blocks: Block[];
  /** Day-level problems, in plain words. */
  warnings: string[];
  /** Walking distance, km, by the straight-line estimate. */
  walkKm: number;
  /** Local sunset, minutes past midnight, when the zone is known. */
  sunset: number | null;
  dayTrip?: DayTrip;
}

export const PACES: Record<Pace, { label: string; start: number; dwell: number; lunch: number; stop: number; note: string }> = {
  relaxed: { label: "Relaxed", start: 10 * 60, dwell: 1.2, lunch: 75, stop: 18 * 60 + 30, note: "Start at 10, linger, long lunches" },
  balanced: { label: "Balanced", start: 9 * 60, dwell: 1, lunch: 60, stop: 19 * 60, note: "Start at 9, typical time at each stop" },
  packed: { label: "Packed", start: 8 * 60 + 30, dwell: 0.85, lunch: 45, stop: 20 * 60, note: "Start at 8:30, see more, quick lunch" },
};

const LUNCH_FROM = 12 * 60 + 30;
/** Lunch can start this early when the next visit is long. */
const LUNCH_EARLIEST = 11 * 60 + 30;
/** A visit that would run past this is pushed to after lunch. */
const LUNCH_LATEST = 13 * 60 + 45;
const DINNER_AT = 19 * 60 + 30;
const DINNER_MINUTES = 75;
const SETTLE_MINUTES = 30;
/** Be at the airport this long before a flight. */
const AIRPORT_BUFFER = 90;
const DEFAULT_ARRIVE = "11:00";
const DEFAULT_LEAVE = "17:00";
const MEAL_RADIUS_KM = 0.8;
const EATS: Place["category"][] = ["food", "market", "cafe"];
/** Kinds of place worth offering for free time. */
const FILLERS: Place["category"][] = ["sight", "museum", "park", "view", "market"];
const OUTDOOR: Place["category"][] = ["park", "view"];
/** Free time shorter than this gets no suggestions. */
const GAP_MIN = 60;
/** Fill the gaps adds places to gaps at least this long. */
const FILL_MIN = 75;
/** Getting to the station and onto the train, each way, for a day trip. */
const STATION_MINUTES = 20;
/** At least this long at a day-trip destination. */
const DAYTRIP_MIN_THERE = 4 * 60;
/** Be at a sunset viewpoint this long before the sun goes down. */
const SUNSET_EARLY = 25;
const SUNSET_AFTER = 10;
/** Sunsets up to this time come before dinner (pushing dinner later); later ones after it. */
const SUNSET_BEFORE_DINNER = 21 * 60 + 15;
const ceil5 = (n: number) => Math.ceil(n / 5) * 5;
const floor5 = (n: number) => Math.floor(n / 5) * 5;

const round5 = (n: number) => Math.max(5, Math.round(n / 5) * 5);
const WEEKDAY = ["Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays", "Sundays"];
const weekdayName = (date: ISODate) => WEEKDAY[(new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7];

/**
 * The nearest place to eat within reach, skipping ones you are visiting
 * anyway. Cafés count as twice as far: fine for a snack, a last resort for a meal.
 */
function eateryNear(at: { lat: number; lon: number }, eateries: Place[], avoid: Set<string>): Place | null {
  let best: Place | null = null;
  let bestKm = MEAL_RADIUS_KM;
  for (const e of eateries) {
    if (avoid.has(e.id) || !EATS.includes(e.category)) continue;
    const km = distanceKm(at, e) * (e.category === "cafe" ? 2 : 1);
    if (km < bestKm) {
      best = e;
      bestKm = km;
    }
  }
  return best;
}

export function buildSchedule(input: ScheduleInput): DaySchedule[] {
  const pace = PACES[input.pace ?? "balanced"];
  const byId = new Map(input.places.map((p) => [p.id, p]));
  const eateries = input.eateries ?? input.places.filter((p) => EATS.includes(p.category));
  const planned = new Set(input.stops.map((s) => s.placeId));
  const transfer = input.transfer ?? null;
  const transferMinutes = transfer?.minutes ?? 45;
  const suggesting = input.suggest ?? true;
  const pool = input.places.filter((p) => FILLERS.includes(p.category));
  /** The nearest museum within 25 minutes that is open then and not on the plan. */
  const indoorNear = (from: Place, date: ISODate, at: number, minutes: number): Suggestion | undefined => {
    if (!suggesting) return undefined;
    let best: Suggestion | undefined;
    for (const p of input.places) {
      if (p.category !== "museum" || planned.has(p.id)) continue;
      const leg = legBetween(from, p);
      if (leg.minutes > 25 || (best && leg.minutes >= best.minutes)) continue;
      const hours = parseHours(p.hours);
      if (hours && (closedOn(hours, date) || nextFit(hours, date, at, Math.min(minutes, p.minutes)) === null)) continue;
      best = { place: p, minutes: leg.minutes, mode: leg.mode, stay: p.minutes };
    }
    return best;
  };
  const dayTripOn = new Map((input.dayTrips ?? []).filter((t) => t.day > 1 && t.day < input.days).map((t) => [t.day, t]));
  const out: DaySchedule[] = [];

  for (let day = 1; day <= input.days; day++) {
    const date = addDays(input.start, day - 1);
    const blocks: Block[] = [];
    const warnings: string[] = [];
    let walkKm = 0;
    let cursor = pace.start;
    let pos: { lat: number; lon: number; name: string } = input.base;
    let lunched = false;
    const first = day === 1;
    const last = day === input.days;
    const sunset = input.tz ? sunsetLocal(date, input.base.lat, input.base.lon, input.tz) : null;
    const dayTrip = dayTripOn.get(day);
    /** Places seen or offered today, so they are not offered again. */
    const seen = new Set<string>();
    let lastOrder = -1;

    /** Places from the guide that fit between `start` and `end`, nearest detour first. */
    const suggest = (from: Point, to: Point | null, start: number, end: number): Suggestion[] | undefined => {
      if (!suggesting || end - start < GAP_MIN) return undefined;
      const direct = to ? legBetween(from, to).minutes : 0;
      const found: (Suggestion & { score: number })[] = [];
      for (const p of pool) {
        if (planned.has(p.id) || seen.has(p.id)) continue;
        const go = legBetween(from, p);
        if (go.minutes > 35) continue;
        const stay = round5(p.minutes * pace.dwell);
        let arrive = ceil5(start + go.minutes);
        const hours = parseHours(p.hours);
        if (hours) {
          if (closedOn(hours, date)) continue;
          const fit = nextFit(hours, date, arrive, stay);
          if (fit === null || fit - arrive > 20) continue;
          arrive = fit;
        }
        // Parks and views are for daylight.
        if (sunset !== null && OUTDOOR.includes(p.category) && arrive + stay > sunset + 15) continue;
        const back = to ? legBetween(p, to).minutes : 0;
        if (arrive + stay + back > end) continue;
        const bonus = p.from === "top_attractions" ? 15 : p.from === "hidden_gems" ? 8 : 0;
        found.push({ place: p, minutes: go.minutes, mode: go.mode, stay, score: go.minutes + back - direct - bonus });
      }
      const best = found.sort((a, b) => a.score - b.score).slice(0, 3);
      for (const b of best) seen.add(b.place.id);
      return best.length ? best.map((b) => ({ place: b.place, minutes: b.minutes, mode: b.mode, stay: b.stay })) : undefined;
    };

    /** The nearest viewpoint within half an hour: one you are at, or one not yet seen today. */
    const viewNear = (from: Point): Place | null => {
      let best: Place | null = null;
      let bestMin = 31;
      for (const p of input.places) {
        if (p.category !== "view" || (seen.has(p.id) && distanceKm(from, p) > 0.05)) continue;
        const m = legBetween(from, p).minutes;
        if (m < bestMin) {
          best = p;
          bestMin = m;
        }
      }
      return best;
    };

    const freeBlock = (start: number, end: number, label: string, to: Point | null): Block => {
      const suggestions = suggest(pos, to, start, end);
      return { kind: "free", start, end, label, ...(suggestions ? { suggestions, order: lastOrder + 0.5 } : {}) };
    };

    const travel = (to: { lat: number; lon: number; name: string }) => {
      if (distanceKm(pos, to) < 0.05) return;
      const leg = legBetween(pos, to);
      blocks.push({ kind: "travel", start: cursor, end: cursor + leg.minutes, mode: leg.mode, km: leg.km, to: to.name });
      if (leg.mode === "walk") walkKm += leg.km;
      // Plans read in round numbers: arrive on the next five minutes.
      cursor = Math.ceil((cursor + leg.minutes) / 5) * 5;
      pos = to;
    };

    const lunch = (here: Place | null) => {
      lunched = true;
      // A market or food stop you are already at doubles as lunch.
      const spot = here && EATS.includes(here.category) ? here : eateryNear(pos, eateries, planned);
      if (spot && spot !== here) travel({ lat: spot.lat, lon: spot.lon, name: spot.name });
      blocks.push({ kind: "meal", start: cursor, end: cursor + pace.lunch, meal: "lunch", place: spot, near: pos.name });
      cursor += pace.lunch;
    };

    if (first) {
      const arrive = toMinutes(input.arrive ?? DEFAULT_ARRIVE);
      blocks.push({ kind: "arrive", start: arrive, end: arrive, label: "Arrive", assumed: !input.arrive });
      cursor = arrive;
      blocks.push({ kind: "travel", start: cursor, end: cursor + transferMinutes, mode: "transfer", km: 0, to: input.base.name, label: transfer?.label ?? "Into the city" });
      cursor += transferMinutes;
      blocks.push({ kind: "settle", start: cursor, end: cursor + SETTLE_MINUTES, label: `Drop your bags at ${input.base.name}` });
      cursor = Math.max(cursor + SETTLE_MINUTES, pace.start);
    }

    const leaveAt = last ? toMinutes(input.leave ?? DEFAULT_LEAVE) : null;
    const leaveBy = leaveAt === null ? null : leaveAt - AIRPORT_BUFFER - transferMinutes;

    const todays = input.stops.filter((s) => s.day === day && byId.has(s.placeId)).sort((a, b) => a.order - b.order);
    for (const s of todays) seen.add(s.placeId);

    if (dayTrip) {
      const mode = dayTrip.mode.charAt(0).toUpperCase() + dayTrip.mode.slice(1);
      const leg = dayTrip.minutes + STATION_MINUTES;
      blocks.push({ kind: "travel", start: cursor, end: cursor + leg, mode: "transfer", km: 0, to: dayTrip.name, label: `${mode} to ${dayTrip.name}` });
      cursor += leg;
      // Back in time for dinner when that still leaves a good day there.
      const headBack = ceil5(Math.max(cursor + DAYTRIP_MIN_THERE, DINNER_AT - 15 - leg));
      blocks.push({ kind: "daytrip", start: cursor, end: headBack, trip: dayTrip });
      cursor = headBack;
      blocks.push({ kind: "travel", start: cursor, end: cursor + leg, mode: "transfer", km: 0, to: input.base.name, label: `${mode}, back to ${input.base.name}` });
      cursor += leg;
      lunched = true;
      if (dayTrip.minutes > 120) warnings.push(`A long day: about ${formatMinutes(2 * leg)} getting to ${dayTrip.name} and back.`);
      if (todays.length) warnings.push(`${todays.length} planned ${todays.length === 1 ? "stop falls" : "stops fall"} on your day trip and ${todays.length === 1 ? "is" : "are"} left out. Move ${todays.length === 1 ? "it" : "them"} to another day.`);
    }

    for (const stop of dayTrip ? [] : todays) {
      const place = byId.get(stop.placeId)!;
      if (!lunched && cursor >= LUNCH_FROM) lunch(null);
      travel({ lat: place.lat, lon: place.lon, name: place.name });

      const minutes = round5((stop.minutes ?? place.minutes) * (stop.minutes ? 1 : pace.dwell));
      const eats = EATS.includes(place.category);
      // A long visit that would run through lunchtime waits until after lunch.
      if (!lunched && !eats && !stop.at && cursor >= LUNCH_EARLIEST && cursor + minutes > LUNCH_LATEST) {
        lunch(null);
        travel({ lat: place.lat, lon: place.lon, name: place.name });
      }
      const hours = parseHours(place.hours);
      let note: string | undefined;
      let problem: Problem | undefined;

      if (stop.at) {
        const target = toMinutes(stop.at);
        if (target > cursor) {
          blocks.push(freeBlock(cursor, target, `Free time before ${place.name}`, place));
          cursor = target;
        } else if (target < cursor) {
          problem = "late";
          note = `You would get here at ${clock(cursor)}, after your ${clockOf(stop.at)} slot. Move something earlier.`;
        }
      } else if (hours) {
        if (closedOn(hours, date)) {
          problem = "closed";
          note = `Closed on ${weekdayName(date)}. Move it to another day.`;
        } else {
          const fit = nextFit(hours, date, cursor, minutes);
          if (fit === null) {
            problem = "closes";
            const closes = Math.max(...spansOn(hours, date).map(([, e]) => e));
            note = `Closes at ${clock(closes)}, too soon after you would arrive. Go earlier in the day.`;
          } else if (fit > cursor) {
            blocks.push({ kind: "wait", start: cursor, end: fit, label: `${place.name} opens at ${clock(fit)}` });
            if (fit - cursor > 60) {
              problem = "wait";
              note = `A long wait for it to open. Put it later in the day.`;
            }
            cursor = fit;
          }
        }
      }

      const hoursToday = hours ? spansOn(hours, date).filter(([s, e]) => e > s).map(([s, e]) => `${clock(s)}–${clock(e)}`).join(", ") || "Closed" : undefined;
      // A market or food stop around midday is lunch.
      if (!lunched && eats && cursor + minutes >= LUNCH_EARLIEST && cursor + minutes <= 14 * 60 + 30) {
        lunched = true;
        note ??= "Have lunch here.";
      }
      const rainSwap = OUTDOOR.includes(place.category) ? indoorNear(place, date, cursor, minutes) : undefined;
      blocks.push({ kind: "visit", start: cursor, end: cursor + minutes, place, stop, note, problem, hoursToday, ...(rainSwap ? { rainSwap } : {}) });
      cursor += minutes;
      lastOrder = stop.order;
      if (leaveBy !== null && cursor > leaveBy && !problem) {
        blocks[blocks.length - 1] = { ...(blocks[blocks.length - 1] as Extract<Block, { kind: "visit" }>), problem: "late", note: `Ends after ${clock(leaveBy)}, when you need to leave for the airport.` };
      }
      if (!lunched && cursor >= LUNCH_FROM) lunch(place);
    }

    if (!lunched && todays.length > 0 && cursor >= LUNCH_EARLIEST && (leaveBy === null || cursor + pace.lunch <= leaveBy)) lunch(null);

    if (last && leaveAt !== null && leaveBy !== null) {
      const home = pos === input.base ? 0 : legBetween(pos, input.base).minutes;
      const headHome = floor5(leaveBy - home);
      if (cursor < headHome - 30) {
        blocks.push(freeBlock(cursor, headHome, pos === input.base ? "Free time, then collect your bags" : `Free time near ${pos.name}, then back for your bags`, input.base));
        cursor = headHome;
      }
      if (pos !== input.base) travel(input.base);
      if (cursor > leaveBy) warnings.push(`This day ends after ${clock(leaveBy)}, when you should leave for the airport. Drop a stop or move it to another day.`);
      const go = Math.max(cursor, leaveBy);
      blocks.push({ kind: "travel", start: go, end: go + transferMinutes, mode: "transfer", km: 0, to: "the airport", label: transfer?.label ?? "To the airport" });
      blocks.push({ kind: "depart", start: leaveAt, end: leaveAt, label: "Flight leaves", assumed: !input.leave });
    } else {
      // Sunset from a viewpoint before dinner when it sets early enough, after dinner when late.
      const sunsetFrom = (view: Place) => {
        travel({ lat: view.lat, lon: view.lon, name: view.name });
        const start = Math.max(cursor, floor5(sunset! - SUNSET_EARLY));
        blocks.push({ kind: "sunset", start, end: sunset! + SUNSET_AFTER, place: view, at: sunset! });
        seen.add(view.id);
        cursor = ceil5(sunset! + SUNSET_AFTER);
      };
      let early: { view: Place; goAt: number } | null = null;
      if (!dayTrip && sunset !== null && sunset <= SUNSET_BEFORE_DINNER) {
        const view = viewNear(pos);
        const goAt = view ? floor5(sunset - SUNSET_EARLY - legBetween(pos, view).minutes) : -1;
        if (view && goAt >= cursor) early = { view, goAt };
      }
      const gapEnd = early ? early.goAt : DINNER_AT;
      if (cursor < gapEnd - 45) blocks.push(freeBlock(cursor, gapEnd, `Free time near ${pos.name}`, early ? early.view : null));
      cursor = Math.max(cursor, gapEnd);
      if (early) {
        sunsetFrom(early.view);
        if (cursor < DINNER_AT - 45) blocks.push(freeBlock(cursor, DINNER_AT, `Free time near ${pos.name}`, null));
      }

      // Dinner near where the afternoon ends, then home.
      const spot = eateryNear(pos, eateries, planned);
      cursor = Math.max(cursor, DINNER_AT);
      if (spot) travel({ lat: spot.lat, lon: spot.lon, name: spot.name });
      blocks.push({ kind: "meal", start: cursor, end: cursor + DINNER_MINUTES, meal: "dinner", place: spot, near: pos.name });
      cursor += DINNER_MINUTES;
      if (!early && !dayTrip && sunset !== null && sunset > SUNSET_BEFORE_DINNER) {
        const view = viewNear(pos);
        if (view && cursor + legBetween(pos, view).minutes <= sunset - 10) sunsetFrom(view);
      }
      if (input.evenings && input.nightArea) {
        travel({ lat: input.nightArea.lat, lon: input.nightArea.lon, name: input.nightArea.name });
        blocks.push({ kind: "evening", start: cursor, end: cursor + 120, place: input.nightArea });
        cursor += 120;
      }
      travel(input.base);
      blocks.push({ kind: "home", start: cursor, end: cursor, label: `Back at ${input.base.name}` });
      const sightseeingEnd = Math.max(0, ...blocks.filter((b) => b.kind === "visit").map((b) => b.end));
      if (sightseeingEnd > pace.stop + 60) warnings.push(`Sightseeing runs to ${clock(sightseeingEnd)}. Move a stop to a lighter day, or pick a faster pace.`);
    }

    out.push({ day, date, blocks, warnings, walkKm: Math.round(walkKm * 10) / 10, sunset, ...(dayTrip ? { dayTrip } : {}) });
  }
  return out;
}

/** Every problem on the trip, for a summary line. */
export function problemsOf(schedule: DaySchedule[]): { day: number; text: string }[] {
  return schedule.flatMap((d) => [
    ...d.blocks.flatMap((b) => (b.kind === "visit" && b.note && b.problem && b.problem !== "wait" ? [{ day: d.day, text: `${b.place.name}: ${b.note}` }] : [])),
    ...d.warnings.map((text) => ({ day: d.day, text })),
  ]);
}

/**
 * Fills the trip's longer gaps with the best-fitting places, one at a time,
 * re-planning the day after each. Returns the new stops.
 */
export function fillGaps(input: ScheduleInput, max = 30): TripStop[] {
  let stops = input.stops;
  for (let i = 0; i < max; i++) {
    let pick: TripStop | null = null;
    for (const d of buildSchedule({ ...input, stops })) {
      const gap = d.blocks.find((b): b is Extract<Block, { kind: "free" }> => b.kind === "free" && Boolean(b.suggestions?.length) && b.end - b.start >= FILL_MIN);
      if (gap) {
        pick = { day: d.day, order: gap.order ?? 999, placeId: gap.suggestions![0].place.id };
        break;
      }
    }
    if (!pick) break;
    stops = normalizeStops([...stops, pick]);
  }
  return stops;
}
