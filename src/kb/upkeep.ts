/**
 * Keeping the KB fresh: how old each volatile fact is, which cities need a
 * refresh and in what order, when a city may be promoted to verified, what
 * changed between two versions of a guide, and moving guides to a new year.
 *
 * Pure functions over records. The scripts in scripts/kb and the database's
 * nightly job use them; nothing here talks to a network.
 */
import type { CityRecord } from "../../packages/kb-schema/src/index.ts";
import { volatileFields, type VolatileField } from "./record.ts";

/** A volatile fact older than this gets a field refresh. */
export const STALE_FIELD_MONTHS = 6;
/** A whole guide older than this gets a full refresh. */
export const STALE_CITY_MONTHS = 12;
/** Open reports on one field that put it under review. */
export const REVIEW_THRESHOLD = 3;
/** Requests that send an auto-researched city to the top of the review queue. */
export const POPULAR_REQUESTS = 10;

const DAY = 86_400_000;
const monthsBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / DAY / 30.44;

export interface FieldAge extends VolatileField {
  /** When its newest source was read; the guide's research date when it names none. */
  accessed: string;
  months: number;
}

/** Every volatile fact with the date it was last checked. */
export function fieldAges(r: CityRecord, today: string): FieldAge[] {
  const read = new Map(r.sources.map((s) => [s.url, s.accessed]));
  return volatileFields(r).map((f) => {
    const dates = f.sources.map((u) => read.get(u)).filter((d): d is string => Boolean(d));
    const accessed = dates.length ? dates.sort().at(-1)! : r.meta.last_researched;
    return { ...f, accessed, months: monthsBetween(accessed, today) };
  });
}

export interface RefreshJob {
  cityId: string;
  kind: "refresh" | "field_refresh";
  /** The facts to re-check; empty for a full refresh. */
  fields: string[];
  /** The oldest date among them. */
  oldest: string;
  /** Students asking for or wishing for the city. */
  demand: number;
  reason: string;
}

/**
 * What to refresh, most wanted first. A guide past twelve months is redone
 * whole; otherwise facts past six months are re-checked one by one. Facts
 * that defer to the country record are left to the country's own refresh.
 */
export function refreshPlan(cities: { id: string; record: CityRecord }[], today: string, demand: ReadonlyMap<string, number> = new Map()): RefreshJob[] {
  const jobs: RefreshJob[] = [];
  for (const { id, record } of cities) {
    const want = demand.get(id) ?? 0;
    const age = monthsBetween(record.meta.last_researched, today);
    if (age >= STALE_CITY_MONTHS) {
      jobs.push({ cityId: id, kind: "refresh", fields: [], oldest: record.meta.last_researched, demand: want, reason: `Guide is ${Math.floor(age)} months old` });
      continue;
    }
    const stale = fieldAges(record, today).filter((f) => !f.defersToCountry && f.months >= STALE_FIELD_MONTHS);
    if (stale.length === 0) continue;
    const oldest = stale.map((f) => f.accessed).sort()[0];
    jobs.push({
      cityId: id,
      kind: "field_refresh",
      fields: stale.map((f) => f.path),
      oldest,
      demand: want,
      reason: `${stale.length} ${stale.length === 1 ? "fact" : "facts"} past ${STALE_FIELD_MONTHS} months`,
    });
  }
  return jobs.sort((a, b) => b.demand - a.demand || a.oldest.localeCompare(b.oldest) || a.cityId.localeCompare(b.cityId));
}

export interface ReportLike {
  fieldPath: string;
  kind: "outdated" | "wrong" | "closed" | "missing" | "unsafe";
  status: "open" | "accepted" | "rejected";
}

/** Fields with enough open reports to show "Being checked". */
export function fieldsUnderReview(reports: readonly ReportLike[]): string[] {
  const open = new Map<string, number>();
  for (const r of reports) if (r.status === "open") open.set(r.fieldPath, (open.get(r.fieldPath) ?? 0) + 1);
  return [...open].filter(([, n]) => n >= REVIEW_THRESHOLD).map(([path]) => path);
}

