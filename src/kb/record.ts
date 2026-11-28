/**
 * Reading a city record: which facts are volatile and how well they are
 * sourced, the city's status, completeness and quality score, and the months
 * its seasonality names.
 */
import { KB_YEAR, MONTHS, NEWS_KEY, RULES_KEY, type CityRecord, type KbStatus, type Verification } from "../../packages/kb-schema/src/index.ts";

export interface VolatileField {
  path: string;
  verification: Verification;
  sources: string[];
  /** The text hands off to the country record ("See country rules"). */
  defersToCountry: boolean;
}

type Sourced = { verification?: Verification; source?: string; sources?: string[] };

/** This year's rules and fines, whatever year the guide is on. */
export const rulesOf = (r: CityRecord): string[] => r[RULES_KEY];
/** This year's news. */
export const newsOf = (r: CityRecord): string[] => r[NEWS_KEY];
export { KB_YEAR };

const sourcesOf = (f: Sourced) => [...(f.source ? [f.source] : []), ...(f.sources ?? [])];
const defers = (text: string | undefined) => /^see country rules/i.test(text ?? "");

/** Every price, tax, law and entry rule in the record that carries a verification state. */
export function volatileFields(r: CityRecord): VolatileField[] {
  const out: VolatileField[] = [];
  const add = (path: string, f: Sourced, summary?: string) => {
    if (f.verification) out.push({ path, verification: f.verification, sources: sourcesOf(f), defersToCountry: defers(summary) });
  };
  r.airport_to_center.forEach((t, i) => add(`airport_to_center[${i}]`, t));
  r.getting_around.tickets.forEach((t, i) => add(`getting_around.tickets[${i}]`, t));
  r.top_attractions.forEach((a, i) => add(`top_attractions[${i}]`, a));
  add("food_drink.typical_prices", r.food_drink.typical_prices);
  add("cannabis", r.cannabis, r.cannabis.summary);
  add("alcohol_rules", r.alcohol_rules);
  add("costs", r.costs);
  add("costs.tourist_tax", r.costs.tourist_tax);
  if (r.entry_us_citizens) add("entry_us_citizens", r.entry_us_citizens, r.entry_us_citizens.summary);
  return out;
}

/**
 * A city is verified only when every volatile fact is verified or an
 * explicit estimate. Anything still resting on general knowledge, or taken by
 * the pipeline and not yet checked, keeps it at auto_researched.
 */
export function cityStatus(r: CityRecord): KbStatus {
  return volatileFields(r).every((f) => f.verification === "verified" || f.verification === "estimate") ? "verified" : "auto_researched";
}

export function verificationCounts(r: CityRecord): Record<Verification, number> {
  const counts: Record<Verification, number> = { verified: 0, auto: 0, knowledge: 0, estimate: 0 };
  for (const f of volatileFields(r)) counts[f.verification] += 1;
  return counts;
}

const monthIndex = (name: string) => MONTHS.findIndex((m) => name.trim().toLowerCase().startsWith(m.toLowerCase()));

/** ["Apr", "May"] -> [4, 5]. */
export function monthNumbers(names: readonly string[]): number[] {
  return names.map((n) => monthIndex(n) + 1).filter((m) => m > 0);
}

/**
 * Months named by avoid_or_caution: "Aug" -> [8], "Jul-Aug" -> [7, 8],
 * "Nov-Feb" wraps the year. A single date ("27 April") is one bad day, not a
 * bad month, so it gives nothing. Returns null when the text is not understood.
 */
export function spanMonths(text: string): number[] | null {
  const t = text.trim();
  if (/^\d/.test(t)) return /^\d{1,2}(?:-\d{1,2})? [A-Za-z]+$/.test(t) ? [] : null;
  const parts = t.split(/\s*(?:-|–|to)\s*/);
  const idx = parts.map(monthIndex);
  if (idx.some((i) => i < 0) || idx.length > 2) return null;
  if (idx.length === 1) return [idx[0] + 1];
  const out: number[] = [];
  for (let m = idx[0]; ; m = (m + 1) % 12) {
    out.push(m + 1);
    if (m === idx[1]) break;
  }
  return out;
}

export function avoidMonths(r: CityRecord): number[] {
  return [...new Set(r.seasonality.avoid_or_caution.flatMap((a) => spanMonths(a.month) ?? []))].sort((a, b) => a - b);
}

export type GroupState = "complete" | "partial" | "missing";

export interface GroupCoverage {
  group: string;
  weight: number;
  /** Share of the group's checks that pass, 0 to 1. */
  filled: number;
  state: GroupState;
}

const has = (s: string | undefined | null) => Boolean(s && s.trim());

