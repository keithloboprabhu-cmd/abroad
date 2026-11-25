/**
 * The on-demand research pipeline: from a place a student picked to a
 * researched stub, in logged, idempotent stages.
 *
 *   identify -> country -> airports -> guide_text -> climate -> costs
 *
 * A stage that fails is logged and skipped; the rest still run, so a partial
 * result is still useful. The synthesis stage (a language model writing the
 * full guide from these sources) plugs in after `costs` and is followed by
 * the grounding checks in ./grounding.ts.
 */
import type { CountryRecord, KbIndexEntry } from "../../../packages/kb-schema/src/index.ts";
import { seasons, weatherSummary } from "../climate.ts";
import { findDuplicate, fold } from "../search.ts";
import type { Excerpt } from "./grounding.ts";
import type { Http } from "./http.ts";
import { climateFor, countryBasics, distanceKm, identify, wikipediaSummary, wikivoyageNames, wikivoyageSections, type Candidate, type CountryBasics, type MonthlyClimate, type WikidataPlace } from "./sources.ts";

/** One row of data/airports.json: [iata, name, lat, lng, country, size]. */
export type AirportRow = [string, string, number, number, string, number];

export interface NearbyAirport {
  iata: string;
  name: string;
  km: number;
  country: string;
  /** 3 large, 2 medium, 1 small. */
  size: number;
}

/** Commercial airports within 150 km, nearest first, large ones favored over tiny strips. */
export function nearestAirports(at: { lat: number; lng: number }, airports: AirportRow[], limitKm = 150, max = 4): NearbyAirport[] {
  return airports
    .map(([iata, name, lat, lng, country, size]) => ({ iata, name, country, size, km: Math.round(distanceKm(at, { lat, lng })) }))
    .filter((a) => a.km <= limitKm)
    .sort((a, b) => a.km / (a.size === 3 ? 1.6 : a.size === 2 ? 1.2 : 1) - b.km / (b.size === 3 ? 1.6 : b.size === 2 ? 1.2 : 1))
    .slice(0, max);
}

export const slugify = (name: string) => fold(name).replace(/ /g, "-");

export type StageName = "identify" | "country" | "airports" | "guide_text" | "climate" | "costs";

export interface StageLog {
  stage: StageName;
  ok: boolean;
  ms: number;
  /** URLs fetched from the network during the stage. */
  sources: string[];
  error?: string;
}

export interface SourceRow {
  id: string;
  url: string;
  title: string;
  publisher: string;
  license: string;
}

export interface ResearchResult {
  /** Present even when later stages fail: enough to wish for and rank. */
  stub: {
    id: string;
    name: string;
    aliases: string[];
    wikidata_qid: string | null;
    country_code: string;
    country: string;
    region: string | null;
    lat: number;
    lng: number;
    timezone: string | null;
    currency: string | null;
    languages: string[];
    /** Temporary: the opening of the Wikipedia summary. */
    tagline: string | null;
    population: number | null;
  };
  /** Set when the place is already in the KB; nothing else is researched. */
  duplicateOf: string | null;
  /** Too small for a full guide: attach it to this KB city as a destination stub instead. */
  attachTo: string | null;
  airports: NearbyAirport[];
  climate: MonthlyClimate | null;
  seasonality: { best_months: number[]; avoid_months: number[]; weather_summary: string } | null;
  /** Lodging and daily cost bands borrowed from the nearest KB cities; always an estimate. */
  costs: { budget_tier: number; basis: string[] } | null;
  /** New country: basics only, with entry rules and cannabis law left for review. */
  newCountry: CountryBasics | null;
  excerpts: Excerpt[];
  /** Place names the grounding check will accept. */
  entities: string[];
  sources: SourceRow[];
  log: StageLog[];
  status: "succeeded" | "partial" | "failed";
}

