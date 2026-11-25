/**
 * Validates data/countries.json and every city in data/cities: the Zod shape
 * plus the custom checks in src/kb/validate.ts. Exits 1 on any error.
 *
 *   node scripts/kb/validate.ts            every city
 *   node scripts/kb/validate.ts rome lyon  just these
 */
import { load } from "./_load.ts";

const only = process.argv.slice(2).filter((a) => !a.startsWith("-"));
const { cities, countryIssues, stubs, catalog } = load(only);

let errors = countryIssues.length;
for (const issue of countryIssues) console.log(`countries.json  ERROR  ${issue}`);

const catalogIds = new Set(catalog.map((c) => c.id));
for (const s of stubs) {
  if (!catalogIds.has(s.nearest_city_id)) {
    console.log(`destination-stubs.json  ERROR  ${s.id}: nearest city "${s.nearest_city_id}" is not in the catalog`);
    errors += 1;
  }
  if (catalogIds.has(s.id)) {
    console.log(`destination-stubs.json  ERROR  ${s.id} is also a catalog city`);
    errors += 1;
  }
}

let warnings = 0;
for (const c of cities) {
  for (const i of c.issues) {
    console.log(`${c.id}  ${i.level.toUpperCase()}  ${i.path || "(file)"}: ${i.message}`);
    if (i.level === "error") errors += 1;
    else warnings += 1;
  }
}
for (const id of only) if (!cities.some((c) => c.id === id)) {
  console.log(`${id}  ERROR  data/cities/${id}.json does not exist`);
  errors += 1;
}

const ok = cities.filter((c) => !c.issues.some((i) => i.level === "error")).length;
console.log(`\n${ok}/${cities.length} cities valid, ${errors} errors, ${warnings} warnings.`);
process.exit(errors > 0 ? 1 : 0);
