/**
 * The hour-by-hour plan for a trip: arrival and the ride in, each stop with
 * its walk or ride, lunch near wherever you are at midday, dinner, an
 * optional evening out, and the trip back to the airport on the last day.
 *
 * Opening hours (from OpenStreetMap, when known) push a visit to when the
 * place opens, or flag it when it is closed. Travel times are straight-line
 * estimates (see legBetween), so every time here is a plan, not a timetable.
 */
import { addDays } from "./dates";
import { distanceKm } from "./draftPlan";
import { legBetween, type Leg } from "./itinerary";
import type { ISODate, Pace, Place, TripStop } from "./model";
import { closedOn, hhmm, nextFit, parseHours, spansOn, toMinutes } from "./openingHours";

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
}

export type Problem = "closed" | "closes" | "late" | "wait";

export type Block =
  | { kind: "arrive"; start: number; end: number; label: string; assumed: boolean }
  | { kind: "settle"; start: number; end: number; label: string }
  | { kind: "travel"; start: number; end: number; mode: Leg["mode"] | "transfer"; km: number; to: string; label?: string }
  | { kind: "wait"; start: number; end: number; label: string }
  | { kind: "visit"; start: number; end: number; place: Place; stop: TripStop; note?: string; problem?: Problem; hoursToday?: string }
  | { kind: "meal"; start: number; end: number; meal: "lunch" | "dinner"; place: Place | null; near: string }
  | { kind: "free"; start: number; end: number; label: string }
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
    for (const stop of todays) {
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
          blocks.push({ kind: "free", start: cursor, end: target, label: `Free time before ${place.name}` });
          cursor = target;
        } else if (target < cursor) {
          problem = "late";
          note = `You would get here at ${hhmm(cursor)}, after your ${stop.at} slot. Move something earlier.`;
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
            note = `Closes at ${hhmm(closes)}, too soon after you would arrive. Go earlier in the day.`;
          } else if (fit > cursor) {
            blocks.push({ kind: "wait", start: cursor, end: fit, label: `${place.name} opens at ${hhmm(fit)}` });
            if (fit - cursor > 60) {
              problem = "wait";
              note = `A long wait for it to open. Put it later in the day.`;
            }
            cursor = fit;
          }
        }
      }

      const hoursToday = hours ? spansOn(hours, date).filter(([s, e]) => e > s).map(([s, e]) => `${hhmm(s)}–${hhmm(e)}`).join(", ") || "Closed" : undefined;
      // A market or food stop around midday is lunch.
      if (!lunched && eats && cursor + minutes >= LUNCH_EARLIEST && cursor + minutes <= 14 * 60 + 30) {
        lunched = true;
        note ??= "Have lunch here.";
      }
      blocks.push({ kind: "visit", start: cursor, end: cursor + minutes, place, stop, note, problem, hoursToday });
      cursor += minutes;
      if (leaveBy !== null && cursor > leaveBy && !problem) {
        blocks[blocks.length - 1] = { ...(blocks[blocks.length - 1] as Extract<Block, { kind: "visit" }>), problem: "late", note: `Ends after ${hhmm(leaveBy)}, when you need to leave for the airport.` };
      }
      if (!lunched && cursor >= LUNCH_FROM) lunch(place);
    }

    if (!lunched && todays.length > 0 && cursor >= LUNCH_EARLIEST && (leaveBy === null || cursor + pace.lunch <= leaveBy)) lunch(null);

    if (last && leaveAt !== null && leaveBy !== null) {
      if (pos !== input.base) travel(input.base);
      if (cursor < leaveBy - 30) blocks.push({ kind: "free", start: cursor, end: leaveBy, label: "Free time, then collect your bags" });
      if (cursor > leaveBy) warnings.push(`This day ends after ${hhmm(leaveBy)}, when you should leave for the airport. Drop a stop or move it to another day.`);
      const go = Math.max(cursor, leaveBy);
      blocks.push({ kind: "travel", start: go, end: go + transferMinutes, mode: "transfer", km: 0, to: "the airport", label: transfer?.label ?? "To the airport" });
      blocks.push({ kind: "depart", start: leaveAt, end: leaveAt, label: "Flight leaves", assumed: !input.leave });
    } else {
      // Dinner near where the afternoon ends, then home.
      const spot = eateryNear(pos, eateries, planned);
      if (cursor < DINNER_AT - 45) blocks.push({ kind: "free", start: cursor, end: DINNER_AT, label: `Free time near ${pos.name}` });
      cursor = Math.max(cursor, DINNER_AT);
      if (spot) travel({ lat: spot.lat, lon: spot.lon, name: spot.name });
      blocks.push({ kind: "meal", start: cursor, end: cursor + DINNER_MINUTES, meal: "dinner", place: spot, near: pos.name });
      cursor += DINNER_MINUTES;
      if (input.evenings && input.nightArea) {
        travel({ lat: input.nightArea.lat, lon: input.nightArea.lon, name: input.nightArea.name });
        blocks.push({ kind: "evening", start: cursor, end: cursor + 120, place: input.nightArea });
        cursor += 120;
      }
      travel(input.base);
      blocks.push({ kind: "home", start: cursor, end: cursor, label: `Back at ${input.base.name}` });
      const sightseeingEnd = Math.max(0, ...blocks.filter((b) => b.kind === "visit").map((b) => b.end));
      if (sightseeingEnd > pace.stop + 60) warnings.push(`Sightseeing runs to ${hhmm(sightseeingEnd)}. Move a stop to a lighter day, or pick a faster pace.`);
    }

    out.push({ day, date, blocks, warnings, walkKm: Math.round(walkKm * 10) / 10 });
  }
  return out;
}

/** Every problem on the trip, for a summary line. */
export function problemsOf(schedule: DaySchedule[]): { day: number; text: string }[] {
  return schedule.flatMap((d) => [
    ...d.blocks.flatMap((b) => (b.kind === "visit" && b.note && b.problem !== "wait" ? [{ day: d.day, text: `${b.place.name}: ${b.note}` }] : [])),
    ...d.warnings.map((text) => ({ day: d.day, text })),
  ]);
}