export interface ResearchDeps {
  http: Http;
  /** The KB as it stands, for deduping and borrowing costs. */
  cities: (Pick<KbIndexEntry, "id" | "name" | "aliases" | "lat" | "lng" | "country_code" | "timezone" | "budget_tier" | "status"> & { wikidata_qid?: string | null })[];
  countries: Record<string, Pick<CountryRecord, "code" | "name" | "currency" | "languages">>;
  airports: AirportRow[];
  now?: () => number;
}

const firstSentence = (text: string) => text.match(/^.*?[.!?](?=\s|$)/)?.[0] ?? text;
const MAX_EXCERPT = 6000;

export async function researchCity(candidate: Candidate, deps: ResearchDeps): Promise<ResearchResult> {
  const { http } = deps;
  const now = deps.now ?? Date.now;
  const log: StageLog[] = [];
  const excerpts: Excerpt[] = [];
  const sources: SourceRow[] = [];
  const entities = new Set<string>();

  async function stage<T>(name: StageName, run: () => Promise<T>): Promise<T | null> {
    const before = http.fetched.length;
    const started = now();
    try {
      const value = await run();
      log.push({ stage: name, ok: true, ms: now() - started, sources: http.fetched.slice(before) });
      return value;
    } catch (err) {
      log.push({ stage: name, ok: false, ms: now() - started, sources: http.fetched.slice(before), error: err instanceof Error ? err.message : String(err) });
      return null;
    }
  }
  const cite = (row: SourceRow, text?: string) => {
    sources.push(row);
    if (text) excerpts.push({ id: row.id, url: row.url, license: row.license, text: text.slice(0, MAX_EXCERPT) });
  };

  const result: ResearchResult = {
    stub: {
      id: slugify(candidate.name),
      name: candidate.name,
      aliases: [],
      wikidata_qid: null,
      country_code: candidate.country_code,
      country: candidate.country,
      region: candidate.region,
      lat: candidate.lat,
      lng: candidate.lng,
      timezone: null,
      currency: null,
      languages: [],
      tagline: null,
      population: null,
    },
    duplicateOf: null,
    attachTo: null,
    airports: [],
    climate: null,
    seasonality: null,
    costs: null,
    newCountry: null,
    excerpts,
    entities: [],
    sources,
    log,
    status: "failed",
  };

  // 1. Identify: the Wikidata item, then check the KB does not already have this place.
  const place: WikidataPlace | null = await stage("identify", () => identify(http, candidate.name, candidate));
  if (place) {
    Object.assign(result.stub, { wikidata_qid: place.qid, aliases: place.aliases.slice(0, 8), population: place.population, lat: place.lat, lng: place.lng });
    cite({ id: `wikidata:${place.qid}`, url: `https://www.wikidata.org/wiki/${place.qid}`, title: `${place.label} on Wikidata`, publisher: "Wikidata", license: "CC0" });
  }
  const duplicate = findDuplicate({ name: candidate.name, country_code: candidate.country_code, lat: result.stub.lat, lng: result.stub.lng, wikidata_qid: place?.qid }, deps.cities);
  if (duplicate) {
    result.duplicateOf = duplicate.id;
    result.status = "succeeded";
    return result;
  }
  if (deps.cities.some((c) => c.id === result.stub.id)) result.stub.id = `${result.stub.id}-${candidate.country_code.toLowerCase()}`;

  // 2. Country context: the KB's record, or basics for a country it has not met.
  const sameCountry = deps.cities.filter((c) => c.country_code === candidate.country_code).map((c) => ({ c, km: distanceKm(result.stub, c) })).sort((a, b) => a.km - b.km);
  // The nearest KB city in the country shares its clock, near enough for a stub.
  result.stub.timezone = sameCountry[0]?.c.timezone ?? null;
  await stage("country", async () => {
    const known = deps.countries[candidate.country_code];
    if (known) {
      result.stub.currency = known.currency.slice(0, 3);
      result.stub.languages = known.languages;
    } else {
      const basics = place?.country_qid ? await countryBasics(http, place.country_qid, candidate.country_code) : null;
      if (!basics) throw new Error(`No country data for ${candidate.country_code}`);
      result.newCountry = basics;
      result.stub.currency = basics.currency;
      result.stub.languages = basics.languages;
      cite({ id: `wikidata:${place!.country_qid}`, url: `https://www.wikidata.org/wiki/${place!.country_qid}`, title: `${basics.name} on Wikidata`, publisher: "Wikidata", license: "CC0" });
    }
  });

  // 3. Airports within 150 km, from the bundled OurAirports data.
  await stage("airports", async () => {
    result.airports = nearestAirports(result.stub, deps.airports);
    cite({ id: "ourairports", url: "https://ourairports.com/data/", title: "OurAirports", publisher: "OurAirports", license: "Public domain" });
  });

  // 4. Guide text: Wikipedia for a summary, Wikivoyage for the travel sections.
  const hasVoyage = await stage("guide_text", async () => {
    const title = place?.wikipedia ?? candidate.name;
    const summary = await wikipediaSummary(http, title).catch(() => null);
    if (summary) {
      result.stub.tagline = firstSentence(summary.text);
      cite({ id: "wikipedia", url: summary.url, title: `${summary.title} on Wikipedia`, publisher: "Wikipedia", license: "CC BY-SA 4.0" }, summary.text);
    }
    const voyage = place?.wikivoyage ? await wikivoyageSections(http, place.wikivoyage) : null;
    if (voyage) {
      for (const [name, text] of Object.entries(voyage.sections)) {
        cite({ id: `wikivoyage:${slugify(name)}`, url: `${voyage.url}#${name.replace(/ /g, "_")}`, title: `${place!.wikivoyage}: ${name} (Wikivoyage)`, publisher: "Wikivoyage", license: "CC BY-SA 4.0" }, text);
      }
      for (const name of wikivoyageNames(voyage.sections)) entities.add(name);
    }
    if (!summary && !voyage) throw new Error("Neither Wikipedia nor Wikivoyage has an article");
    return Boolean(voyage);
  });

  // A very small place with no travel article is a destination stub on its nearest KB city, not a city.
  if (!hasVoyage && (result.stub.population ?? 0) < 5000) {
    const nearest = deps.cities.map((c) => ({ c, km: distanceKm(result.stub, c) })).sort((a, b) => a.km - b.km)[0];
    result.attachTo = nearest?.c.id ?? null;
  }

  // 5. Climate: five-year monthly averages, and the seasons they imply.
  await stage("climate", async () => {
    const { url, climate } = await climateFor(http, result.stub);
    result.climate = climate;
    const s = seasons(climate);
    result.seasonality = { best_months: s.best, avoid_months: s.avoid, weather_summary: weatherSummary(climate) };
    cite({ id: "open-meteo", url, title: "Open-Meteo historical weather", publisher: "Open-Meteo", license: "CC BY 4.0" });
  });

  // 6. Costs: borrowed from the nearest researched cities in the country, nudged by size.
  await stage("costs", async () => {
    const researched = sameCountry.filter((x) => x.c.status !== "stub").slice(0, 3);
    if (researched.length === 0) throw new Error("No researched city in this country to estimate from");
    const mean = researched.reduce((s, x) => s + x.c.budget_tier, 0) / researched.length;
    // Small towns run a tier cheaper than the big cities around them.
    const size = (result.stub.population ?? 100_000) < 150_000 ? -0.5 : 0;
    result.costs = { budget_tier: Math.min(5, Math.max(1, Math.round(mean + size))), basis: researched.map((x) => x.c.id) };
  });

  result.entities = [...entities];
  const failed = log.filter((l) => !l.ok).length;
  result.status = failed === 0 ? "succeeded" : failed === log.length ? "failed" : "partial";
  return result;
}
