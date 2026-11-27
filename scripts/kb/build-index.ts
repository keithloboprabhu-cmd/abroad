/**
 * Builds what the app reads from the knowledge base:
 *
 * - src/kb/index.generated.json: a small entry per city, bundled so search,
 *   the globe and the optimizer work offline
 * - public/kb/cities/<id>.json: the full guide, fetched when a guide opens
 * - public/kb/countries.json and public/kb/stubs.json
 *
 * A city with no guide yet is a stub: its optimizer hints are derived from
 * climate and conservative defaults until research fills them in.
 *
 *   node scripts/kb/build-index.ts
 */
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { seasons } from "../../src/kb/climate.ts";
import { avoidMonths, cityStatus, monthNumbers, quality } from "../../src/kb/record.ts";
import { parseTouristTax } from "../../src/kb/touristTaxParse.ts";
import { load, readJson, root } from "./_load.ts";

const { catalog, cities, countriesFile, stubs } = load();
const climate = existsSync(new URL("data/climate.json", root)) ? readJson("data/climate.json").cities : {};
const today = new Date().toISOString().slice(0, 10);

const out = new URL("public/kb/", root);
rmSync(out, { recursive: true, force: true });
mkdirSync(new URL("cities/", out), { recursive: true });

const guides = new Map(cities.filter((c) => c.record && !c.issues.some((i) => i.level === "error")).map((c) => [c.id, c.record!]));
const skipped = cities.filter((c) => !guides.has(c.id)).map((c) => c.id);

let missingClimate = 0;
const index = catalog.map((city) => {
  const guide = guides.get(city.id);
  const weather = climate[city.id] ?? null;
  if (!weather) missingClimate += 1;
  const derived = weather ? seasons(weather) : { best: [], avoid: [] };

  if (guide) writeFileSync(new URL(`cities/${city.id}.json`, out), JSON.stringify(guide));

  const tax = guide ? parseTouristTax(guide.costs.tourist_tax.summary) : null;
  const main = guide?.getting_there.airports[0]?.iata;
  const priced = guide?.airport_to_center.filter((t) => t.price !== null && t.from_iata === main).map((t) => t.price!) ?? [];

  return {
    id: city.id,
    name: city.name,
    aliases: city.aliases,
    country: city.country,
    country_code: city.country_code,
    region: city.region,
    lat: city.lat,
    lng: city.lng,
    timezone: city.timezone,
    airports: city.airports,
    fare_code: city.fare_code,
    status: guide ? cityStatus(guide) : "stub",
    budget_tier: guide?.optimizer.budget_tier ?? city.cost_level + 1,
    min_stay_days: guide?.optimizer.min_stay_days ?? 2,
    trip_tags: guide?.optimizer.trip_tags ?? [],
    best_months: guide ? monthNumbers(guide.seasonality.best_months) : derived.best,
    avoid_months: guide ? avoidMonths(guide) : derived.avoid,
    hints: guide ? "research" : "derived",
    climate: weather,
    ...(guide
      ? {
          guide: {
            tagline: guide.tagline,
            currency: guide.currency,
            ideal_stay_days: guide.optimizer.ideal_stay_days,
            crowd_peaks: monthNumbers(guide.optimizer.crowd_peaks),
            daytrip_hub: guide.optimizer.daytrip_hub,
            daily_budget: guide.costs.daily_budget,
            hostel_bed: guide.costs.hostel_bed,
            costs_currency: guide.costs.currency,
            tourist_tax: tax?.kind === "rule" ? tax.rule : null,
            ...(tax?.kind === "rule" && tax.currency && tax.currency !== guide.currency ? { tourist_tax_currency: tax.currency } : {}),
            // Guides list the usual way in first; the cheapest can be a night bus.
            airport_transfer: priced.length ? priced[0] : null,
            quality: quality(guide, today).score,
            last_researched: guide.meta.last_researched,
          },
        }
      : {}),
  };
});

writeFileSync(new URL("src/kb/index.generated.json", root), "[\n" + index.map((c) => "  " + JSON.stringify(c)).join(",\n") + "\n]\n");
if (countriesFile) writeFileSync(new URL("countries.json", out), JSON.stringify(countriesFile));
writeFileSync(new URL("stubs.json", out), JSON.stringify(stubs));

console.log(`${index.length} cities in the index: ${guides.size} with a guide, ${index.length - guides.size} stubs, ${missingClimate} without climate data.`);
if (skipped.length) console.log(`Left out as invalid (run npm run kb:validate): ${skipped.join(", ")}`);
