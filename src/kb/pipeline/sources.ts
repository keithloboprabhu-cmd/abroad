/**
 * Clients for the open data the pipeline reads. Each takes the shared Http
 * (cached, polite) and returns plain data. No keys are needed for any of
 * these; OpenTripMap, which needs one, is separate.
 */
import type { Http } from "./http.ts";

const q = (params: Record<string, string | number>) =>
  Object.entries(params)
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
    .join("&");

// ---- Photon (geocoding on OpenStreetMap data, ODbL) ----

export interface Candidate {
  name: string;
  region: string | null;
  country: string;
  country_code: string;
  lat: number;
  lng: number;
  /** OSM place type: city, town, village, island ... */
  kind: string;
  osm_id: string;
}

const PLACES = new Set(["city", "town", "village", "municipality", "island", "borough", "suburb", "hamlet", "locality"]);

interface PhotonFeature {
  geometry: { coordinates: [number, number] };
  properties: { name?: string; state?: string; county?: string; country?: string; countrycode?: string; osm_key?: string; osm_value?: string; osm_type?: string; osm_id?: number; type?: string };
}

/** Up to five places matching a query. Businesses, addresses and countries are left out. */
export async function geocode(http: Http, query: string): Promise<Candidate[]> {
  const data = await http.json<{ features: PhotonFeature[] }>(`https://photon.komoot.io/api/?${q({ q: query.trim(), limit: 12, lang: "en" })}`);
  const seen = new Set<string>();
  const out: Candidate[] = [];
  for (const f of data.features ?? []) {
    const p = f.properties;
    if (p.osm_key !== "place" || !PLACES.has(p.osm_value ?? "") || !p.name || !p.countrycode || !p.country) continue;
    const key = `${p.name}|${p.countrycode}|${Math.round(f.geometry.coordinates[1] * 5)}|${Math.round(f.geometry.coordinates[0] * 5)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      name: p.name,
      region: p.state ?? p.county ?? null,
      country: p.country,
      country_code: p.countrycode.toUpperCase(),
      lat: f.geometry.coordinates[1],
      lng: f.geometry.coordinates[0],
      kind: p.osm_value!,
      osm_id: `${p.osm_type ?? "N"}${p.osm_id ?? ""}`,
    });
    if (out.length === 5) break;
  }
  return out;
}

// ---- Wikidata (CC0) ----

export interface WikidataPlace {
  qid: string;
  label: string;
  aliases: string[];
  lat: number;
  lng: number;
  population: number | null;
  country_qid: string | null;
  wikipedia: string | null;
  wikivoyage: string | null;
  /** Instance-of ids, for telling a town from a business. */
  kinds: string[];
}

interface WdEntity {
  id: string;
  labels?: Record<string, { value: string }>;
  aliases?: Record<string, { value: string }[]>;
  claims?: Record<string, { mainsnak: { datavalue?: { value: unknown } }; rank?: string }[]>;
  sitelinks?: Record<string, { title: string }>;
}

/** Things that are plainly not a place to visit: a country, a company, a person. */
const NOT_A_PLACE = new Set(["Q6256", "Q3624078", "Q4830453", "Q5", "Q43229", "Q783794"]);

function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}
export { distanceKm };

/** Finds the Wikidata item for a place: same name, coordinates within 25 km of the geocode. */
export async function identify(http: Http, name: string, near: { lat: number; lng: number }): Promise<WikidataPlace | null> {
  const api = "https://www.wikidata.org/w/api.php";
  const search = await http.json<{ search?: { id: string }[] }>(`${api}?${q({ action: "wbsearchentities", search: name, language: "en", type: "item", limit: 10, format: "json", maxlag: 5 })}`);
  const ids = (search.search ?? []).map((s) => s.id);
  if (ids.length === 0) return null;
  const got = await http.json<{ entities?: Record<string, WdEntity> }>(
    `${api}?${q({ action: "wbgetentities", ids: ids.join("|"), props: "labels|aliases|claims|sitelinks", languages: "en", sitefilter: "enwiki|enwikivoyage", format: "json", maxlag: 5 })}`,
  );
  let best: { place: WikidataPlace; score: number } | null = null;
  for (const id of ids) {
    const e = got.entities?.[id];
    const coord = e?.claims?.P625?.[0]?.mainsnak.datavalue?.value as { latitude: number; longitude: number } | undefined;
    if (!e || !coord) continue;
    const kinds = (e.claims?.P31 ?? []).map((c) => (c.mainsnak.datavalue?.value as { id?: string } | undefined)?.id).filter((x): x is string => Boolean(x));
    if (kinds.some((k) => NOT_A_PLACE.has(k))) continue;
    const km = distanceKm(near, { lat: coord.latitude, lng: coord.longitude });
    if (km > 25) continue;
    const pops = (e.claims?.P1082 ?? []).map((c) => Number((c.mainsnak.datavalue?.value as { amount?: string } | undefined)?.amount)).filter(Number.isFinite);
    const place: WikidataPlace = {
      qid: e.id,
      label: e.labels?.en?.value ?? name,
      aliases: (e.aliases?.en ?? []).map((a) => a.value),
      lat: coord.latitude,
      lng: coord.longitude,
      population: pops.length ? Math.max(...pops) : null,
      country_qid: ((e.claims?.P17?.[0]?.mainsnak.datavalue?.value as { id?: string } | undefined)?.id) ?? null,
      wikipedia: e.sitelinks?.enwiki?.title ?? null,
      wikivoyage: e.sitelinks?.enwikivoyage?.title ?? null,
      kinds,
    };
    // Prefer the item with travel coverage, then the closest.
    const score = (place.wikivoyage ? 100 : 0) + (place.wikipedia ? 50 : 0) - km;
    if (!best || score > best.score) best = { place, score };
  }
  return best?.place ?? null;
}

// ---- Wikipedia and Wikivoyage (CC BY-SA 4.0) ----

export interface Page {
  title: string;
  url: string;
  text: string;
}

export async function wikipediaSummary(http: Http, title: string): Promise<Page | null> {
  const data = await http.json<{ title?: string; extract?: string; content_urls?: { desktop?: { page?: string } } }>(
    `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, "_"))}`,
  );
  if (!data.extract) return null;
  return { title: data.title ?? title, url: data.content_urls?.desktop?.page ?? `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`, text: data.extract };
}

export const WIKIVOYAGE_SECTIONS = ["Understand", "Get in", "Get around", "See", "Do", "Buy", "Eat", "Drink", "Sleep", "Stay safe", "Cope", "Respect", "Go next"] as const;

/** A Wikivoyage article split into its top-level sections, as plain text. */
export async function wikivoyageSections(http: Http, title: string): Promise<{ url: string; sections: Record<string, string> } | null> {
  const data = await http.json<{ query?: { pages?: Record<string, { extract?: string; missing?: string }> } }>(
    `https://en.wikivoyage.org/w/api.php?${q({ action: "query", prop: "extracts", explaintext: 1, exsectionformat: "wiki", redirects: 1, titles: title, format: "json", maxlag: 5 })}`,
  );
  const page = Object.values(data.query?.pages ?? {})[0];
  if (!page?.extract) return null;
  const sections: Record<string, string> = {};
  const parts = page.extract.split(/^==\s*([^=].*?)\s*==\s*$/m);
  for (let i = 1; i < parts.length; i += 2) {
    const name = parts[i].trim();
    if ((WIKIVOYAGE_SECTIONS as readonly string[]).includes(name)) sections[name] = parts[i + 1].trim();
  }
  return { url: `https://en.wikivoyage.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`, sections };
}

