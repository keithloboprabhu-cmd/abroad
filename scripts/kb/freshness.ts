/**
 * Lists what in the KB has gone stale and, with --queue, asks for refreshes.
 *
 * A volatile fact (price, tax, law, entry rule) is stale six months after its
 * source was read; a whole guide is stale after twelve. Cities students want
 * most come first. It also says when the guides need moving to a new year.
 *
 *   node scripts/kb/freshness.ts                  stale facts in data/cities
 *   node scripts/kb/freshness.ts --today 2027-06-01   as of another day
 *   node scripts/kb/freshness.ts --live           read the live KB, ordered by student demand
 *   node scripts/kb/freshness.ts --live --queue   also add refresh jobs (skips cities with one waiting)
 *   node scripts/kb/freshness.ts --json           machine-readable plan
 */
import { CityRecord, KB_YEAR } from "../../packages/kb-schema/src/index.ts";
import { STALE_CITY_MONTHS, STALE_FIELD_MONTHS, refreshPlan } from "../../src/kb/upkeep.ts";
import { load } from "./_load.ts";
import { NEEDS_KEYS, argFlag, argValue, supabase } from "./_supabase.ts";

const today = argValue("today") ?? new Date().toISOString().slice(0, 10);
const live = argFlag("live");
const queue = argFlag("queue");
const db = supabase();
if ((live || queue) && !db) {
  console.error(`--live and --queue read and write the live KB. ${NEEDS_KEYS}`);
  process.exit(1);
}
if (queue && !live) {
  console.error("--queue needs --live, so jobs are planned from the live records.");
  process.exit(1);
}

let cities: { id: string; record: CityRecord }[];
const demand = new Map<string, number>();
let countriesResearched: string | null = null;

if (live) {
  const rows = (await db!.rest("kb_cities?select=id,record,request_count&status=neq.stub")) as { id: string; record: unknown; request_count: number }[];
  const wished = (await db!.rest("wishlist?select=city_id")) as { city_id: string }[];
  for (const w of wished) demand.set(w.city_id, (demand.get(w.city_id) ?? 0) + 1);
  cities = [];
  for (const r of rows) {
    demand.set(r.id, (demand.get(r.id) ?? 0) + r.request_count);
    const parsed = CityRecord.safeParse(r.record);
    if (parsed.success) cities.push({ id: r.id, record: parsed.data });
    else console.warn(`${r.id}: live record does not match the schema; skipped`);
  }
} else {
  const loaded = load();
  cities = loaded.cities.filter((c) => c.record).map((c) => ({ id: c.id, record: c.record! }));
  countriesResearched = loaded.countriesFile?.meta.last_researched ?? null;
}

const plan = refreshPlan(cities, today, demand);

if (argFlag("json")) {
  console.log(JSON.stringify({ today, year: KB_YEAR, jobs: plan }, null, 2));
} else {
  console.log(`As of ${today}: facts are stale after ${STALE_FIELD_MONTHS} months, guides after ${STALE_CITY_MONTHS}.`);
  if (plan.length === 0) console.log(`All ${cities.length} guides are fresh.`);
  else {
    const pad = (s: string | number, n: number) => String(s).padEnd(n);
    console.log(`\n${pad("City", 22)}${pad("Job", 15)}${pad("Oldest", 12)}${pad("Wanted", 8)}Why`);
    for (const j of plan) console.log(`${pad(j.cityId, 22)}${pad(j.kind, 15)}${pad(j.oldest, 12)}${pad(j.demand, 8)}${j.reason}`);
    const fields = plan.reduce((n, j) => n + j.fields.length, 0);
    console.log(`\n${plan.length} of ${cities.length} guides need work: ${plan.filter((j) => j.kind === "refresh").length} full refreshes, ${fields} facts to re-check.`);
  }
  if (countriesResearched) {
    const months = (Date.parse(today) - Date.parse(countriesResearched)) / 86_400_000 / 30.44;
    if (months >= STALE_FIELD_MONTHS) console.log(`Country rules were last researched ${countriesResearched}: re-check entry rules, cannabis laws and advisories.`);
  }
  const year = Number(today.slice(0, 4));
  if (year > KB_YEAR) console.log(`\nIt is ${year} and the guides are written for ${KB_YEAR}. Run: npm run kb:rollover -- ${year}`);
}

if (queue && plan.length) {
  const waiting = new Set(((await db!.rest("kb_research_jobs?select=city_id&status=in.(queued,running)")) as { city_id: string }[]).map((j) => j.city_id));
  const rows = plan
    .filter((j) => !waiting.has(j.cityId))
    .map((j) => ({ city_id: j.cityId, kind: j.kind, fields: j.fields, status: "queued", log: { reason: j.reason, planned: today } }));
  if (rows.length) await db!.rest("kb_research_jobs", { method: "POST", body: JSON.stringify(rows), prefer: "return=minimal" });
  console.log(`Queued ${rows.length} refresh jobs (${plan.length - rows.length} already waiting).`);
}
