/**
 * Runs the on-demand research pipeline from the command line, for testing
 * and admin use. Geocodes the query, takes the first match (or the one you
 * pick with --pick), researches it from open data and prints what it found.
 *
 *   node scripts/kb/research-city.ts "Leuven"
 *   node scripts/kb/research-city.ts "Hoi An" --pick 1 --save
 *
 * Responses are cached in data/.cache/http so repeat runs are free.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createHttp, type Cache } from "../../src/kb/pipeline/http.ts";
import { researchCity, type AirportRow } from "../../src/kb/pipeline/research.ts";
import { geocode } from "../../src/kb/pipeline/sources.ts";
import { load, readJson, root } from "./_load.ts";

const args = process.argv.slice(2);
const query = args.find((a) => !a.startsWith("--"));
const pick = args.includes("--pick") ? Number(args[args.indexOf("--pick") + 1]) : 1;
if (!query) {
  console.error('Usage: node scripts/kb/research-city.ts "<place>" [--pick n] [--save]');
  process.exit(1);
}

const dir = new URL("data/.cache/http/", root);
mkdirSync(dir, { recursive: true });
const file = (key: string) => new URL(`${createHash("sha256").update(key).digest("hex").slice(0, 32)}.json`, dir);
const cache: Cache = {
  get: async (key) => (existsSync(file(key)) ? { body: readFileSync(file(key), "utf8"), storedAt: statSync(file(key)).mtimeMs } : null),
  set: async (key, body) => writeFileSync(file(key), body),
};
const http = createHttp({ cache, userAgent: "AbroadKB/0.1 (study-abroad trip planner; research pipeline; contact via project repository)" });

const { catalog, countries } = load();
const index = readJson("src/kb/index.generated.json") as { id: string; status: "stub" | "auto_researched" | "verified" | "needs_review"; budget_tier: number }[];
const meta = new Map(index.map((c) => [c.id, c]));
const cities = catalog.map((c) => ({ ...c, status: meta.get(c.id)?.status ?? ("stub" as const), budget_tier: meta.get(c.id)?.budget_tier ?? 3 }));
const airports = readJson("data/airports.json").airports as AirportRow[];

const candidates = await geocode(http, query);
if (candidates.length === 0) {
  console.log(`No place found for "${query}".`);
  process.exit(1);
}
console.log(`Places matching "${query}":`);
candidates.forEach((c, i) => console.log(`  ${i + 1}. ${c.name}, ${[c.region, c.country].filter(Boolean).join(", ")} (${c.kind}; ${c.lat.toFixed(3)}, ${c.lng.toFixed(3)})`));
const chosen = candidates[pick - 1] ?? candidates[0];
console.log(`\nResearching ${chosen.name}, ${chosen.country}...\n`);

const result = await researchCity(chosen, { http, cities, countries, airports });

for (const l of result.log) console.log(`  ${l.ok ? "ok  " : "FAIL"} ${l.stage.padEnd(11)} ${String(l.ms).padStart(6)} ms  ${l.sources.length} fetched${l.error ? `  ${l.error}` : ""}`);
console.log(`\nStatus: ${result.status}`);
if (result.duplicateOf) console.log(`Already in the KB as "${result.duplicateOf}". Nothing created.`);
else {
  const s = result.stub;
  console.log(`Stub: ${s.id} | ${s.name}, ${s.country} (${s.country_code}) | ${s.wikidata_qid ?? "no Wikidata item"} | pop. ${s.population ?? "?"} | ${s.timezone ?? "no time zone"} | ${s.currency ?? "?"} | ${s.languages.join(", ")}`);
  console.log(`Tagline (temporary, from Wikipedia): ${s.tagline ?? "none"}`);
  if (result.attachTo) console.log(`Too small for a full guide: attach to "${result.attachTo}" as a destination stub.`);
  console.log(`Airports: ${result.airports.map((a) => `${a.iata} ${a.name} (${a.km} km)`).join("; ") || "none within 150 km"}`);
  if (result.seasonality) console.log(`Seasons: best ${result.seasonality.best_months.join(",")}; avoid ${result.seasonality.avoid_months.join(",") || "none"}. ${result.seasonality.weather_summary}`);
  if (result.costs) console.log(`Costs (estimate): budget tier ${result.costs.budget_tier}, from ${result.costs.basis.join(", ")}`);
  if (result.newCountry) console.log(`New country ${result.newCountry.name}: entry rules and cannabis law need review before they are shown.`);
  console.log(`Source excerpts: ${result.excerpts.map((e) => `${e.id} (${e.text.length} chars)`).join(", ")}`);
  console.log(`Known place names for grounding: ${result.entities.length} (${result.entities.slice(0, 8).join("; ")}${result.entities.length > 8 ? "; ..." : ""})`);
  console.log("\nNot run: places (OpenTripMap needs a key), official lookups (no search API configured), synthesis (no model key).");
}

if (args.includes("--save")) {
  const out = new URL(`data/.cache/research/`, root);
  mkdirSync(out, { recursive: true });
  writeFileSync(new URL(`${result.stub.id}.json`, out), JSON.stringify(result, null, 2));
  console.log(`\nSaved to data/.cache/research/${result.stub.id}.json`);
}
