/**
 * Reads OpenStreetMap `opening_hours` strings well enough to plan a day:
 * "Tu-Su 08:15-18:50; Mo off; Dec 25 off", "Mo-Fr 09:00-12:00,14:00-18:00",
 * "Apr-Oct 09:00-19:00; Nov-Mar 09:00-17:00", "17:30-02:00", "24/7".
 *
 * Anything it cannot read gives null, and the planner treats the hours as
 * unknown rather than guessing. Public holidays (PH) are ignored: a PH rule
 * neither opens nor closes a day.
 */
import type { ISODate } from "./model";

/** Minutes after midnight; an end past 24:00 runs into the next morning. */
export type Span = [start: number, end: number];

interface Rule {
  /** Months 1 to 12 the rule covers; null for every month. */
  months: Set<number> | null;
  /** Specific dates as "MM-DD"; null when the rule uses weekdays. */
  dates: Set<string> | null;
  /** Weekdays 0 = Monday through 6 = Sunday; null for every day. */
  days: Set<number> | null;
  /** Empty means closed. */
  spans: Span[];
}

export interface Hours {
  raw: string;
  rules: Rule[];
}

const DAY = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const range = (from: number, to: number, size: number): number[] => {
  const out: number[] = [];
  for (let i = from; ; i = (i + 1) % size) {
    out.push(i);
    if (i === to) break;
  }
  return out;
};

const parseClock = (s: string): number | null => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 48 || min > 59) return null;
  return h * 60 + min;
};

function parseSpans(text: string): Span[] | null {
  const spans: Span[] = [];
  for (const part of text.split(",")) {
    const m = /^(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})\+?$/.exec(part.trim());
    if (!m) return null;
    const start = parseClock(m[1]);
    let end = parseClock(m[2]);
    if (start === null || end === null) return null;
    if (end <= start) end += 24 * 60;
    spans.push([start, end]);
  }
  return spans;
}

function parseDays(text: string): Set<number> | undefined {
  const out = new Set<number>();
  for (const part of text.split(",")) {
    const p = part.trim();
    if (p === "PH" || p === "SH") continue;
    const m = /^(Mo|Tu|We|Th|Fr|Sa|Su)(?:\s*-\s*(Mo|Tu|We|Th|Fr|Sa|Su))?$/.exec(p);
    if (!m) return undefined;
    const a = DAY.indexOf(m[1]);
    const b = m[2] ? DAY.indexOf(m[2]) : a;
    range(a, b, 7).forEach((d) => out.add(d));
  }
  return out;
}

function parseRule(text: string): Rule | null | "skip" {
  let rest = text.trim();
  if (!rest) return "skip";
  let months: Set<number> | null = null;
  let dates: Set<string> | null = null;

  // "Dec 25", "Jan 01": a fixed date.
  const date = /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{1,2})(?:\s*,\s*(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2})*\b/.exec(rest);
  if (date) {
    dates = new Set();
    for (const d of date[0].matchAll(/(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{1,2})/g)) {
      dates.add(`${String(MONTH.indexOf(d[1]) + 1).padStart(2, "0")}-${d[2].padStart(2, "0")}`);
    }
    rest = rest.slice(date[0].length).trim();
  } else {
    // "Apr-Oct", "Jul,Aug": months.
    const mon = /^((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)(?:\s*-\s*(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec))?(?:\s*,\s*(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)(?:\s*-\s*(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec))?)*):?(?=\s|$)/.exec(rest);
    if (mon) {
      const set = new Set<number>();
      for (const part of mon[1].split(",")) {
        const [a, b] = part.split("-").map((x) => MONTH.indexOf(x.trim()));
        range(a, b ?? a, 12).forEach((m) => set.add(m + 1));
      }
      months = set;
      rest = rest.slice(mon[0].length).trim();
    }
  }

  let days: Set<number> | null = null;
  const dayPart = /^((?:Mo|Tu|We|Th|Fr|Sa|Su|PH|SH)(?:\s*[-,]\s*(?:Mo|Tu|We|Th|Fr|Sa|Su|PH|SH))*)(?=\s|$)/.exec(rest);
  if (dayPart) {
    const parsed = parseDays(dayPart[1]);
    if (parsed === undefined) return null;
    // A rule for public holidays only says nothing about ordinary days.
    if (parsed.size === 0) return "skip";
    days = parsed;
    rest = rest.slice(dayPart[0].length).trim();
  }

  rest = rest.replace(/"[^"]*"$/, "").trim();
  if (/^(off|closed)$/i.test(rest)) return { months, dates, days, spans: [] };
  if (rest === "" && (days || dates || months)) return null;
  const spans = parseSpans(rest);
  if (!spans) return null;
  return { months, dates, days, spans };
}

