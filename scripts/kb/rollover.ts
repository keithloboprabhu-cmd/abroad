/**
 * Moves every guide to a new year, for the January calendar rollover.
 *
 * `rules_and_fines_2026` and `whats_new_2026` become `..._2027`. Last year's
 * lists are kept under `history`; the rules carry over until someone checks
 * them, and "what's new" starts empty. Each guide gets "Rules and fines for
 * 2027" added to verify_before_launch, and KB_YEAR in the schema moves on,
 * so the app and validator expect the new keys.
 *
 *   node scripts/kb/rollover.ts 2027             rewrite data/cities and the schema
 *   node scripts/kb/rollover.ts 2027 --dry-run   show what would change
 *
 * Then: npm run kb:validate, npm run kb:index, run the tests, commit, and
 * re-check each city's rules (npm run kb:freshness lists the rest).
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { KB_YEAR } from "../../packages/kb-schema/src/index.ts";
import { recordYear, rolloverRecord } from "../../src/kb/upkeep.ts";
import { root } from "./_load.ts";
import { argFlag } from "./_supabase.ts";

const to = Number(process.argv[2]);
const dryRun = argFlag("dry-run");
if (!Number.isInteger(to) || to < 2000) {
  console.error("Say which year to move to, for example: npm run kb:rollover -- 2027");
  process.exit(1);
}
if (to <= KB_YEAR) {
  console.log(`The guides are already written for ${KB_YEAR}. Nothing to do.`);
  process.exit(0);
}

const dir = new URL("data/cities/", root);
let moved = 0;
const odd: string[] = [];
for (const file of readdirSync(dir)
  .filter((f) => f.endsWith(".json"))
  .sort()) {
  const path = new URL(file, dir);
  const raw = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
  const year = recordYear(raw);
  if (year !== KB_YEAR) {
    odd.push(`${file} is on ${year ?? "no year"}`);
    continue;
  }
  if (!dryRun) writeFileSync(path, `${JSON.stringify(rolloverRecord(raw, to), null, 2)}\n`);
  moved += 1;
}

const schema = new URL("packages/kb-schema/src/city.ts", root);
const source = readFileSync(schema, "utf8");
const bumped = source.replace(/export const KB_YEAR = \d{4};/, `export const KB_YEAR = ${to};`);
if (bumped === source) {
  console.error("Could not find `export const KB_YEAR = ...;` in packages/kb-schema/src/city.ts. Change it by hand.");
  process.exit(1);
}
if (!dryRun) writeFileSync(schema, bumped);

console.log(`${dryRun ? "Would move" : "Moved"} ${moved} guides from ${KB_YEAR} to ${to}${dryRun ? "" : " and set KB_YEAR"}.`);
for (const o of odd) console.log(`  Skipped: ${o}`);
console.log("Next: npm run kb:validate && npm run kb:index && npx vitest run, then commit.");
console.log(`Then re-check each city's rules for ${to}; npm run kb:freshness lists what else is due.`);
