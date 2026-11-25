/**
 * Builds data/airports.json from the OurAirports open dataset (public
 * domain): every airport with scheduled service and an IATA code. The
 * research pipeline uses it to find the airports near a new city. Refresh
 * monthly.
 *
 *   node scripts/kb/fetch-airports.mjs
 */
import { writeFile } from "node:fs/promises";

const SOURCE = "https://davidmegginson.github.io/ourairports-data/airports.csv";
const res = await fetch(SOURCE, { headers: { "User-Agent": "abroad-kb-research/1.0" } });
if (!res.ok) throw new Error(`${res.status} fetching ${SOURCE}`);
const csv = await res.text();

/** Splits one CSV line, honoring quoted fields. */
function parseLine(line) {
  const out = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      out.push(cur);
      cur = "";
    }
    else cur += ch;
  }
  out.push(cur);
  return out;
}

const [head, ...lines] = csv.split(/\r?\n/).filter(Boolean);
const col = Object.fromEntries(parseLine(head).map((name, i) => [name, i]));
const SIZE = { large_airport: 3, medium_airport: 2, small_airport: 1 };

const airports = [];
for (const line of lines) {
  const f = parseLine(line);
  const size = SIZE[f[col.type]];
  const iata = f[col.iata_code];
  if (!size || !/^[A-Z]{3}$/.test(iata) || f[col.scheduled_service] !== "yes") continue;
  airports.push([iata, f[col.name], Number(Number(f[col.latitude_deg]).toFixed(4)), Number(Number(f[col.longitude_deg]).toFixed(4)), f[col.iso_country], size]);
}
airports.sort((a, b) => a[0].localeCompare(b[0]));

const payload = {
  source: { id: "ourairports", title: "OurAirports airports.csv", publisher: "OurAirports", license: "Public domain", url: SOURCE, accessed: new Date().toISOString().slice(0, 10) },
  columns: ["iata", "name", "lat", "lng", "country", "size"],
  airports,
};
await writeFile(new URL("../../data/airports.json", import.meta.url), JSON.stringify(payload).replace(/\],\[/g, "],\n[") + "\n");
console.log(`${airports.length} airports with scheduled service.`);
