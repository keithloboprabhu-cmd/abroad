import { describe, expect, it } from "vitest";
import { createHttp, memoryCache, HttpError } from "./http";
import { nearestAirports, researchCity, slugify, type AirportRow, type ResearchDeps } from "./research";
import { geocode, wikivoyageNames, type Candidate } from "./sources";

// ---- Fixtures: small bodies in the shape each API really returns ----

const photon = (rows: [name: string, value: string, cc: string, country: string, state: string, lat: number, lng: number][], extra: object[] = []) => ({
  type: "FeatureCollection",
  features: [
    ...rows.map(([name, osm_value, countrycode, country, state, lat, lng], i) => ({
      type: "Feature",
      properties: { osm_type: "R", osm_id: 1000 + i, osm_key: "place", osm_value, type: osm_value, name, state, country, countrycode },
      geometry: { type: "Point", coordinates: [lng, lat] },
    })),
    ...extra,
  ],
});

const item = (id: string) => ({ mainsnak: { datavalue: { value: { id } } }, rank: "normal" });
const wdPlace = (qid: string, label: string, lat: number, lng: number, o: { pop?: number; country?: string; wiki?: string; voyage?: string; kinds?: string[]; aliases?: string[] } = {}) => ({
  id: qid,
  labels: { en: { value: label } },
  aliases: { en: (o.aliases ?? []).map((value) => ({ value })) },
  claims: {
    P625: [{ mainsnak: { datavalue: { value: { latitude: lat, longitude: lng } } } }],
    P31: (o.kinds ?? ["Q515"]).map(item),
    ...(o.pop ? { P1082: [{ mainsnak: { datavalue: { value: { amount: `+${o.pop}` } } } }] } : {}),
    ...(o.country ? { P17: [item(o.country)] } : {}),
  },
  sitelinks: { ...(o.wiki ? { enwiki: { title: o.wiki } } : {}), ...(o.voyage ? { enwikivoyage: { title: o.voyage } } : {}) },
});

/** Two years of daily weather: warm dry summers, cool wet winters. */
function weather() {
  const time: string[] = [];
  const hi: number[] = [];
  const lo: number[] = [];
  const rain: number[] = [];
  const sun: number[] = [];
  for (let d = new Date(Date.UTC(2024, 0, 1)); d < new Date(Date.UTC(2026, 0, 1)); d.setUTCDate(d.getUTCDate() + 1)) {
    const m = d.getUTCMonth();
    const warm = 14 - 9 * Math.cos(((m - 0.5) / 12) * 2 * Math.PI);
    time.push(d.toISOString().slice(0, 10));
    hi.push(warm + 4);
    lo.push(warm - 4);
    rain.push(d.getUTCDate() % (m >= 5 && m <= 8 ? 6 : 2) === 0 ? 4 : 0);
    sun.push(6 * 3600);
  }
  return { daily: { time, temperature_2m_max: hi, temperature_2m_min: lo, precipitation_sum: rain, sunshine_duration: sun } };
}

const VOYAGE_LEUVEN = `Leuven is a university city east of Brussels.

== Get in ==
The nearest airport is Brussels Airport. Direct trains reach Leuven station in 15 minutes.

== See ==
=== Old town ===
Grote Markt. The main square, with the 15th-century town hall.
University Library, Monseigneur Ladeuzeplein. Rebuilt twice after two wars; climb the tower.
Groot Begijnhof. A walled beguinage of cobbled lanes, now student housing.

== Drink ==
Oude Markt. A square lined with bars, called the longest bar in the world.

== Go next ==
Brussels and Mechelen are short train rides away.`;

interface Route {
  match: string;
  body?: unknown;
  status?: number;
}

