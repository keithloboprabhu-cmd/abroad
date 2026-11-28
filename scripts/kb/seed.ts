/**
 * Loads data/countries.json and data/cities/*.json into Supabase.
 *
 * Idempotent: a city whose record has not changed is left alone; a changed
 * one is updated and its new content saved as a version. Needs the service
 * role key, which only ever lives in .env on a trusted machine.
 *
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/kb/seed.ts
 *   node scripts/kb/seed.ts --dry-run     show what would be written
 */
import { createHash } from "node:crypto";
import { cityStatus, completeness, monthNumbers, quality, volatileFields } from "../../src/kb/record.ts";
import { parseTouristTax } from "../../src/kb/touristTaxParse.ts";
import { changeNotes } from "../../src/kb/upkeep.ts";
import { CityRecord } from "../../packages/kb-schema/src/index.ts";
import { load, readJson } from "./_load.ts";

const dryRun = process.argv.includes("--dry-run");
const base = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!dryRun && (!base || !key)) {
  console.error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY, or pass --dry-run.");
  process.exit(1);
}

const { catalog, cities, countriesFile, countryIssues, stubs } = load();
const invalid = cities.filter((c) => !c.record || c.issues.some((i) => i.level === "error"));
if (countryIssues.length || invalid.length || !countriesFile) {
  console.error(`Not seeding: ${countryIssues.length} country errors, ${invalid.length} invalid cities. Run npm run kb:validate.`);
  process.exit(1);
}

const today = new Date().toISOString().slice(0, 10);
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const point = (lng: number, lat: number) => `SRID=4326;POINT(${lng} ${lat})`;