/**
 * A city can be promoted to verified when every volatile fact is verified or
 * an explicit estimate and no "unsafe" report is open. Returns what is in the
 * way otherwise.
 */
export function canPromote(r: CityRecord, reports: readonly ReportLike[] = []): { ok: boolean; blockers: string[] } {
  const blockers = volatileFields(r)
    .filter((f) => f.verification !== "verified" && f.verification !== "estimate")
    .map((f) => `${f.path} is ${f.verification === "auto" ? "auto-researched" : "from general knowledge"}`);
  const unsafe = reports.filter((x) => x.kind === "unsafe" && x.status === "open").length;
  if (unsafe) blockers.push(`${unsafe} open "unsafe" ${unsafe === 1 ? "report" : "reports"}`);
  return { ok: blockers.length === 0, blockers };
}

export interface QueueRow {
  id: string;
  status: "stub" | "auto_researched" | "verified" | "needs_review";
  quality: number;
  requests: number;
  openReports: number;
  unsafeReports: number;
}

/**
 * Review queue order: anything with an open "unsafe" report, then popular
 * auto-researched cities, then cities under review, then by open reports,
 * then lowest quality first.
 */
export function queueOrder<T extends QueueRow>(rows: readonly T[]): T[] {
  const band = (r: QueueRow) =>
    r.unsafeReports > 0 ? 0 : r.status === "auto_researched" && r.requests >= POPULAR_REQUESTS ? 1 : r.status === "needs_review" ? 2 : r.status === "verified" ? 4 : 3;
  return [...rows].sort((a, b) => band(a) - band(b) || b.openReports - a.openReports || a.quality - b.quality || b.requests - a.requests || a.id.localeCompare(b.id));
}

const money = (n: number | null, cur: string) => {
  if (n === null) return "no price";
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: cur, minimumFractionDigits: Number.isInteger(n) ? 0 : 2 }).format(n);
  } catch {
    return `${cur} ${n}`;
  }
};
const VERIFIED_LABEL: Record<string, string> = { verified: "verified", auto: "auto-researched", knowledge: "from general knowledge", estimate: "an estimate" };

/**
 * A short, plain list of what changed between two versions of a guide, for
 * "What changed" on the guide and the version's change note. Looks at the
 * facts students act on: prices, taxes, laws, entry, rules and news.
 */
