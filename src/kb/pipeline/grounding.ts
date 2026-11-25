/**
 * Grounding checks for auto-researched guides. These are plain code, not a
 * model: after the synthesis step writes a draft, nothing in it is trusted
 * until it has been matched back to the sources it was written from.
 *
 * - Every number must appear in a cited source excerpt, or be one the
 *   pipeline computed itself (climate, distances).
 * - Every named sight or venue must match a known entity from OpenTripMap,
 *   OpenStreetMap or Wikivoyage.
 * - No sentence may share more than 12 consecutive words with a source.
 * - A legal fact (cannabis, entry rules) with no official or reputable
 *   source sends the guide to review.
 */
import { fold, wordSimilarity } from "../search.ts";

/** A numbered piece of source text handed to the synthesis step. */
export interface Excerpt {
  id: string;
  url: string;
  license: string;
  text: string;
}

const NUMBER = /\d[\d.,]*\d|\d/g;

/** "1,200" -> "1200", "12,50" -> "12.5", "2.60" -> "2.6", "07" -> "7". */
export function normalizeNumber(raw: string): string | null {
  let t = raw.replace(/[.,]+$/, "");
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/,/g, "");
  else if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) t = t.replace(/\./g, "").replace(",", ".");
  else if (/^\d+,\d{1,2}$/.test(t)) t = t.replace(",", ".");
  const n = Number(t);
  return Number.isFinite(n) ? String(n) : null;
}

/** Every number in a piece of text, normalized. */
export function numbersIn(text: string): string[] {
  return [...text.matchAll(NUMBER)].map((m) => normalizeNumber(m[0])).filter((n): n is string => n !== null);
}

export interface NumberCheck {
  grounded: boolean;
  /** Numbers found in no cited excerpt and not computed by the pipeline. */
  missing: string[];
}

/**
 * Are all the numbers in `value` backed by the excerpts it cites?
 * `computed` lists numbers the pipeline worked out itself. Small counts
 * written into prose ("3 lines", "2 airports") are let through below 10 only
 * when `allowSmall` is set, which is right for free text and wrong for prices.
 */
export function checkNumbers(value: string | number, excerpts: Excerpt[], options: { computed?: number[]; allowSmall?: boolean } = {}): NumberCheck {
  const known = new Set<string>([...excerpts.flatMap((e) => numbersIn(e.text)), ...(options.computed ?? []).map((n) => String(n))]);
  const wanted = typeof value === "number" ? [String(value)] : numbersIn(value);
  const missing = wanted.filter((n) => !known.has(n) && !(options.allowSmall && Number(n) < 10 && Number.isInteger(Number(n))));
  return { grounded: missing.length === 0, missing: [...new Set(missing)] };
}

const words = (text: string) => fold(text).split(" ").filter(Boolean);
const sentences = (text: string) => text.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);

/** The longest run of consecutive words two texts share. */
export function longestSharedRun(a: string, b: string): number {
  const x = words(a);
  const y = words(b);
  if (x.length === 0 || y.length === 0) return 0;
  let best = 0;
  let prev = new Array<number>(y.length + 1).fill(0);
  for (let i = 1; i <= x.length; i++) {
    const row = new Array<number>(y.length + 1).fill(0);
    for (let j = 1; j <= y.length; j++) {
      if (x[i - 1] === y[j - 1]) {
        row[j] = prev[j - 1] + 1;
        if (row[j] > best) best = row[j];
      }
    }
    prev = row;
  }
  return best;
}

export const MAX_SHARED_WORDS = 12;

export interface Overlap {
  sentence: string;
  sourceId: string;
  words: number;
}

/** Sentences that copy more than 12 consecutive words from a source. */
export function findOverlaps(text: string, excerpts: Excerpt[], limit = MAX_SHARED_WORDS): Overlap[] {
  const out: Overlap[] = [];
  for (const sentence of sentences(text)) {
    for (const e of excerpts) {
      const run = longestSharedRun(sentence, e.text);
      if (run > limit) {
        out.push({ sentence, sourceId: e.id, words: run });
        break;
      }
    }
  }
  return out;
}

/** The known entity a name refers to, or null. "The Louvre" matches "Louvre Museum". */
export function matchEntity(name: string, entities: readonly string[]): string | null {
  const strip = (s: string) => fold(s).replace(/^(the|la|le|il|el|der|die|das) /, "");
  const n = strip(name);
  if (!n) return null;
  let best: { entity: string; score: number } | null = null;
  for (const entity of entities) {
    const e = strip(entity);
    if (!e) continue;
    if (e === n) return entity;
    const contained = (e.includes(n) || n.includes(e)) && Math.min(e.length, n.length) >= 5;
    const nw = n.split(" ");
    const ew = e.split(" ");
    const shared = nw.filter((w) => ew.some((v) => v === w || wordSimilarity(w, v) >= 0.75)).length;
    const score = contained ? 0.95 : shared / Math.max(nw.length, ew.length);
    if (score >= 0.6 && (!best || score > best.score)) best = { entity, score };
  }
  return best?.entity ?? null;
}