/** Field groups and what "filled" means for each. The first six count double. */
export function coverage(r: CityRecord): GroupCoverage[] {
  const p = r.practical;
  const groups: [string, number, boolean[]][] = [
    [
      "Getting in",
      2,
      [
        r.getting_there.airports.length > 0,
        r.airport_to_center.some((t) => t.minutes !== null),
        r.airport_to_center.some((t) => t.price !== null),
        r.getting_there.main_rail_stations.length > 0 || has(r.getting_there.intercity_bus),
      ],
    ],
    [
      "Getting around",
      2,
      [has(r.getting_around.transit_summary), r.getting_around.tickets.some((t) => t.price !== null), r.getting_around.apps.length > 0, has(r.getting_around.night_transport)],
    ],
    ["See and do", 2, [r.top_attractions.length >= 8]],
    ["Costs", 2, [r.costs.daily_budget > 0, r.costs.hostel_bed[0] > 0, has(r.costs.tourist_tax.summary)]],
    ["Safety", 2, [has(r.safety.overall), r.safety.pickpocket_hotspots.length > 0, r.safety.scams.length > 0, has(r.safety.emergency)]],
    ["Practical", 2, [has(p.tipping), has(p.cash_vs_card), has(p.tap_water), has(p.plug), has(p.closures), has(p.lgbtq), has(p.accessibility)]],
    ["Where to stay", 1, [r.neighborhoods.length >= 4]],
    ["Free and cheap", 1, [r.free_and_cheap.length >= 4, r.hidden_gems.length >= 4, r.student_discounts.length >= 2]],
    ["Food and drink", 1, [r.food_drink.must_try.length >= 4, r.food_drink.cheap_eats.length >= 2, r.food_drink.coffee.length > 0, r.food_drink.markets.length > 0]],
    ["Nightlife", 1, [r.nightlife.areas.length >= 2, r.nightlife.venues.length >= 2, has(r.nightlife.typical_hours), has(r.nightlife.student_nights)]],
    ["Laws", 1, [has(r.cannabis.summary), has(r.alcohol_rules.public_drinking)]],
    ["Trips", 1, [r.day_trips.length >= 4, r.weekend_trips_from_here.length >= 5]],
    ["Events and seasons", 1, [Object.keys(r.events_by_month).length >= 4, r.seasonality.best_months.length > 0, has(r.seasonality.weather_summary)]],
    ["Rules and news", 1, [rulesOf(r).length >= 1, newsOf(r).length >= 1]],
    ["Etiquette", 1, [r.etiquette.length >= 2]],
    ["Sources", 1, [r.sources.length >= 3]],
  ];
  return groups.map(([group, weight, checks]) => {
    const filled = checks.filter(Boolean).length / checks.length;
    return { group, weight, filled, state: filled === 1 ? "complete" : filled > 0 ? "partial" : "missing" };
  });
}

/** Weighted share of field groups filled, 0 to 100. */
export function completeness(r: CityRecord): number {
  const groups = coverage(r);
  const total = groups.reduce((s, g) => s + g.weight, 0);
  return Math.round((100 * groups.reduce((s, g) => s + g.weight * g.filled, 0)) / total);
}

const hostOf = (link: string) => {
  try {
    return new URL(link).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
};

/** Distinct publishers (by site) across the source list and every field source. */
export function publishers(r: CityRecord): string[] {
  const links = [...r.sources.map((s) => s.url), ...volatileFields(r).flatMap((f) => f.sources), ...(r.events_sources ?? [])];
  return [...new Set(links.map(hostOf).filter((h): h is string => h !== null))];
}

const DAY = 86_400_000;

/** 1 for the first six months after research, then falling to 0 at eighteen. */
export function freshness(lastResearched: string, today: string): number {
  const months = (Date.parse(today) - Date.parse(lastResearched)) / DAY / 30.44;
  return Math.min(1, Math.max(0, 1 - (months - 6) / 12));
}

export interface Quality {
  score: number;
  completeness: number;
  verifiedShare: number;
  publishers: number;
  freshness: number;
}

/**
 * 40% completeness, 30% share of volatile facts verified, 15% source
 * diversity (full marks at six publishers), 15% freshness.
 */
export function quality(r: CityRecord, today: string): Quality {
  const fields = volatileFields(r);
  const verifiedShare = fields.length ? fields.filter((f) => f.verification === "verified").length / fields.length : 0;
  const complete = completeness(r);
  const pubs = publishers(r).length;
  const fresh = freshness(r.meta.last_researched, today);
  const score = Math.round(0.4 * complete + 30 * verifiedShare + 15 * Math.min(1, pubs / 6) + 15 * fresh);
  return { score, completeness: complete, verifiedShare, publishers: pubs, freshness: fresh };
}