export function changeNotes(prev: CityRecord, next: CityRecord, limit = 8): string[] {
  const out: string[] = [];
  const byRoute = new Map(prev.airport_to_center.map((t) => [`${t.from_iata} ${t.route}`, t]));
  for (const t of next.airport_to_center) {
    const was = byRoute.get(`${t.from_iata} ${t.route}`);
    if (!was) out.push(`New way in from the airport: ${t.route}`);
    else if (was.price !== t.price) out.push(`${t.route}: ${money(was.price, was.currency)} → ${money(t.price, t.currency)}`);
  }
  const tickets = new Map(prev.getting_around.tickets.map((t) => [t.name, t]));
  for (const t of next.getting_around.tickets) {
    const was = tickets.get(t.name);
    if (was && was.price !== t.price) out.push(`${t.name}: ${money(was.price, was.currency)} → ${money(t.price, t.currency)}`);
  }
  const sights = new Map(prev.top_attractions.map((a) => [a.name, a]));
  for (const a of next.top_attractions) {
    const was = sights.get(a.name);
    if (!was) out.push(`Added to the top sights: ${a.name}`);
    else if (was.price_note !== a.price_note) out.push(`${a.name}: new ticket details`);
  }
  if (prev.costs.tourist_tax.summary !== next.costs.tourist_tax.summary) out.push("Tourist tax updated");
  if (prev.costs.daily_budget !== next.costs.daily_budget)
    out.push(`Daily budget: ${prev.costs.currency} ${prev.costs.daily_budget} → ${next.costs.currency} ${next.costs.daily_budget}`);
  if (prev.cannabis.status !== next.cannabis.status || prev.cannabis.summary !== next.cannabis.summary) out.push("Cannabis laws updated");
  if (prev.alcohol_rules.public_drinking !== next.alcohol_rules.public_drinking || prev.alcohol_rules.drinking_age !== next.alcohol_rules.drinking_age)
    out.push("Drinking rules updated");
  if ((prev.entry_us_citizens?.summary ?? "") !== (next.entry_us_citizens?.summary ?? "")) out.push("Entry rules for US citizens updated");
  const listDiff = (label: string, before: string[], after: string[]) => {
    const added = after.filter((x) => !before.includes(x)).length;
    if (added) out.push(`${added} new ${added === 1 ? label : `${label}s`}`);
  };
  listDiff("rule or fine", rulesOfAny(prev), rulesOfAny(next));
  listDiff("thing new this year", newsOfAny(prev), newsOfAny(next));
  const before = new Map(volatileFields(prev).map((f) => [f.path, f.verification]));
  const upgraded = volatileFields(next).filter((f) => f.verification === "verified" && before.has(f.path) && before.get(f.path) !== "verified").length;
  if (upgraded) out.push(`${upgraded} ${upgraded === 1 ? "fact" : "facts"} now verified`);
  for (const f of volatileFields(next)) {
    const was = before.get(f.path);
    if (was === "verified" && f.verification !== "verified") out.push(`${f.path} is now ${VERIFIED_LABEL[f.verification]}`);
  }
  return out.length > limit ? [...out.slice(0, limit - 1), `and ${out.length - limit + 1} more changes`] : out;
}

// Records of different years have different keys; these read whichever one is there.
const yearList = (r: object, prefix: string): string[] => {
  const key = Object.keys(r).find((k) => new RegExp(`^${prefix}_\\d{4}$`).test(k));
  return key ? ((r as Record<string, unknown>)[key] as string[]) : [];
};
const rulesOfAny = (r: object) => yearList(r, "rules_and_fines");
const newsOfAny = (r: object) => yearList(r, "whats_new");

/** The year a raw guide file is written for, from its `rules_and_fines_YYYY` key. */
export function recordYear(raw: Record<string, unknown>): number | null {
  const key = Object.keys(raw).find((k) => /^rules_and_fines_\d{4}$/.test(k));
  return key ? Number(key.slice(-4)) : null;
}

/**
 * Moves a raw guide to a new year. Last year's rules and news go under
 * `history`. The rules carry over, because most are still in force until
 * someone checks; the news list starts empty. A note to re-check the rules
 * joins `verify_before_launch`. Key order is kept so diffs stay small.
 */
export function rolloverRecord(raw: Record<string, unknown>, to: number): Record<string, unknown> {
  const from = recordYear(raw);
  if (from === null || from >= to) return raw;
  const rules = raw[`rules_and_fines_${from}`] as string[];
  const news = (raw[`whats_new_${from}`] as string[] | undefined) ?? [];
  const history = { ...((raw.history as Record<string, unknown> | undefined) ?? {}), [String(from)]: { rules_and_fines: rules, whats_new: news } };
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (k === `rules_and_fines_${from}`) out[`rules_and_fines_${to}`] = rules;
    else if (k === `whats_new_${from}`) {
      out[`whats_new_${to}`] = [];
      out.history = history;
    } else if (k !== "history") out[k] = v;
  }
  if (!("history" in out)) out.history = history;
  const meta = out.meta as { verify_before_launch?: string[] } | undefined;
  const note = `Rules and fines for ${to}`;
  if (meta && !meta.verify_before_launch?.includes(note)) out.meta = { ...meta, verify_before_launch: [...(meta.verify_before_launch ?? []), note] };
  return out;
}