/** Sites whose word on a law or entry rule is good enough to show without review. */
const OFFICIAL = [/\.gov(\.[a-z]{2})?$/, /\.gouv\.[a-z]{2,}$/, /\.gob\.[a-z]{2,}$/, /\.go\.[a-z]{2}$/, /(^|\.)europa\.eu$/, /(^|\.)state\.gov$/, /(^|\.)admin\.ch$/, /(^|\.)government\.[a-z]{2}$/, /(^|\.)bund\.de$/];
const REPUTABLE = ["reuters.com", "apnews.com", "bbc.com", "bbc.co.uk", "theguardian.com", "euronews.com", "dw.com", "france24.com", "nytimes.com", "norml.org", "euda.europa.eu"];

export function sourceStanding(url: string): "official" | "reputable" | "other" {
  let host: string;
  try {
    host = new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "other";
  }
  if (OFFICIAL.some((p) => p.test(host))) return "official";
  if (REPUTABLE.some((h) => host === h || host.endsWith(`.${h}`))) return "reputable";
  return "other";
}

interface PricedItem {
  name?: string;
  route?: string;
  price: number | null;
  notes?: string;
  verification: string;
  source?: string;
  sources?: string[];
}

export interface GroundingReport {
  /** Prices removed because no cited excerpt states them. */
  droppedPrices: string[];
  /** Sights and venues removed because they match no known place. */
  droppedNames: string[];
  /** Fields whose text copied a source and must be written again. */
  rewrite: { path: string; overlap: Overlap }[];
  /** Legal fields with no official or reputable source. */
  needsReview: string[];
}

/** The parts of a draft guide the grounding pass reads and corrects. */
export interface Draft {
  airport_to_center?: PricedItem[];
  getting_around?: { tickets?: PricedItem[]; transit_summary?: string };
  top_attractions?: { name: string }[];
  nightlife?: { venues?: { name: string }[] };
  cannabis?: { summary?: string; source?: string; sources?: string[] };
  entry_us_citizens?: { summary?: string; source?: string; sources?: string[] };
  tagline?: string;
}

/**
 * Applies the checks to a draft in place and reports what changed.
 * `excerptsByUrl` maps a source URL to its excerpt; `entities` are the place
 * names collected from OpenTripMap, OpenStreetMap and Wikivoyage.
 */
export function groundDraft(draft: Draft, excerpts: Excerpt[], entities: readonly string[]): GroundingReport {
  const report: GroundingReport = { droppedPrices: [], droppedNames: [], rewrite: [], needsReview: [] };
  const byUrl = new Map(excerpts.map((e) => [e.url, e]));
  const cited = (item: { source?: string; sources?: string[] }) =>
    [...(item.source ? [item.source] : []), ...(item.sources ?? [])].map((u) => byUrl.get(u)).filter((e): e is Excerpt => Boolean(e));

  const prices = (items: PricedItem[] | undefined, path: string) => {
    items?.forEach((item, i) => {
      if (item.price === null) return;
      if (!checkNumbers(item.price, cited(item)).grounded) {
        report.droppedPrices.push(`${path}[${i}] ${item.name ?? item.route ?? ""}: ${item.price}`.trim());
        item.price = null;
        item.verification = "estimate";
        item.notes = [item.notes, "No source states a price."].filter(Boolean).join(" ");
      }
    });
  };
  prices(draft.airport_to_center, "airport_to_center");
  prices(draft.getting_around?.tickets, "getting_around.tickets");

  const names = <T extends { name: string }>(items: T[] | undefined, path: string): T[] | undefined => {
    if (!items) return items;
    return items.filter((item) => {
      const ok = matchEntity(item.name, entities) !== null;
      if (!ok) report.droppedNames.push(`${path}: ${item.name}`);
      return ok;
    });
  };
  draft.top_attractions = names(draft.top_attractions, "top_attractions");
  if (draft.nightlife) draft.nightlife.venues = names(draft.nightlife.venues, "nightlife.venues");

  const text: [string, string | undefined][] = [
    ["tagline", draft.tagline],
    ["getting_around.transit_summary", draft.getting_around?.transit_summary],
    ["cannabis.summary", draft.cannabis?.summary],
    ["entry_us_citizens.summary", draft.entry_us_citizens?.summary],
  ];
  for (const [path, value] of text) {
    if (!value) continue;
    const overlap = findOverlaps(value, excerpts)[0];
    if (overlap) report.rewrite.push({ path, overlap });
  }

  for (const [path, field] of [["cannabis", draft.cannabis], ["entry_us_citizens", draft.entry_us_citizens]] as const) {
    if (!field?.summary || /^see country rules/i.test(field.summary)) continue;
    const links = [...(field.source ? [field.source] : []), ...(field.sources ?? [])];
    if (!links.some((u) => sourceStanding(u) !== "other")) report.needsReview.push(path);
  }
  return report;
}
