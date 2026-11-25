/**
 * Calendar-day math on "YYYY-MM-DD" strings.
 * Everything runs in UTC so a day is always 24 hours and never shifts with
 * the device's time zone or daylight saving.
 */
import type { ISODate } from "./model";

const DAY_MS = 86_400_000;

const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
export const WEEKDAYS_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const WEEKDAYS_LONG = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export function toMs(iso: ISODate): number {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

export function fromMs(ms: number): ISODate {
  return new Date(ms).toISOString().slice(0, 10);
}

/** True for a real date written as YYYY-MM-DD. */
export function isISODate(s: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && fromMs(toMs(s)) === s;
}

export function addDays(iso: ISODate, days: number): ISODate {
  return fromMs(toMs(iso) + days * DAY_MS);
}

/** Whole days from `a` to `b`. Positive when `b` is later. */
export function diffDays(a: ISODate, b: ISODate): number {
  return Math.round((toMs(b) - toMs(a)) / DAY_MS);
}

/** Number of days in an inclusive range. */
export function spanDays(start: ISODate, end: ISODate): number {
  return diffDays(start, end) + 1;
}

/** 0 = Monday through 6 = Sunday. */
export function weekday(iso: ISODate): number {
  return (new Date(toMs(iso)).getUTCDay() + 6) % 7;
}

/** The Monday on or before the date. */
export function weekStart(iso: ISODate): ISODate {
  return addDays(iso, -weekday(iso));
}

/** Every day from `start` to `end`, inclusive. */
export function eachDay(start: ISODate, end: ISODate): ISODate[] {
  const out: ISODate[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Do two inclusive ranges share at least one day? */
export function rangesOverlap(aStart: ISODate, aEnd: ISODate, bStart: ISODate, bEnd: ISODate): boolean {
  return aStart <= bEnd && bStart <= aEnd;
}

export function month(iso: ISODate): number {
  return Number(iso.slice(5, 7)) - 1;
}

export function dayOfMonth(iso: ISODate): number {
  return Number(iso.slice(8, 10));
}

/** "Mar 12" */
export function formatShort(iso: ISODate): string {
  return `${MONTHS_SHORT[month(iso)]} ${dayOfMonth(iso)}`;
}

/** "March 12" */
export function formatLong(iso: ISODate): string {
  return `${MONTHS_LONG[month(iso)]} ${dayOfMonth(iso)}`;
}

/** "Fri Mar 12" */
export function formatWithWeekday(iso: ISODate): string {
  return `${WEEKDAYS_SHORT[weekday(iso)]} ${formatShort(iso)}`;
}

/** "Mar 12–15", "Mar 30 – Apr 2" across months, or just "Mar 12" for a single day. */
export function formatRange(start: ISODate, end: ISODate): string {
  if (start === end) return formatShort(start);
  return month(start) === month(end)
    ? `${formatShort(start)}–${dayOfMonth(end)}`
    : `${formatShort(start)} – ${formatShort(end)}`;
}

/** "March 2027" */
export function formatMonthYear(iso: ISODate): string {
  return `${MONTHS_LONG[month(iso)]} ${iso.slice(0, 4)}`;
}

/** "MAR 12–15": the nine-character departure-board format. */
export function boardDate(start: ISODate, end: ISODate): string {
  const dd = (iso: ISODate) => String(dayOfMonth(iso)).padStart(2, "0");
  return `${MONTHS_SHORT[month(start)].toUpperCase()} ${dd(start)}–${dd(end)}`;
}