/** Names Wikivoyage lists under See, Do and Drink: its "=== Heading ===" lines and bulleted entries. */
export function wikivoyageNames(sections: Record<string, string>): string[] {
  const out = new Set<string>();
  for (const key of ["See", "Do", "Drink"]) {
    for (const line of (sections[key] ?? "").split("\n")) {
      const heading = line.match(/^={3,}\s*(.+?)\s*={3,}$/)?.[1];
      // Listings read "Name, address. Description": the name is what precedes the first comma or full stop.
      const listing = line.match(/^([A-ZÀ-Ý][^.,:(]{2,60})[.,(]/)?.[1];
      const name = (heading ?? listing)?.trim();
      if (name && name.split(" ").length <= 8) out.add(name);
    }
  }
  return [...out];
}

// ---- Country basics from Wikidata (for a country the KB has not met) ----

export interface CountryBasics {
  code: string;
  name: string;
  currency: string | null;
  languages: string[];
  driving_side: string | null;
}

const claimIds = (e: WdEntity | undefined, prop: string) =>
  (e?.claims?.[prop] ?? [])
    .filter((c) => c.rank !== "deprecated")
    .map((c) => (c.mainsnak.datavalue?.value as { id?: string } | undefined)?.id)
    .filter((x): x is string => Boolean(x));

/** Currency, official languages and driving side for a country, by its Wikidata id. */
export async function countryBasics(http: Http, countryQid: string, code: string): Promise<CountryBasics | null> {
  const api = "https://www.wikidata.org/w/api.php";
  const get = (ids: string[], props: string) =>
    http.json<{ entities?: Record<string, WdEntity> }>(`${api}?${q({ action: "wbgetentities", ids: ids.join("|"), props, languages: "en", format: "json", maxlag: 5 })}`);
  const country = (await get([countryQid], "labels|claims")).entities?.[countryQid];
  if (!country?.labels?.en) return null;
  // Preferred-rank statements are the current ones (a country may list former currencies).
  const current = (prop: string) => {
    const all = (country.claims?.[prop] ?? []).filter((c) => c.rank !== "deprecated");
    const preferred = all.filter((c) => c.rank === "preferred");
    return (preferred.length ? preferred : all).map((c) => (c.mainsnak.datavalue?.value as { id?: string } | undefined)?.id).filter((x): x is string => Boolean(x));
  };
  const currencyIds = current("P38").slice(0, 2);
  const languageIds = current("P37").slice(0, 6);
  const sideIds = claimIds(country, "P1622").slice(0, 1);
  const linked = [...currencyIds, ...languageIds, ...sideIds];
  const more = linked.length ? ((await get(linked, "labels|claims")).entities ?? {}) : {};
  const iso = (id: string) => ((more[id]?.claims?.P498?.[0]?.mainsnak.datavalue?.value as string | undefined) ?? null);
  return {
    code,
    name: country.labels.en.value,
    currency: currencyIds.map(iso).find(Boolean) ?? null,
    languages: languageIds.map((id) => more[id]?.labels?.en?.value).filter((x): x is string => Boolean(x)),
    driving_side: sideIds[0] ? (more[sideIds[0]]?.labels?.en?.value ?? null) : null,
  };
}

// ---- Open-Meteo archive (CC BY 4.0) ----

export interface MonthlyClimate {
  high: number[];
  low: number[];
  rain_days: number[];
  sun_hours: (number | null)[];
}

const round1 = (x: number) => Math.round(x * 10) / 10;

/** Five-year monthly averages. A rainy day has 1 mm or more. */
export async function climateFor(http: Http, at: { lat: number; lng: number }, years: [number, number] = [2021, 2025]): Promise<{ url: string; climate: MonthlyClimate }> {
  const url = `https://archive-api.open-meteo.com/v1/archive?${q({ latitude: at.lat.toFixed(4), longitude: at.lng.toFixed(4), start_date: `${years[0]}-01-01`, end_date: `${years[1]}-12-31`, daily: "temperature_2m_max,temperature_2m_min,precipitation_sum,sunshine_duration", timezone: "UTC" })}`;
  const d = (await http.json<{ daily: { time: string[]; temperature_2m_max: (number | null)[]; temperature_2m_min: (number | null)[]; precipitation_sum: (number | null)[]; sunshine_duration: (number | null)[] } }>(url)).daily;
  const sum = Array.from({ length: 12 }, () => ({ hi: 0, lo: 0, n: 0, wet: 0, sun: 0, sunN: 0 }));
  d.time.forEach((day, i) => {
    const hi = d.temperature_2m_max[i];
    const lo = d.temperature_2m_min[i];
    if (hi == null || lo == null) return;
    const s = sum[Number(day.slice(5, 7)) - 1];
    s.hi += hi;
    s.lo += lo;
    s.n += 1;
    if ((d.precipitation_sum[i] ?? 0) >= 1) s.wet += 1;
    const sun = d.sunshine_duration[i];
    if (sun != null) {
      s.sun += sun / 3600;
      s.sunN += 1;
    }
  });
  const span = years[1] - years[0] + 1;
  return {
    url,
    climate: {
      high: sum.map((s) => round1(s.hi / s.n)),
      low: sum.map((s) => round1(s.lo / s.n)),
      rain_days: sum.map((s) => round1(s.wet / span)),
      sun_hours: sum.map((s) => (s.sunN ? round1(s.sun / s.sunN) : null)),
    },
  };
}