async function rest(path: string, init: RequestInit & { prefer?: string } = {}) {
  const res = await fetch(`${base}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: key!,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      ...(init.prefer ? { Prefer: init.prefer } : {}),
    },
  });
  if (!res.ok) throw new Error(`${init.method ?? "GET"} ${path}: ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json().catch(() => null);
}
const upsert = (table: string, rows: unknown[], conflict: string) =>
  rows.length ? rest(`${table}?on_conflict=${conflict}`, { method: "POST", body: JSON.stringify(rows), prefer: "resolution=merge-duplicates,return=minimal" }) : null;

/** "What changed" for the version history, in the words the guide shows. */
const noteFor = (prev: unknown, next: CityRecord) => {
  if (!prev) return "First seed";
  const parsed = CityRecord.safeParse(prev);
  const notes = parsed.success ? changeNotes(parsed.data, next) : [];
  return notes.length ? notes.join("; ") : "Seed file changed";
};

const catalogById = new Map(catalog.map((c) => [c.id, c]));
const existing: Map<string, { version: number; record: unknown }> = dryRun
  ? new Map()
  : new Map(((await rest("kb_cities?select=id,version,record")) as { id: string; version: number; record: unknown }[]).map((r) => [r.id, r]));

// Countries first: cities reference them.
const countryRows = countriesFile.countries.map((c) => ({
  code: c.code,
  record: c,
  status: c.verification === "verified" ? "verified" : "auto_researched",
  last_researched: countriesFile.meta.last_researched,
}));

const cityRows = [];
const versionRows = [];
const taxRows = [];
const sourceRows = new Map<string, unknown>();
const eventRows = [];
let unchanged = 0;

for (const { id, record } of cities) {
  const r = record!;
  const before = existing.get(id);
  if (before && hash(before.record) === hash(r)) {
    unchanged += 1;
    continue;
  }
  const version = (before?.version ?? 0) + 1;
  const q = quality(r, today);
  const readOn = new Map(r.sources.map((s) => [s.url, s.accessed]));
  const fieldSources = Object.fromEntries(
    volatileFields(r)
      .filter((f) => f.sources.length)
      .map((f) => [f.path, f.sources.map((url) => ({ source_id: hash(url).slice(0, 16), url, accessed: readOn.get(url) ?? r.meta.last_researched, method: "manual" }))]),
  );
  for (const s of r.sources) {
    sourceRows.set(s.url, {
      id: hash(s.url).slice(0, 16),
      url: s.url,
      title: s.label,
      publisher: new URL(s.url).hostname.replace(/^www\./, ""),
      license: "proprietary-terms",
      fetched_at: s.accessed,
    });
  }
  cityRows.push({
    id,
    name: r.name,
    aliases: catalogById.get(id)?.aliases ?? [],
    country_code: r.country_code,
    location: point(r.lng, r.lat),
    timezone: r.timezone,
    record: r,
    field_sources: fieldSources,
    status: cityStatus(r),
    quality_score: q.score,
    completeness: completeness(r),
    origin: "seed",
    budget_tier: r.optimizer.budget_tier,
    trip_tags: r.optimizer.trip_tags,
    best_months: monthNumbers(r.seasonality.best_months),
    min_stay_days: r.optimizer.min_stay_days,
    last_researched: r.meta.last_researched,
    last_verified: cityStatus(r) === "verified" ? r.meta.last_researched : null,
    version,
  });
  versionRows.push({ city_id: id, version, record: r, field_sources: fieldSources, changed_by: "seed", change_note: noteFor(before?.record, r) });
  const tax = parseTouristTax(r.costs.tourist_tax.summary);
  if (tax.kind === "rule") taxRows.push({ city_id: id, rule: tax.rule });
  for (const [name, events] of Object.entries(r.events_by_month)) {
    for (const event of events ?? []) eventRows.push({ city_id: id, month: monthNumbers([name])[0], name: event, recurring: true });
  }
}

// Catalog cities with no guide yet become stubs, so they can be wished for and ranked.
const guided = new Set(cities.map((c) => c.id));
const stubRows = catalog
  .filter((c) => !guided.has(c.id) && !existing.has(c.id))
  .map((c) => ({ id: c.id, name: c.name, aliases: c.aliases, country_code: c.country_code, location: point(c.lng, c.lat), timezone: c.timezone, status: "stub", origin: "seed" }));
const stubCountries = [...new Set(stubRows.map((s) => s.country_code))].filter((code) => !countryRows.some((c) => c.code === code));

console.log(
  `${countryRows.length} countries, ${cityRows.length} cities to write (${unchanged} unchanged), ${stubRows.length} stubs, ${taxRows.length} tax rules, ${eventRows.length} events, ${sourceRows.size} sources.`,
);
if (stubCountries.length) console.log(`Stub cities need country rows first; placeholder rows will be added for: ${stubCountries.join(", ")}`);
if (dryRun) process.exit(0);

await upsert("kb_countries", countryRows, "code");
await upsert(
  "kb_countries",
  stubCountries.map((code) => ({ code, record: { code }, status: "stub" })),
  "code",
);
await upsert("kb_sources", [...sourceRows.values()], "id");
await upsert("kb_cities", cityRows, "id");
await upsert("kb_cities", stubRows, "id");
await upsert("kb_city_versions", versionRows, "city_id,version");
await upsert("kb_tourist_tax_rules", taxRows, "city_id");
for (const id of new Set(eventRows.map((e) => e.city_id))) await rest(`kb_events?city_id=eq.${id}`, { method: "DELETE" });
if (eventRows.length) await rest("kb_events", { method: "POST", body: JSON.stringify(eventRows), prefer: "return=minimal" });
await upsert(
  "kb_destination_stubs",
  (
    readJson("data/destination-stubs.json") as {
      id: string;
      name: string;
      lat: number;
      lng: number;
      tagline: string;
      top_3: string[];
      how_to_get_there: string;
      nearest_city_id: string;
    }[]
  ).map(({ lat, lng, ...s }) => ({ ...s, location: point(lng, lat) })),
  "id",
);
console.log(`Seeded. ${stubs.length} destination stubs.`);