/** Parses an OSM opening_hours value, or returns null when it is not understood. */
export function parseHours(raw: string | undefined | null): Hours | null {
  if (!raw) return null;
  const text = raw.trim();
  if (text === "24/7") return { raw: text, rules: [{ months: null, dates: null, days: null, spans: [[0, 24 * 60]] }] };
  const rules: Rule[] = [];
  for (const part of text.split(/;|\|\|/)) {
    const rule = parseRule(part);
    if (rule === null) return null;
    if (rule !== "skip") rules.push(rule);
  }
  return rules.length ? { raw: text, rules } : null;
}

const weekdayOf = (date: ISODate) => (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7;

/**
 * Opening spans on a date, in minutes after midnight. Later rules override
 * earlier ones for the days they name, as in OSM.
 */
export function spansOn(hours: Hours, date: ISODate): Span[] {
  const month = Number(date.slice(5, 7));
  const mmdd = date.slice(5);
  const wd = weekdayOf(date);
  let spans: Span[] = [];
  for (const r of hours.rules) {
    if (r.dates && !r.dates.has(mmdd)) continue;
    if (r.months && !r.months.has(month)) continue;
    if (r.days && !r.days.has(wd)) continue;
    spans = r.spans;
  }
  // Last night's late opening that runs past midnight counts this morning.
  const prev = new Date(`${date}T12:00:00Z`);
  prev.setUTCDate(prev.getUTCDate() - 1);
  const yesterday = prev.toISOString().slice(0, 10);
  if (yesterday !== date) {
    const pmonth = Number(yesterday.slice(5, 7));
    const pwd = weekdayOf(yesterday);
    let late: Span[] = [];
    for (const r of hours.rules) {
      if (r.dates && !r.dates.has(yesterday.slice(5))) continue;
      if (r.months && !r.months.has(pmonth)) continue;
      if (r.days && !r.days.has(pwd)) continue;
      late = r.spans;
    }
    const carry = late.filter(([, end]) => end > 24 * 60).map(([, end]): Span => [0, end - 24 * 60]);
    spans = [...carry, ...spans];
  }
  return spans;
}

/** Is the place open for the whole of [from, to) on that date? */
export function openFor(hours: Hours, date: ISODate, from: number, to: number): boolean {
  return spansOn(hours, date).some(([s, e]) => s <= from && e >= to);
}

/** The earliest time at or after `from` when a visit of `minutes` fits, or null if none does that day. */
export function nextFit(hours: Hours, date: ISODate, from: number, minutes: number): number | null {
  for (const [s, e] of spansOn(hours, date).sort((a, b) => a[0] - b[0])) {
    const start = Math.max(s, from);
    if (start + minutes <= e) return start;
  }
  return null;
}

/** Closed all day on that date? */
export const closedOn = (hours: Hours, date: ISODate) => spansOn(hours, date).every(([s, e]) => e <= s);

/** "8:15 am to 6:50 pm", "closed", for a date. */
export function describeDay(hours: Hours, date: ISODate): string {
  const spans = spansOn(hours, date).filter(([s, e]) => e > s);
  if (spans.length === 0) return "Closed";
  if (spans.some(([s, e]) => s <= 0 && e >= 1440)) return "Open 24 hours";
  return spans.map(([s, e]) => `${clock(s)} to ${clock(e)}`).join(", ");
}

/** 510 → "08:30"; values past midnight wrap. */
export const hhmm = (minutes: number) => {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

/** 570 → "9:30 am", 750 → "12:30 pm", 0 → "12:00 am". How every time reads on screen; `hhmm` stays for stored values. */
export const clock = (minutes: number) => {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60);
  return `${h % 12 || 12}:${String(m % 60).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
};

/** A stored "HH:MM" as it reads on screen: "18:20" → "6:20 pm". Anything else comes back as it was. */
export const clockOf = (time: string) => (/^\d{1,2}:\d{2}$/.test(time) ? clock(toMinutes(time)) : time);

/** Rewrites every 24-hour time in a piece of text: "Mo-Sa 08:30-19:15" → "Mo-Sa 8:30 am-7:15 pm". */
export const clockText = (text: string) => text.replace(/\b([01]?\d|2[0-4]):([0-5]\d)\b/g, (_, h: string, m: string) => clock(Number(h) * 60 + Number(m)));

/** "08:30" → 510. */
export const toMinutes = (time: string) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time);
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
};
