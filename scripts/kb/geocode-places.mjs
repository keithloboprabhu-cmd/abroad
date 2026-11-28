/**
 * Puts each guide's named places on the map: attractions, hidden gems,
 * markets, cafés, venues and neighborhoods. Looks each one up in
 * OpenStreetMap through the public Nominatim service and writes
 * data/places/<city>.json with coordinates and, where OSM has them, opening
 * hours and a website.
 *
 * Build time only; the app never calls Nominatim. Respects the Nominatim
 * usage policy: one request at a time, at most one a second, results cached
 * in the repo. A city that already has a file is skipped unless --force.
 *
 *   node scripts/kb/geocode-places.mjs              every city without a file
 *   node scripts/kb/geocode-places.mjs florence     one or more cities
 *   node scripts/kb/geocode-places.mjs --force rome
 *   node scripts/kb/geocode-places.mjs --partial    redo cities Wikidata refused
 *
 * Wikimedia rate-limits anonymous scripts hard. Set KB_CONTACT in .env (a
 * project URL or an address) and it goes in the User-Agent, as their policy
 * asks. If Wikidata refuses anyway, the run carries on with OpenStreetMap
 * alone and lists the places it could not ask about in `wikidata_skipped`.
 *
 * Nominatim does not search English names it has only as name:en ("Uffizi
 * Gallery"), so anything it misses is looked up by English label in
 * Wikidata, which has coordinates for most landmarks.
 *
 * Data © OpenStreetMap contributors, ODbL; Wikidata, CC0.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";

const ROOT = new URL("../../", import.meta.url);
const OUT = new URL("data/places/", ROOT);
try {
  process.loadEnvFile(new URL(".env", ROOT));
} catch {}
const UA = process.env.KB_CONTACT
  ? `abroad-kb-research/1.0 (${process.env.KB_CONTACT})`
  : "abroad-kb-research/1.0 (build-time place lookup for a study-abroad planner)";
const GAP_MS = 1100;
// Wikidata rate-limits anonymous clients well below Nominatim's one a second.
const WD_GAP_MS = 3000;

const args = process.argv.slice(2);
const force = args.includes("--force");
const partial = args.includes("--partial");
const only = args.filter((a) => !a.startsWith("--"));
const countries = Object.fromEntries(JSON.parse(readFileSync(new URL("data/countries.json", ROOT))).countries.map((c) => [c.code, c.name]));
const ids = only.length ? only : readdirSync(new URL("data/cities/", ROOT)).map((f) => f.replace(/\.json$/, "")).sort();
mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let last = 0;
async function nominatim(params) {
  const wait = last + GAP_MS - Date.now();
  if (wait > 0) await sleep(wait);
  last = Date.now();
  const url = `https://nominatim.openstreetmap.org/search?${new URLSearchParams({ format: "jsonv2", limit: "3", extratags: "1", namedetails: "1", "accept-language": "en", ...params })}`;
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(url, { headers: { "User-Agent": UA } });
    if (res.ok) return res.json();
    if (res.status === 429 || res.status >= 500) {
      await sleep(5000 * (attempt + 1));
      last = Date.now();
      continue;
    }
    throw new Error(`${res.status} from Nominatim`);
  }
  throw new Error("Nominatim kept refusing");
}

let lastWd = 0;
async function wikidata(params) {
  const url = `https://www.wikidata.org/w/api.php?${new URLSearchParams({ format: "json", maxlag: "5", ...params })}`;
  for (let attempt = 0; attempt < 5; attempt++) {
    const wait = lastWd + WD_GAP_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastWd = Date.now();
    const res = await fetch(url, { headers: { "User-Agent": UA } });
    if (res.ok) {
      const body = await res.json();
      if (body.error?.code === "maxlag") {
        await sleep(5000);
        continue;
      }
      return body;
    }
    if (res.status === 429 || res.status >= 500) {
      const after = Math.max(Number(res.headers.get("retry-after")) || 0, 60 * (attempt + 1));
      await sleep(after * 1000);
      continue;
    }
    throw new Error(`${res.status} from Wikidata`);
  }
  throw new WikidataRefused();
}
class WikidataRefused extends Error {
  constructor() {
    super("Wikidata kept refusing");
  }
}
/** Set once Wikidata refuses: the rest of the run uses OpenStreetMap only. */
let wikidataOff = false;

/** Wikidata items matching an English label, with their coordinates. */
async function wikidataPoints(q) {
  const found = await wikidata({ action: "wbsearchentities", search: q, language: "en", uselang: "en", type: "item", limit: "6" });
  const ids = (found.search ?? []).map((x) => x.id);
  if (!ids.length) return [];
  const got = await wikidata({ action: "wbgetentities", ids: ids.join("|"), props: "claims|labels|aliases", languages: "en" });
  return ids
    .map((id) => got.entities?.[id])
    .filter(Boolean)
    .map((e) => {
      const v = e.claims?.P625?.[0]?.mainsnak?.datavalue?.value;
      return v ? { id: e.id, label: e.labels?.en?.value ?? q, aliases: (e.aliases?.en ?? []).map((a) => a.value), lat: v.latitude, lng: v.longitude } : null;
    })
    .filter(Boolean);
}

