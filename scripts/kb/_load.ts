/** Shared loading for the KB scripts: cities, countries, catalog, bounds, stubs. */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { CountriesFile, type CityRecord, type CountryRecord } from "../../packages/kb-schema/src/index.ts";
import { validateCity, type Issue, type ValidationContext } from "../../src/kb/validate.ts";

export const root = new URL("../../", import.meta.url);
export const readJson = (path: string) => JSON.parse(readFileSync(new URL(path, root), "utf8"));

export interface CatalogCity {
  id: string;
  name: string;
  country: string;
  country_code: string;
  region: string;
  lat: number;
  lng: number;
  timezone: string;
  airports: string[];
  fare_code: string;
  cost_level: 1 | 2 | 3;
  aliases: string[];
}

export interface Loaded {
  catalog: CatalogCity[];
  countriesFile: CountriesFile | null;
  countries: Record<string, CountryRecord>;
  countryIssues: string[];
  /** Every file in data/cities, valid or not. */
  cities: { id: string; record: CityRecord | null; issues: Issue[] }[];
  stubs: { id: string; name: string; nearest_city_id: string }[];
}

export function load(only?: string[]): Loaded {
  const catalog: CatalogCity[] = readJson("data/catalog.json");
  const stubs = readJson("data/destination-stubs.json");
  const bounds = readJson("data/country-bounds.json");

  // Countries: the shared file, plus one file per country in data/countries/
  // so several people can research different regions without colliding.
  const file = readJson("data/countries.json");
  const extraDir = new URL("data/countries/", root);
  const extraFiles = existsSync(extraDir) ? readdirSync(extraDir).filter((f) => f.endsWith(".json")).sort() : [];
  const countryIssues: string[] = [];
  for (const f of extraFiles) {
    try {
      const record = readJson(`data/countries/${f}`);
      if (record.code !== f.replace(/\.json$/, "")) countryIssues.push(`countries/${f}: the code "${record.code}" does not match the file name`);
      if (file.countries.some((c: { code: string }) => c.code === record.code)) countryIssues.push(`countries/${f}: ${record.code} is already in data/countries.json`);
      else file.countries.push(record);
    } catch (err) {
      countryIssues.push(`countries/${f}: not valid JSON (${(err as Error).message})`);
    }
  }
  const parsed = CountriesFile.safeParse(file);
  if (!parsed.success) {
    for (const i of parsed.error.issues) {
      const code = i.path[0] === "countries" && typeof i.path[1] === "number" ? `${file.countries[i.path[1]]?.code ?? "?"} ` : "";
      countryIssues.push(`${code}${i.path.join(".")}: ${i.message}`);
    }
  }
  const countries: Record<string, CountryRecord> = parsed.success ? Object.fromEntries(parsed.data.countries.map((c) => [c.code, c])) : {};

  const knownIds = new Set<string>([...catalog.map((c) => c.id), ...stubs.map((s: { id: string }) => s.id)]);
  const byId = new Map(catalog.map((c) => [c.id, c]));
  const dir = new URL("data/cities/", root);
  const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".json")).sort() : [];

  const cities = files
    .map((f) => f.replace(/\.json$/, ""))
    .filter((id) => !only?.length || only.includes(id))
    .map((id) => {
      const ctx: ValidationContext = { countries, knownIds, bounds, catalog: byId.get(id) ?? null };
      let raw: unknown;
      try {
        raw = readJson(`data/cities/${id}.json`);
      } catch (err) {
        return { id, record: null, issues: [{ level: "error" as const, path: "", message: `Not valid JSON: ${(err as Error).message}` }] };
      }
      return { id, ...validateCity(raw, ctx, id) };
    });

  return { catalog, countriesFile: parsed.success ? parsed.data : null, countries, countryIssues, cities, stubs };
}