function fakeHttp(routes: Route[]) {
  const calls: string[] = [];
  const sleeps: number[] = [];
  const http = createHttp({
    userAgent: "test",
    cache: memoryCache(),
    sleep: async (ms) => void sleeps.push(ms),
    fetch: (async (url: string) => {
      calls.push(url);
      const route = routes.find((r) => url.includes(r.match));
      if (!route) return new Response("not found", { status: 404 });
      if (route.status) return new Response("error", { status: route.status });
      return new Response(typeof route.body === "string" ? route.body : JSON.stringify(route.body), { status: 200 });
    }) as typeof fetch,
  });
  return { http, calls, sleeps };
}

const AIRPORTS: AirportRow[] = [
  ["BRU", "Brussels Airport", 50.9014, 4.4844, "BE", 3],
  ["CRL", "Brussels South Charleroi Airport", 50.4592, 4.4538, "BE", 2],
  ["AMS", "Amsterdam Airport Schiphol", 52.3086, 4.7639, "NL", 3],
  ["DAD", "Da Nang International Airport", 16.0439, 108.199, "VN", 3],
  ["FLR", "Florence Airport, Peretola", 43.8086, 11.2028, "IT", 3],
];

const city = (id: string, name: string, cc: string, lat: number, lng: number, tz: string, tier: number, status: "stub" | "auto_researched" = "auto_researched", aliases: string[] = []) => ({
  id,
  name,
  aliases,
  country_code: cc,
  lat,
  lng,
  timezone: tz,
  budget_tier: tier,
  status,
});
const CITIES = [
  city("brussels", "Brussels", "BE", 50.8503, 4.3517, "Europe/Brussels", 3),
  city("ghent", "Ghent", "BE", 51.0543, 3.7174, "Europe/Brussels", 3),
  city("bruges", "Bruges", "BE", 51.2093, 3.2247, "Europe/Brussels", 3, "stub"),
  city("florence", "Florence", "IT", 43.7696, 11.2558, "Europe/Rome", 3, "auto_researched", ["Firenze"]),
  city("hanoi", "Hanoi", "VN", 21.0278, 105.8342, "Asia/Ho_Chi_Minh", 1, "stub"),
];
const COUNTRIES = { BE: { code: "BE", name: "Belgium", currency: "EUR", languages: ["Dutch", "French", "German"] }, IT: { code: "IT", name: "Italy", currency: "EUR", languages: ["Italian"] } };

const LEUVEN: Candidate = { name: "Leuven", region: "Flemish Brabant", country: "Belgium", country_code: "BE", lat: 50.8792, lng: 4.7012, kind: "city", osm_id: "R196311" };
const leuvenRoutes = (over: Route[] = []): Route[] => [
  ...over,
  { match: "wbsearchentities", body: { search: [{ id: "Q118958" }, { id: "Q999" }] } },
  { match: "wbgetentities", body: { entities: { Q118958: wdPlace("Q118958", "Leuven", 50.8775, 4.7044, { pop: 102126, country: "Q31", wiki: "Leuven", voyage: "Leuven", aliases: ["Louvain"] }), Q999: wdPlace("Q999", "Leuven", 51.84, 5.09, {}) } } },
  { match: "page/summary/Leuven", body: { title: "Leuven", extract: "Leuven is the capital of the province of Flemish Brabant in Belgium. It is home to KU Leuven, founded in 1425.", content_urls: { desktop: { page: "https://en.wikipedia.org/wiki/Leuven" } } } },
  { match: "en.wikivoyage.org", body: { query: { pages: { "1": { extract: VOYAGE_LEUVEN } } } } },
  { match: "archive-api.open-meteo.com", body: weather() },
];
const deps = (http: ResearchDeps["http"], over: Partial<ResearchDeps> = {}): ResearchDeps => ({ http, cities: CITIES, countries: COUNTRIES, airports: AIRPORTS, ...over });