const slug = (s) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const fold = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const STOP = new Set("the a an of and de del della di la le les el los las du des der die das at in on to for st san santa museum museo park garden market square street church tower palace castle bridge".split(" "));
const tokens = (s) => fold(s).split(/[^a-z0-9]+/).filter((t) => t.length > 2 && !STOP.has(t));

/** "Senso-ji and Nakamise-dori (Asakusa)" → ["Senso-ji and Nakamise-dori", "Senso-ji"]. */
function queryNames(raw) {
  let s = raw
    .replace(/\([^)]*\)/g, " ")
    .split(/:| - | – | — |; /)[0]
    .replace(/^(sunset|sunrise|views?|free views?|picnics?|a walk|walk|stroll|evening|night|swim|swimming|hike|climb|drinks?) (at|from|on|in|along|up|over|to) (the )?/i, "")
    .replace(/,? (a|an|the|where|with|for|covered|famous|known|built|once|now|home|full|one|tiny|small)\b.*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
  s = s.replace(/ (complex|area|hilltop|evenings?|at night|walk|views?|district|quarter)$/i, "").trim();
  const out = [s];
  const first = s.split(/ and | & | or |, /)[0].trim();
  if (first && first !== s) out.push(first);
  // "Rose Garden (Giardino delle Rose)": the bracket often holds the local name.
  const inner = raw.match(/\(([^)]+)\)/)?.[1]?.split(/, | and /)[0]?.trim();
  if (inner && !/^(bus|tram|metro|line|free|paid|about|from|the |\d)/i.test(inner) && /[A-Z]/.test(inner)) out.push(inner);
  return [...new Set(out)].filter((q) => q.length >= 3 && q.length <= 70);
}

/** Free-and-cheap and cheap-eats lines are often advice, not places. Only proper names go to the geocoder. */
const looksLikeAPlace = (s) => !/\d|free on|first sunday|many |most |any |chains?\b|counters|shops\b|stalls\b|meals?\b|happy hour|discount|cheap|under |tickets?\b/i.test(s) && /[A-Z]/.test(s.slice(1));

const CATEGORY_FROM_OSM = (hit) => {
  const t = `${hit.category}=${hit.type}`;
  if (/museum|gallery|arts_centre/.test(t)) return "museum";
  if (/viewpoint|peak/.test(t)) return "view";
  if (/park|garden|nature_reserve|beach|forest|wood/.test(t)) return "park";
  if (/marketplace|market/.test(t)) return "market";
  if (/cafe/.test(t)) return "cafe";
  if (/restaurant|fast_food|food_court/.test(t)) return "food";
  if (/bar|pub|nightclub|biergarten/.test(t)) return "night";
  if (/suburb|neighbourhood|quarter|borough|city_block/.test(t)) return "area";
  return null;
};

const CATEGORY_FROM_KB = {
  museum: "museum",
  landmark: "sight",
  history: "sight",
  culture: "sight",
  unique: "sight",
  experience: "sight",
  sports: "sight",
  outdoors: "park",
  viewpoint: "view",
  neighborhood: "area",
  food: "market",
};

/** Places to look up, from every section of the guide that names one. */
function candidates(r) {
  const out = [];
  const add = (name, from, extra = {}) => out.push({ raw: name, from, ...extra });
  for (const a of r.top_attractions) add(a.name, "top_attractions", { kbCategory: CATEGORY_FROM_KB[a.category] ?? "sight", why: a.why, price_note: a.price_note, booking: a.booking });
  for (const g of r.hidden_gems) add(g, "hidden_gems");
  for (const f of r.free_and_cheap) if (looksLikeAPlace(f)) add(f, "free_and_cheap");
  for (const m of r.food_drink.markets ?? []) add(m, "markets", { kbCategory: "market" });
  for (const c of r.food_drink.coffee ?? []) add(c, "coffee", { kbCategory: "cafe" });
  for (const e of r.food_drink.cheap_eats ?? []) if (looksLikeAPlace(e)) add(e, "cheap_eats", { kbCategory: "food" });
  for (const v of r.nightlife.venues ?? []) add(v.name, "venues", { kbCategory: "night", why: v.note });
  for (const n of r.neighborhoods) add(n.name, "neighborhoods", { kbCategory: "area", why: n.vibe });
  for (const n of r.nightlife.areas ?? []) add(n.name, "nightlife_areas", { kbCategory: "area", why: n.vibe });
  return out;
}

const km = (a, b) => {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
};

/** A hit counts only if its name shares a distinctive word with what we asked for. */
function nameMatches(query, hit) {
  const want = tokens(query);
  if (want.length === 0) return false;
  const names = [hit.name, ...Object.values(hit.namedetails ?? {})].filter(Boolean).join(" ");
  const have = new Set(tokens(names));
  const shared = want.filter((t) => have.has(t)).length;
  return shared >= Math.min(2, want.length) || (want.length >= 3 && shared / want.length >= 0.5);
}

