/**
 * Monthly climate for every catalog city, from the Open-Meteo historical
 * archive (free, no key): five-year averages of daily high, low, rainy days
 * and sunshine hours. Writes data/climate.json.
 *
 * Resumable: each city's raw monthly numbers are cached in data/.cache/climate
 * so a rate-limited run can pick up where it stopped.
 *
 *   node scripts/kb/fetch-climate.mjs [--years 2021-2025] [--only id,id]
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";

const root = new URL("../../", import.meta.url);
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const [fromYear, toYear] = arg("years", "2021-2025").split("-").map(Number);
const only = arg("only", "")?.split(",").filter(Boolean);

const catalog = JSON.parse(await readFile(new URL("data/catalog.json", root), "utf8"));
const cacheDir = new URL("data/.cache/climate/", root);
await mkdir(cacheDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const round1 = (x) => Math.round(x * 10) / 10;

async function fetchCity(city) {
  const url =
    `https://archive-api.open-meteo.com/v1/archive?latitude=${city.lat}&longitude=${city.lng}` +
    `&start_date=${fromYear}-01-01&end_date=${toYear}-12-31` +
    `&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,sunshine_duration&timezone=UTC`;
  for (let attempt = 1; attempt <= 6; attempt++) {
    const res = await fetch(url, { headers: { "User-Agent": "abroad-kb-research/1.0" } });
    if (res.ok) return { url, body: await res.json() };
    const text = await res.text();
    if (res.status === 429) {
      const hourly = /hour/i.test(text);
      const daily = /dai?ly/i.test(text) && !/minut|hour/i.test(text);
      if (daily) throw new Error(`Daily limit reached: ${text}`);
      const wait = hourly ? 15 * 60_000 : 65_000;
      console.log(`  rate limited (${hourly ? "hourly" : "minutely"}), waiting ${wait / 1000}s`);
      await sleep(wait);
      continue;
    }
    if (attempt === 6) throw new Error(`${res.status} ${text.slice(0, 200)}`);
    await sleep(2000 * attempt);
  }
  throw new Error("gave up after rate limits");
}

/** Monthly means across the years: [12] each. A rainy day has 1 mm or more. */
function monthly(body) {
  const d = body.daily;
  const sum = Array.from({ length: 12 }, () => ({ hi: 0, lo: 0, n: 0, wet: 0, sun: 0, sunN: 0 }));
  d.time.forEach((day, i) => {
    const m = Number(day.slice(5, 7)) - 1;
    if (d.temperature_2m_max[i] == null || d.temperature_2m_min[i] == null) return;
    const s = sum[m];
    s.hi += d.temperature_2m_max[i];
    s.lo += d.temperature_2m_min[i];
    s.n += 1;
    if ((d.precipitation_sum[i] ?? 0) >= 1) s.wet += 1;
    if (d.sunshine_duration[i] != null) {
      s.sun += d.sunshine_duration[i] / 3600;
      s.sunN += 1;
    }
  });
  const years = toYear - fromYear + 1;
  return {
    high: sum.map((s) => round1(s.hi / s.n)),
    low: sum.map((s) => round1(s.lo / s.n)),
    rain_days: sum.map((s) => round1(s.wet / years)),
    sun_hours: sum.map((s) => (s.sunN ? round1(s.sun / s.sunN) : null)),
  };
}

const out = {};
let fetched = 0;
for (const city of catalog) {
  const file = new URL(`${city.id}.json`, cacheDir);
  // With --only, the other cities still come from the cache so the output stays whole.
  const skip = only?.length && !only.includes(city.id);
  if (skip && !existsSync(file)) continue;
  if (existsSync(file)) {
    out[city.id] = JSON.parse(await readFile(file, "utf8"));
    continue;
  }
  try {
    const { url, body } = await fetchCity(city);
    const row = { ...monthly(body), grid: [round1(body.latitude), round1(body.longitude)], elevation: body.elevation, url };
    await writeFile(file, JSON.stringify(row));
    out[city.id] = row;
    fetched += 1;
    console.log(`${city.id}: highs ${row.high.join(" ")}`);
    await sleep(4500);
  } catch (err) {
    console.log(`${city.id}: FAILED ${err.message}`);
    if (/Daily limit/.test(err.message)) break;
  }
}

const done = Object.keys(out).length;
const payload = {
  source: {
    id: "open-meteo-archive",
    title: "Open-Meteo Historical Weather API (ERA5)",
    publisher: "Open-Meteo",
    license: "CC BY 4.0",
    url: "https://open-meteo.com/en/docs/historical-weather-api",
    accessed: new Date().toISOString().slice(0, 10),
    method: `Mean of daily values, ${fromYear} to ${toYear}. A rainy day has 1 mm or more.`,
  },
  cities: Object.fromEntries(
    Object.entries(out).map(([id, r]) => [id, { high: r.high, low: r.low, rain_days: r.rain_days, sun_hours: r.sun_hours }]),
  ),
};
await writeFile(new URL("data/climate.json", root), JSON.stringify(payload, null, 1) + "\n");
console.log(`\n${done}/${catalog.length} cities have climate data (${fetched} fetched this run).`);
