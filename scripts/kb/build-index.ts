/**
 * Builds the small city index the app bundles (src/kb/index.generated.json)
 * from the catalog, the climate data and any researched guides in data/cities.
 *
 * A city with no guide yet is a stub: its optimizer hints are derived from
 * climate and conservative defaults until research fills them in.
 *
 *   node scripts/kb/build-index.ts
 */
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { seasons } from "../../src/kb/climate.ts";

const root = new URL("../../", import.meta.url);
const read = async (path: string) => JSON.parse(await readFile(new URL(path, root), "utf8"));

interface CatalogCity {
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

const catalog: CatalogCity[] = await read("data/catalog.json");
const climate = existsSync(new URL("data/climate.json", root)) ? (await read("data/climate.json")).cities : {};

const months = (value: unknown): number[] | null =>
  Array.isArray(value) && value.every((m) => Number.isInteger(m) && m >= 1 && m <= 12) ? value : null;

let stubs = 0;
let missingClimate = 0;
const index = [];
for (const city of catalog) {
  const guidePath = `data/cities/${city.id}.json`;
  const guide = existsSync(new URL(guidePath, root)) ? await read(guidePath) : null;
  const weather = climate[city.id] ?? null;
  if (!weather) missingClimate += 1;
  if (!guide) stubs += 1;

  const derived = weather ? seasons(weather) : { best: [], avoid: [] };
  const hints = guide?.optimizer ?? null;
  const season = guide?.seasonality ?? null;

  index.push({
    id: city.id,
    name: guide?.name ?? city.name,
    aliases: city.aliases,
    country: city.country,
    country_code: city.country_code,
    region: city.region,
    lat: city.lat,
    lng: city.lng,
    timezone: city.timezone,
    airports: city.airports,
    fare_code: city.fare_code,
    status: guide?.meta?.status ?? (guide ? "auto_researched" : "stub"),
    budget_tier: hints?.budget_tier ?? city.cost_level + 1,
    min_stay_days: hints?.min_stay_days ?? 2,
    trip_tags: hints?.trip_tags ?? [],
    best_months: months(hints?.best_months) ?? months(season?.best_months) ?? derived.best,
    avoid_months: months(hints?.avoid_months) ?? months(season?.avoid_months) ?? derived.avoid,
    hints: hints ? "research" : "derived",
    climate: weather,
  });
}

await writeFile(new URL("src/kb/index.generated.json", root), "[\n" + index.map((c) => "  " + JSON.stringify(c)).join(",\n") + "\n]\n");
console.log(`${index.length} cities in the index: ${index.length - stubs} with a guide, ${stubs} stubs, ${missingClimate} without climate data.`);