describe("geocode", () => {
  it("keeps places and drops businesses, addresses and countries", async () => {
    const body = photon(
      [
        ["Leuven", "city", "BE", "Belgium", "Flemish Brabant", 50.879, 4.701],
        ["Leuven", "hamlet", "NL", "Netherlands", "Gelderland", 51.844, 5.096],
      ],
      [
        { properties: { osm_key: "amenity", osm_value: "bar", name: "Cafe Leuven", country: "Belgium", countrycode: "BE" }, geometry: { coordinates: [4.7, 50.87] } },
        { properties: { osm_key: "place", osm_value: "country", name: "Belgium", country: "Belgium", countrycode: "BE" }, geometry: { coordinates: [4.5, 50.5] } },
        { properties: { osm_key: "highway", osm_value: "residential", name: "Leuvenstraat", country: "Belgium", countrycode: "BE" }, geometry: { coordinates: [4.4, 51.2] } },
      ],
    );
    const { http } = fakeHttp([{ match: "photon.komoot.io", body }]);
    const found = await geocode(http, "Leuven");
    expect(found.map((c) => `${c.name}, ${c.country} (${c.kind})`)).toEqual(["Leuven, Belgium (city)", "Leuven, Netherlands (hamlet)"]);
    expect(found[0]).toMatchObject({ country_code: "BE", region: "Flemish Brabant", lat: 50.879, lng: 4.701 });
  });
});

