/**
 * Coverage report: for each city, which field groups are complete, how its
 * volatile facts are verified, and its quality score.
 *
 *   node scripts/kb/coverage.ts                 table for every researched city
 *   node scripts/kb/coverage.ts --region Italy  one catalog region
 *   node scripts/kb/coverage.ts --require-all   exit 1 unless all 150 seed cities are complete
 */
import { cityStatus, coverage, quality, verificationCounts } from "../../src/kb/record.ts";
import { load } from "./_load.ts";

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const value = (name: string) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : undefined);
const region = value("region");
const today = new Date().toISOString().slice(0, 10);

const { catalog, cities } = load();
const inScope = catalog.filter((c) => !region || c.region === region);
const byId = new Map(cities.map((c) => [c.id, c]));

const MARK = { complete: "●", partial: "◐", missing: "○" } as const;
let complete = 0;
const rows: string[] = [];
const missing: string[] = [];
let groupNames: string[] = [];

for (const city of inScope) {
  const entry = byId.get(city.id);
  if (!entry) {
    missing.push(city.id);
    continue;
  }
  if (!entry.record || entry.issues.some((i) => i.level === "error")) {
    rows.push(`${city.id.padEnd(18)} INVALID (${entry.issues.filter((i) => i.level === "error").length} errors; run kb:validate)`);
    continue;
  }
  const groups = coverage(entry.record);
  groupNames = groups.map((g) => g.group);
  const q = quality(entry.record, today);
  const v = verificationCounts(entry.record);
  const allComplete = groups.every((g) => g.state === "complete");
  if (allComplete) complete += 1;
  rows.push(
    `${city.id.padEnd(18)} ${groups.map((g) => MARK[g.state]).join("")}  ${String(q.completeness).padStart(3)}%  q${String(q.score).padStart(3)}  ` +
      `v${String(v.verified).padStart(2)} a${String(v.auto).padStart(2)} k${String(v.knowledge).padStart(2)} e${String(v.estimate).padStart(2)}  ` +
      `${String(q.publishers).padStart(2)} sites  ${cityStatus(entry.record)}`,
  );
}

console.log(`Coverage${region ? ` for ${region}` : ""}, ${today}`);
console.log(`Groups, in order: ${groupNames.join(", ")}`);
console.log(`● complete  ◐ partial  ○ missing   v verified, a auto, k knowledge, e estimate (volatile facts)\n`);
for (const row of rows) console.log(row);
if (missing.length) console.log(`\nNot researched yet (${missing.length}): ${missing.join(", ")}`);
console.log(`\n${complete}/${inScope.length} cities complete in every group.`);

if (flag("require-all") && complete < inScope.length) process.exit(1);
