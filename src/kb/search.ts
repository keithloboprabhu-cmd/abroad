/**
 * KB search over the bundled index: names, aliases and fuzzy matches.
 *
 * Ranks the same way as the SQL function kb_search (see the KB migration):
 * exact name or alias, then name prefix, alias prefix, word prefix, and last
 * trigram similarity. Ties go to the nearer city when `near` is given.
 */
import type { KbIndexEntry } from "@kb/schema";

/** Lower-case, no accents, single spaces: "São Paulo" -> "sao paulo". */
export function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ı/g, "i")
    .replace(/ø/g, "o")
    .replace(/ł/g, "l")
    .replace(/ß/g, "ss")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function trigrams(word: string): Set<string> {
  const padded = `  ${word} `;
  const out = new Set<string>();
  for (let i = 0; i < padded.length - 2; i++) out.add(padded.slice(i, i + 3));
  return out;
}

/** Share of the query's trigrams found in the best-matching word of `text`. */
export function wordSimilarity(query: string, text: string): number {
  const q = trigrams(query);
  if (q.size === 0) return 0;
  let best = 0;
  for (const word of text.split(" ")) {
    const w = trigrams(word);
    let shared = 0;
    for (const t of q) if (w.has(t)) shared += 1;
    best = Math.max(best, shared / (q.size + w.size - shared));
  }
  return best;
}

export const FUZZY_THRESHOLD = 0.45;

export interface SearchHit<T> {
  city: T;
  score: number;
}

type Searchable = Pick<KbIndexEntry, "id" | "name" | "aliases" | "lat" | "lng">;

function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function scoreCity(foldedQuery: string, city: Searchable): number {
  const name = fold(city.name);
  const aliases = city.aliases.map(fold);
  if (name === foldedQuery || aliases.includes(foldedQuery)) return 3;
  if (name.startsWith(foldedQuery)) return 2;
  if (aliases.some((a) => a.startsWith(foldedQuery))) return 1.8;
  const text = [name, ...aliases].join(" ");
  if (` ${text}`.includes(` ${foldedQuery}`)) return 1.5;
  const similarity = wordSimilarity(foldedQuery, text);
  return similarity > FUZZY_THRESHOLD ? similarity : 0;
}

export function searchCities<T extends Searchable>(
  query: string,
  cities: readonly T[],
  options: { near?: { lat: number; lng: number } | null; limit?: number } = {},
): SearchHit<T>[] {
  const q = fold(query);
  if (!q) return [];
  const hits: (SearchHit<T> & { km: number })[] = [];
  for (const city of cities) {
    const score = scoreCity(q, city);
    if (score > 0) hits.push({ city, score, km: options.near ? km(options.near, city) : 0 });
  }
  hits.sort((a, b) => b.score - a.score || a.km - b.km || a.city.name.localeCompare(b.city.name));
  return hits.slice(0, options.limit ?? 8).map(({ city, score }) => ({ city, score }));
}

/**
 * Is this the same place as a KB city? Used before creating a new city:
 * a match on Wikidata id, or the same country with a matching name or alias
 * (or a near-identical one) less than 15 km away.
 */
export function findDuplicate<T extends Searchable & { country_code: string; wikidata_qid?: string | null }>(
  candidate: { name: string; country_code: string; lat: number; lng: number; wikidata_qid?: string | null },
  cities: readonly T[],
): T | null {
  if (candidate.wikidata_qid) {
    const same = cities.find((c) => c.wikidata_qid && c.wikidata_qid === candidate.wikidata_qid);
    if (same) return same;
  }
  const q = fold(candidate.name);
  for (const city of cities) {
    if (city.country_code !== candidate.country_code) continue;
    const names = [fold(city.name), ...city.aliases.map(fold)];
    const exact = names.includes(q);
    const close = exact || names.some((n) => wordSimilarity(q, n) >= 0.7);
    if (exact || (close && km(candidate, city) < 15)) return city;
  }
  return null;
}