describe("researchCity", () => {
  it("researches a city outside the seed list from open sources (Leuven)", async () => {
    const { http, calls } = fakeHttp(leuvenRoutes());
    const r = await researchCity(LEUVEN, deps(http));

    expect(r.status).toBe("succeeded");
    expect(r.log.map((l) => `${l.stage}:${l.ok}`)).toEqual(["identify:true", "country:true", "airports:true", "guide_text:true", "climate:true", "costs:true"]);
    expect(r.duplicateOf).toBeNull();
    expect(r.stub).toMatchObject({ id: "leuven", name: "Leuven", wikidata_qid: "Q118958", country_code: "BE", timezone: "Europe/Brussels", currency: "EUR", population: 102126, aliases: ["Louvain"] });
    expect(r.stub.tagline).toBe("Leuven is the capital of the province of Flemish Brabant in Belgium.");
    expect(r.airports.map((a) => a.iata)).toEqual(["BRU", "CRL"]);
    expect(r.airports[0].km).toBe(16);
    expect(r.entities).toEqual(expect.arrayContaining(["Grote Markt", "University Library", "Groot Begijnhof", "Oude Markt"]));
    expect(r.seasonality?.best_months).toEqual(expect.arrayContaining([6, 7, 8]));
    expect(r.seasonality?.best_months).not.toContain(1);
    expect(r.seasonality?.weather_summary).toMatch(/^Warmest in July/);
    // Costs come from the researched Belgian cities, a tier lower for a small city.
    expect(r.costs).toEqual({ budget_tier: 3, basis: ["brussels", "ghent"] });
    // Every fact can be traced: each source carries its license.
    expect(r.sources.map((s) => s.publisher)).toEqual(expect.arrayContaining(["Wikidata", "Wikipedia", "Wikivoyage", "OurAirports", "Open-Meteo"]));
    expect(r.excerpts.find((e) => e.id === "wikivoyage:get-in")).toMatchObject({ license: "CC BY-SA 4.0" });
    expect(r.log.find((l) => l.stage === "identify")?.sources).toHaveLength(2);
    expect(calls.every((u) => /wikidata|wikipedia|wikivoyage|open-meteo/.test(u))).toBe(true);
  });

  it("still saves a usable result when one source is down", async () => {
    const { http } = fakeHttp(leuvenRoutes([{ match: "en.wikivoyage.org", status: 503 }, { match: "archive-api.open-meteo.com", status: 500 }]));
    const r = await researchCity(LEUVEN, deps(http));
    expect(r.status).toBe("partial");
    expect(r.log.filter((l) => !l.ok).map((l) => l.stage)).toEqual(["guide_text", "climate"]);
    expect(r.log.find((l) => l.stage === "guide_text")?.error).toBe("503 from en.wikivoyage.org");
    // Still enough to wish for and rank.
    expect(r.stub).toMatchObject({ id: "leuven", wikidata_qid: "Q118958", timezone: "Europe/Brussels", currency: "EUR" });
    expect(r.stub.tagline).toMatch(/^Leuven is the capital/);
    expect(r.airports).toHaveLength(2);
    expect(r.climate).toBeNull();
  });

  it("creates the basics for a country the KB has not met, flagged for review (Hoi An)", async () => {
    const hoiAn: Candidate = { name: "Hoi An", region: "Quảng Nam", country: "Vietnam", country_code: "VN", lat: 15.8801, lng: 108.338, kind: "city", osm_id: "R1" };
    const { http } = fakeHttp([
      { match: "wbsearchentities", body: { search: [{ id: "Q190889" }] } },
      { match: "ids=Q190889", body: { entities: { Q190889: wdPlace("Q190889", "Hội An", 15.8833, 108.3333, { pop: 152160, country: "Q881", wiki: "Hội An", voyage: "Hoi An" }) } } },
      { match: "ids=Q881&", body: { entities: { Q881: { id: "Q881", labels: { en: { value: "Vietnam" } }, claims: { P38: [item("Q192090")], P37: [item("Q9199")], P1622: [item("Q14565199")] } } } } },
      {
        match: "ids=Q192090",
        body: { entities: { Q192090: { id: "Q192090", labels: { en: { value: "Vietnamese đồng" } }, claims: { P498: [{ mainsnak: { datavalue: { value: "VND" } } }] } }, Q9199: { id: "Q9199", labels: { en: { value: "Vietnamese" } } }, Q14565199: { id: "Q14565199", labels: { en: { value: "right" } } } } },
      },
      { match: "page/summary", body: { title: "Hội An", extract: "Hội An is a city in central Vietnam. Its old town is a World Heritage Site." } },
      { match: "en.wikivoyage.org", body: { query: { pages: { "1": { extract: "Intro.\n\n== See ==\nJapanese Covered Bridge. Built in the 1590s.\n\n== Eat ==\nCao lau noodles." } } } } },
      { match: "archive-api.open-meteo.com", body: weather() },
    ]);
    const r = await researchCity(hoiAn, deps(http));
    expect(r.stub).toMatchObject({ id: "hoi-an", wikidata_qid: "Q190889", currency: "VND", languages: ["Vietnamese"], timezone: "Asia/Ho_Chi_Minh" });
    expect(r.newCountry).toEqual({ code: "VN", name: "Vietnam", currency: "VND", languages: ["Vietnamese"], driving_side: "right" });
    expect(r.airports.map((a) => a.iata)).toEqual(["DAD"]);
    expect(r.entities).toContain("Japanese Covered Bridge");
    // No researched Vietnamese city to borrow costs from: logged, and the rest stands.
    expect(r.status).toBe("partial");
    expect(r.log.find((l) => l.stage === "costs")).toMatchObject({ ok: false, error: "No researched city in this country to estimate from" });
  });

  it("stops at a place the KB already has, by alias or Wikidata id", async () => {
    const firenze: Candidate = { name: "Firenze", region: "Toscana", country: "Italy", country_code: "IT", lat: 43.7699, lng: 11.2556, kind: "city", osm_id: "R2" };
    const { http, calls } = fakeHttp([{ match: "wbsearchentities", body: { search: [] } }]);
    const r = await researchCity(firenze, deps(http));
    expect(r).toMatchObject({ duplicateOf: "florence", status: "succeeded" });
    expect(calls).toHaveLength(1);

    const byQid = fakeHttp(leuvenRoutes());
    const known = [...CITIES, { ...city("louvain", "Louvain-la-Vieille", "BE", 50.9, 4.7, "Europe/Brussels", 3), wikidata_qid: "Q118958" }];
    expect((await researchCity(LEUVEN, deps(byQid.http, { cities: known }))).duplicateOf).toBe("louvain");
  });

  it("marks a tiny place with no travel article as a stub on its nearest city", async () => {
    const village: Candidate = { name: "Oud-Heverlee", region: "Flemish Brabant", country: "Belgium", country_code: "BE", lat: 50.836, lng: 4.664, kind: "village", osm_id: "R3" };
    const { http } = fakeHttp([
      { match: "wbsearchentities", body: { search: [{ id: "Q1" }] } },
      { match: "wbgetentities", body: { entities: { Q1: wdPlace("Q1", "Oud-Heverlee", 50.836, 4.664, { pop: 1200, wiki: "Oud-Heverlee" }) } } },
      { match: "page/summary", body: { title: "Oud-Heverlee", extract: "Oud-Heverlee is a municipality in Flemish Brabant." } },
      { match: "archive-api.open-meteo.com", body: weather() },
    ]);
    expect((await researchCity(village, deps(http))).attachTo).toBe("brussels");
  });
});