/** Nearest matching hit within `capKm` of the center. */
const nearest = (hits, q, city, capKm) =>
  hits
    .filter((h) => nameMatches(q, h))
    .map((h) => ({ h, d: km(city, { lat: Number(h.lat), lng: Number(h.lon) }) }))
    .filter((x) => x.d <= capKm)
    .sort((a, b) => a.d - b.d)[0]?.h;

async function lookup(c, city, country, radiusDeg, capKm) {
  const viewbox = [city.lng - radiusDeg, city.lat + radiusDeg, city.lng + radiusDeg, city.lat - radiusDeg].join(",");
  const names = queryNames(c.raw);
  for (const q of names) {
    const hits = await nominatim({ q, viewbox, bounded: "1" });
    const hit = nearest(hits, q, city, capKm);
    if (hit) return { hit, q };
  }
  // Advice-like lines (cheap eats) stop here; a Wikidata label match would be a guess.
  if (c.from === "cheap_eats" || c.from === "free_and_cheap") return null;
  if (wikidataOff) return { skipped: true };
  for (const q of names.slice(0, 2)) {
    let points;
    try {
      points = await wikidataPoints(q);
    } catch (e) {
      if (!(e instanceof WikidataRefused)) throw e;
      console.error("Wikidata is refusing: carrying on with OpenStreetMap only.");
      wikidataOff = true;
      return { skipped: true };
    }
    const hit = nearest(
      points.map((p) => ({ name: p.label, namedetails: Object.fromEntries(p.aliases.map((a, i) => [`alias${i}`, a])), lat: p.lat, lon: p.lng, wikidata: p.id })),
      q,
      city,
      capKm,
    );
    if (hit) return { hit: { ...hit, osm_type: "wikidata", osm_id: hit.wikidata, extratags: { wikidata: hit.wikidata } }, q };
  }
  return null;
}

let blockedRun = 0;
for (const id of ids) {
  const file = new URL(`${id}.json`, OUT);
  if (existsSync(file) && !force && !(partial && JSON.parse(readFileSync(file)).wikidata_skipped)) continue;
  const r = JSON.parse(readFileSync(new URL(`data/cities/${id}.json`, ROOT)));
  const city = { name: r.name, lat: r.lat, lng: r.lng };
  const country = countries[r.country_code] ?? r.country_code;
  const places = [];
  const missed = [];
  const seen = new Set();
  let failed = 0;
  const skipped = [];
  // How spread out the city is: the farthest airport-free attraction we expect, by walkability.
  const areaCap = r.getting_around.walkability >= 4 ? 5 : 12;
  for (const c of candidates(r)) {
    let found;
    try {
      // Neighborhoods share names with towns nearby, so they must sit close in.
      found = await lookup(c, city, country, 0.3, c.kbCategory === "area" ? areaCap : 30);
    } catch (e) {
      console.error(`${id}: ${c.raw}: ${e.message}`);
      failed++;
      continue;
    }
    if (found?.skipped) {
      skipped.push(c.raw);
      continue;
    }
    if (!found) {
      missed.push(c.raw);
      continue;
    }
    const { hit, q } = found;
    const point = { lat: Number(Number(hit.lat).toFixed(5)), lng: Number(Number(hit.lon).toFixed(5)) };
    const osm = `${hit.osm_type}/${hit.osm_id}`;
    if (seen.has(osm)) continue;
    seen.add(osm);
    const tags = hit.extratags ?? {};
    places.push({
      id: slug(q),
      name: q,
      raw: c.raw === q ? undefined : c.raw,
      from: c.from,
      category: c.kbCategory === "area" ? "area" : (CATEGORY_FROM_OSM(hit) ?? c.kbCategory ?? "sight"),
      ...point,
      km_from_center: Number(km(city, point).toFixed(1)),
      osm,
      opening_hours: tags.opening_hours,
      website: tags.website ?? tags["contact:website"],
      wikidata: tags.wikidata,
      why: c.why,
      price_note: c.price_note,
      booking: c.booking,
    });
  }
  // Keep ids unique within the city.
  const used = new Map();
  for (const p of places) {
    const n = used.get(p.id) ?? 0;
    used.set(p.id, n + 1);
    if (n) p.id = `${p.id}-${n + 1}`;
  }
  // A refused lookup is not a miss: leave the city unwritten so the next run retries it.
  if (failed) {
    console.error(`${id}: ${failed} lookups refused, not written; run again later`);
    if (++blockedRun >= 3) {
      console.error("Three cities in a row refused: stopping. Try again in an hour.");
      process.exit(1);
    }
    continue;
  }
  blockedRun = 0;
  const payload = {
    city_id: id,
    fetched: new Date().toISOString().slice(0, 10),
    source: { title: "OpenStreetMap via Nominatim", license: "ODbL 1.0", url: "https://www.openstreetmap.org/copyright" },
    places,
    missed,
    ...(skipped.length ? { wikidata_skipped: skipped } : {}),
  };
  writeFileSync(file, JSON.stringify(payload, null, 1) + "\n");
  console.log(`${id}: ${places.length} placed, ${missed.length} not found${skipped.length ? `, ${skipped.length} left for Wikidata` : ""}`);
}
