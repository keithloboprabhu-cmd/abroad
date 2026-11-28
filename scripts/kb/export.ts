/**
 * Copies the live KB back into data/, so guides students added (and fixes
 * made in the admin queue) can be reviewed and committed as seeds.
 *
 * Every record is validated before it is written; one that fails is listed
 * and left out. Files keep the repo's formatting, so a diff shows only what
 * changed, and each changed guide prints its "what changed" notes.
 *
 *   node scripts/kb/export.ts             write guides students added
 *   node scripts/kb/export.ts --all       also write seed guides changed in the live KB
 *   node scripts/kb/export.ts --dry-run   show what would be written
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { CityRecord } from "../../packages/kb-schema/src/index.ts";
import { changeNotes } from "../../src/kb/upkeep.ts";
import { validateCity } from "../../src/kb/validate.ts";
import { load, root } from "./_load.ts";
import { NEEDS_KEYS, argFlag, supabase } from "./_supabase.ts";

const db = supabase();
if (!db) {
  console.error(`Export reads the live KB. ${NEEDS_KEYS}`);
  process.exit(1);
}
const all = argFlag("all");
const dryRun = argFlag("dry-run");

const { catalog, countries, stubs } = load([]);
const bounds = JSON.parse(readFileSync(new URL("data/country-bounds.json", root), "utf8"));
const knownIds = new Set([...catalog.map((c) => c.id), ...stubs.map((s) => s.id)]);
const byId = new Map(catalog.map((c) => [c.id, c]));

const filter = all ? "status=neq.stub" : "status=neq.stub&origin=eq.student_request";
const rows = (await db.rest(`kb_cities?select=id,origin,record&${filter}&order=id`)) as { id: string; origin: string; record: unknown }[];

const format = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
let written = 0;
let same = 0;
const rejected: string[] = [];
const noCatalog: string[] = [];

for (const row of rows) {
  const { record, issues } = validateCity(row.record, { countries, knownIds, bounds, catalog: byId.get(row.id) ?? null }, row.id);
  const errors = issues.filter((i) => i.level === "error");
  if (!record || errors.length) {
    rejected.push(`${row.id}: ${errors.map((e) => `${e.path} ${e.message}`).join("; ")}`);
    continue;
  }
  const path = new URL(`data/cities/${row.id}.json`, root);
  const text = format(row.record);
  const before = existsSync(path) ? readFileSync(path, "utf8") : null;
  if (before === text) {
    same += 1;
    continue;
  }
  if (!byId.has(row.id)) noCatalog.push(row.id);
  const prev = before ? CityRecord.safeParse(JSON.parse(before)) : null;
  const notes = prev?.success ? changeNotes(prev.data, record) : ["New guide"];
  console.log(`${dryRun ? "Would write" : "Wrote"} data/cities/${row.id}.json (${row.origin})${notes.length ? `: ${notes.join("; ")}` : ""}`);
  if (!dryRun) writeFileSync(path, text);
  written += 1;
}

console.log(`\n${written} ${dryRun ? "to write" : "written"}, ${same} already match, ${rejected.length} failed validation.`);
for (const r of rejected) console.log(`  Not written: ${r}`);
if (noCatalog.length) console.log(`Add these to data/catalog.json (airports, fare code, cost level) so the optimizer can plan them: ${noCatalog.join(", ")}`);
if (written && !dryRun) console.log("Next: npm run kb:validate && npm run kb:index, then review the diff and commit.");
