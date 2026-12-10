/**
 * Travel windows: the 2 to 5 day stretches you could spend away.
 * Pure functions only, so they are easy to test and reuse on the server.
 */
import {
  WEEKDAYS_LONG,
  addDays,
  eachDay,
  rangesOverlap,
  spanDays,
  weekStart,
  weekday,
} from "./dates";
import type { ClassMeeting, DatedEvent, ISODate, TravelWindow, WindowType } from "./model";

export const MIN_WINDOW_DAYS = 2;
export const MAX_WINDOW_DAYS = 5;

const SAT = 5;

interface Range {
  start: ISODate;
  end: ISODate;
}

export function windowDays(w: Range): number {
  return spanDays(w.start, w.end);
}

/** Weekend = 2 days, long weekend = 3 or 4, break = 5 or anything inside a named break. */
export function classifyWindow(w: Range, events: DatedEvent[] = []): WindowType {
  const days = windowDays(w);
  const inBreak = events.some((e) => e.kind === "break" && rangesOverlap(w.start, w.end, e.start, e.end));
  if (inBreak || days >= MAX_WINDOW_DAYS) return "break";
  return days >= 3 ? "long-weekend" : "weekend";
}

/** Exams that fall inside a window. A break is never a conflict. */
export function findConflicts(w: Range, events: DatedEvent[]): DatedEvent[] {
  return events.filter((e) => e.kind !== "break" && rangesOverlap(w.start, w.end, e.start, e.end));
}

/** How a default weekend is shaped: days before Saturday and days after Sunday. */
export interface WeekendShape {
  before: number;
  after: number;
}

export const WEEKEND_SHAPES: Record<2 | 3 | 4 | 5, WeekendShape> = {
  2: { before: 0, after: 0 }, // Sat–Sun
  3: { before: 1, after: 0 }, // Fri–Sun
  4: { before: 1, after: 1 }, // Fri–Mon
  5: { before: 2, after: 1 }, // Thu–Mon
};

/** The window for the weekend of the week containing `anyDay`, clipped to the semester. */
export function weekendWindow(anyDay: ISODate, shape: WeekendShape, semester: Range): Range | null {
  const sat = addDays(weekStart(anyDay), SAT);
  let start = addDays(sat, -shape.before);
  let end = addDays(sat, 1 + shape.after);
  if (start < semester.start) start = semester.start;
  if (end > semester.end) end = semester.end;
  return spanDays(start, end) >= MIN_WINDOW_DAYS ? { start, end } : null;
}

/** Every Saturday whose weekend lies fully inside the semester. */
export function saturdaysIn(semester: Range): ISODate[] {
  const out: ISODate[] = [];
  let sat = addDays(weekStart(semester.start), SAT);
  if (sat < semester.start) sat = addDays(sat, 7);
  for (; addDays(sat, 1) <= semester.end; sat = addDays(sat, 7)) out.push(sat);
  return out;
}

export function sortWindows<T extends Range>(windows: T[]): T[] {
  return [...windows].sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
}

/** Is this range a legal window: right length, inside the semester, clear of the others? */
export function isValidWindow(w: Range, semester: Range, others: Range[]): boolean {
  const days = windowDays(w);
  if (days < MIN_WINDOW_DAYS || days > MAX_WINDOW_DAYS) return false;
  if (w.start < semester.start || w.end > semester.end) return false;
  return !others.some((o) => rangesOverlap(w.start, w.end, o.start, o.end));
}

/**
 * Stretch or shorten one edge of a window by `delta` days (negative = earlier).
 * Returns the new range, or null if that would break a rule.
 */
export function resizeWindow(
  w: Range,
  edge: "start" | "end",
  delta: number,
  semester: Range,
  others: Range[],
): Range | null {
  const next = edge === "start" ? { start: addDays(w.start, delta), end: w.end } : { start: w.start, end: addDays(w.end, delta) };
  return isValidWindow(next, semester, others) ? next : null;
}

export interface Suggestion extends Range {
  type: WindowType;
  /** Plain-language reason, e.g. "No Friday or Monday class". */
  reason: string;
  /** Set when this suggestion would stretch a window you already have. */
  stretches?: string;
}

/**
 * Finds free windows from the class schedule.
 *
 * A day is busy if a class meets on that weekday or an exam
 * covers it. Days inside a break are always free. For each weekend we start
 * from Saturday and Sunday and grow outward through free days (Friday first,
 * then Monday, then Thursday, then Tuesday) up to five days.
 *
 * Suggestions that match or clash with windows you already have are left out,
 * except where a suggestion fully contains an existing window: that comes back
 * as an offer to stretch it.
 */
export function suggestWindows(
  semester: Range,
  classes: ClassMeeting[],
  events: DatedEvent[],
  existing: TravelWindow[] = [],
): Suggestion[] {
  const classDays = new Set(classes.flatMap((c) => c.weekdays));
  const breakDays = new Set<ISODate>();
  const blockedDays = new Set<ISODate>();
  for (const e of events) {
    const target = e.kind === "break" ? breakDays : blockedDays;
    for (const d of eachDay(e.start, e.end)) target.add(d);
  }

  const isFree = (d: ISODate) => {
    if (d < semester.start || d > semester.end) return false;
    if (blockedDays.has(d)) return false;
    if (breakDays.has(d)) return true;
    // With no timetable yet, only the weekend itself is known to be free.
    if (classes.length === 0) return weekday(d) >= 5;
    return !classDays.has(weekday(d));
  };

  const out: Suggestion[] = [];
  let lastEnd: ISODate | null = null;

  for (const sat of saturdaysIn(semester)) {
    const sun = addDays(sat, 1);
    if (!isFree(sat) || !isFree(sun)) continue;

    let start = sat;
    let end = sun;
    // Grow outward, alternating sides, never back into the previous suggestion.
    let canBefore = true;
    let canAfter = true;
    while (spanDays(start, end) < MAX_WINDOW_DAYS && (canBefore || canAfter)) {
      if (canBefore) {
        const prev = addDays(start, -1);
        if (isFree(prev) && (lastEnd === null || prev > lastEnd)) start = prev;
        else canBefore = false;
      }
      if (spanDays(start, end) >= MAX_WINDOW_DAYS) break;
      if (canAfter) {
        const next = addDays(end, 1);
        if (isFree(next)) end = next;
        else canAfter = false;
      }
    }
    lastEnd = end;

    const range = { start, end };
    const equal = existing.some((w) => w.start === start && w.end === end);
    if (equal) continue;
    const overlapping = existing.filter((w) => rangesOverlap(start, end, w.start, w.end));
    let stretches: string | undefined;
    if (overlapping.length === 1 && overlapping[0].start >= start && overlapping[0].end <= end) {
      stretches = overlapping[0].id;
    } else if (overlapping.length > 0) {
      continue;
    }

    out.push({
      ...range,
      type: classifyWindow(range, events),
      reason: reasonFor(range, sat, events, classDays),
      stretches,
    });
  }
  return out;
}

function reasonFor(range: Range, sat: ISODate, events: DatedEvent[], classDays: Set<number>): string {
  const brk = events.find((e) => e.kind === "break" && rangesOverlap(range.start, range.end, e.start, e.end));
  if (brk) return brk.name || "Break";
  const extra = eachDay(range.start, range.end).filter((d) => d < sat || d > addDays(sat, 1));
  if (extra.length === 0) return "Weekend";
  const names = extra.map((d) => WEEKDAYS_LONG[weekday(d)]);
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}`;
  return classDays.size === 0 ? "Weekend" : `No ${list} class`;
}