describe("helpers", () => {
  it("finds airports within 150 km, nearest first", () => {
    expect(nearestAirports({ lat: 50.8792, lng: 4.7012 }, AIRPORTS).map((a) => a.iata)).toEqual(["BRU", "CRL"]);
    expect(nearestAirports({ lat: 0, lng: 0 }, AIRPORTS)).toEqual([]);
  });

  it("makes ids from names", () => {
    expect(slugify("Hội An")).toBe("hoi-an");
    expect(slugify("Saint-Malo")).toBe("saint-malo");
  });

  it("reads place names from Wikivoyage listings", () => {
    expect(wikivoyageNames({ See: "=== Old town ===\nGrote Markt. The main square.\nUniversity Library, Ladeuzeplein. Climb it.", Drink: "Oude Markt. Bars." })).toEqual(["Old town", "Grote Markt", "University Library", "Oude Markt"]);
  });
});

describe("http", () => {
  const ok = (body: string) => new Response(body, { status: 200 });

  it("caches a response so a repeat costs nothing", async () => {
    const { http, calls } = fakeHttp([{ match: "example.org", body: { a: 1 } }]);
    expect(await http.json("https://example.org/x")).toEqual({ a: 1 });
    expect(await http.json("https://example.org/x")).toEqual({ a: 1 });
    expect(calls).toHaveLength(1);
    expect(http.fetched).toEqual(["https://example.org/x"]);
  });

  it("waits between requests to the same host, a full second for Nominatim", async () => {
    let clock = 1_000_000;
    const sleeps: number[] = [];
    const http = createHttp({
      userAgent: "test",
      now: () => clock,
      sleep: async (ms) => {
        sleeps.push(ms);
        clock += ms;
      },
      fetch: (async () => ok("{}")) as typeof fetch,
    });
    await http.text("https://nominatim.openstreetmap.org/search?q=a");
    await http.text("https://nominatim.openstreetmap.org/search?q=b");
    expect(sleeps).toEqual([1100]);
  });

  it("retries a failing server three times with backoff, then gives up", async () => {
    const { http, calls, sleeps } = fakeHttp([{ match: "down.example", status: 502 }]);
    await expect(http.text("https://down.example/x")).rejects.toBeInstanceOf(HttpError);
    expect(calls).toHaveLength(3);
    expect(sleeps.filter((ms) => ms >= 1000)).toEqual([1000, 2000]);
  });

  it("does not retry a page that is not there", async () => {
    const { http, calls } = fakeHttp([]);
    await expect(http.text("https://example.org/missing")).rejects.toMatchObject({ status: 404 });
    expect(calls).toHaveLength(1);
  });

  it("waits out a Wikimedia lag warning, then asks without the limit", async () => {
    const calls: string[] = [];
    const http = createHttp({
      userAgent: "test",
      sleep: async () => {},
      fetch: (async (url: string) => {
        calls.push(url);
        return ok(url.includes("maxlag") ? '{"error":{"code":"maxlag","lag":9}}' : '{"search":[]}');
      }) as typeof fetch,
    });
    expect(await http.json("https://www.wikidata.org/w/api.php?action=x&maxlag=5")).toEqual({ search: [] });
    expect(calls.map((u) => u.includes("maxlag"))).toEqual([true, true, false]);
  });
});
