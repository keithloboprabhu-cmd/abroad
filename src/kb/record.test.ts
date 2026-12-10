import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CityRecord, CountriesFile, KbIndex, type CountryRecord } from "@kb/schema";
import index from "./index.generated.json";
import { avoidMonths, cityStatus, completeness, coverage, freshness, monthNumbers, quality, spanMonths, verificationCounts, volatileFields } from "./record";
import { validateCity, type ValidationContext } from "./validate";

const json = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const sample = (id: string) => CityRecord.parse(json(`data/cities/${id}.json`));
const samples = json("data/seed/cities-sample.json").cities as { id: string }[];
const countriesFile = CountriesFile.parse(json("data/countries.json"));
const countries: Record<string, CountryRecord> = Object.fromEntries(countriesFile.countries.map((c) => [c.code, c]));
const catalog = json("data/catalog.json") as { id: string; lat: number; lng: number; timezone: string; country_code: string }[];
const stubs = json("data/destination-stubs.json") as { id: string }[];

const ctx = (id: string): ValidationContext => ({
  countries,
  knownIds: new Set([...catalog.map((c) => c.id), ...stubs.map((s) => s.id)]),
  bounds: json("data/country-bounds.json"),
  catalog: catalog.find((c) => c.id === id) ?? null,
});
const errorsOf = (raw: unknown, id: string) =>
  validateCity(raw, ctx(id), id)
    .issues.filter((i) => i.level === "error")
    .map((i) => i.path);

describe("the ten sample cities", () => {
  it("are all in data/cities and pass the schema and every custom check", () => {
    expect(samples).toHaveLength(10);
    for (const { id } of samples) {
      const { record, issues } = validateCity(json(`data/cities/${id}.json`), ctx(id), id);
      expect(record, id).not.toBeNull();
      expect(
        issues.filter((i) => i.level === "error"),
        id,
      ).toEqual([]);
    }
  });

  it("match the seed file, apart from Florence's time zone, stay lengths and facts research has since checked", () => {
    // Rome and Amsterdam arrived with no priced transit ticket; research filled those in.
    const filled = new Set(["rome", "amsterdam"]);
    // A fact carrying a verification is research's to update, along with the sources and meta that record it.
    const facts = (v: unknown): unknown =>
      Array.isArray(v) ? v.map(facts) : v && typeof v === "object" ? ("verification" in v ? "fact" : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, facts(x)]))) : v;
    const strip = (r: Record<string, unknown>, id: string) => {
      const { getting_around, sources, meta, optimizer, ...rest } = r as {
        getting_around: Record<string, unknown>;
        sources: unknown;
        meta: unknown;
        optimizer: Record<string, unknown>;
      };
      void sources;
      void meta;
      // Stay lengths were reset to 3, 2 or 1 days by city size after seeding.
      const { min_stay_days, ideal_stay_days, ...hints } = optimizer;
      void min_stay_days;
      void ideal_stay_days;
      return facts({ ...rest, optimizer: hints, getting_around: filled.has(id) ? { ...getting_around, tickets: null } : getting_around });
    };
    for (const s of samples) {
      const fixed = s.id === "florence" ? { ...s, timezone: "Europe/Rome" } : s;
      expect(strip(json(`data/cities/${s.id}.json`), s.id), s.id).toEqual(strip(fixed as Record<string, unknown>, s.id));
    }
  });

  it("have every researched guide in the bundled index", () => {
    const entries = KbIndex.parse(index);
    const guided = readdirSync("data/cities").map((f) => f.replace(".json", ""));
    for (const id of guided) expect(entries.find((e) => e.id === id)?.guide, id).toBeDefined();
    expect(entries.find((e) => e.id === "prague")?.guide).toMatchObject({ currency: "CZK", costs_currency: "EUR", tourist_tax: { type: "per_person_night", amount: 50 } });
    expect(entries.find((e) => e.id === "london")?.guide?.tourist_tax).toBeNull();
  });
});

describe("reading a record", () => {
  const florence = sample("florence");

  it("lists the volatile facts with their sources", () => {
    const fields = volatileFields(florence);
    expect(fields.map((f) => f.path)).toEqual(expect.arrayContaining(["airport_to_center[0]", "getting_around.tickets[0]", "cannabis", "costs.tourist_tax", "costs"]));
    expect(fields.find((f) => f.path === "airport_to_center[0]")).toMatchObject({ verification: "verified", sources: [expect.stringContaining("florence-on-line")] });
    expect(fields.find((f) => f.path === "cannabis")?.defersToCountry).toBe(true);
    const counts = verificationCounts(florence);
    expect(counts.verified + counts.auto + counts.knowledge + counts.estimate).toBe(fields.length);
  });

  it("is verified only when no fact rests on knowledge or an unchecked source", () => {
    expect(cityStatus(florence)).toBe("auto_researched");
    const checked = structuredClone(florence);
    checked.airport_to_center.forEach((t) => (t.verification = "verified"));
    checked.alcohol_rules.verification = "verified";
    expect(cityStatus(checked)).toBe("verified");
    checked.getting_around.tickets[0].verification = "auto";
    expect(cityStatus(checked)).toBe("auto_researched");
  });

  it("reads months and spans", () => {
    expect(monthNumbers(["Apr", "May", "Sep"])).toEqual([4, 5, 9]);
    expect(spanMonths("Jul-Aug")).toEqual([7, 8]);
    expect(spanMonths("Nov-Feb")).toEqual([11, 12, 1, 2]);
    expect(spanMonths("Aug")).toEqual([8]);
    expect(spanMonths("27 April")).toEqual([]);
    expect(spanMonths("summer")).toBeNull();
    expect(avoidMonths(florence)).toEqual([7, 8]);
  });

  it("scores completeness with the core groups counted double", () => {
    expect(completeness(florence)).toBe(100);
    const thin = structuredClone(florence);
    thin.airport_to_center.forEach((t) => ((t.price = null), (t.minutes = null)));
    const group = coverage(thin).find((g) => g.group === "Getting in")!;
    expect(group).toMatchObject({ weight: 2, state: "partial", filled: 0.5 });
    // 22 weighted points in all; half of a double-weight group is lost.
    expect(completeness(thin)).toBe(Math.round((100 * 21) / 22));
  });

  it("blends completeness, verification, sources and freshness into a quality score", () => {
    const q = quality(florence, "2026-11-25");
    expect(q.freshness).toBe(1);
    expect(q.score).toBe(Math.round(0.4 * q.completeness + 30 * q.verifiedShare + 15 * Math.min(1, q.publishers / 6) + 15));
    expect(quality(florence, "2028-06-01").score).toBeLessThan(q.score);
    expect(freshness("2026-01-01", "2026-06-30")).toBe(1);
    expect(freshness("2026-01-01", "2027-01-01")).toBeCloseTo(0.5, 1);
    expect(freshness("2026-01-01", "2028-01-01")).toBe(0);
  });
});

describe("validateCity catches", () => {
  const broken = (edit: (r: CityRecord) => void, id = "florence") => {
    const r = structuredClone(sample(id));
    edit(r);
    return errorsOf(r, id);
  };

  it("a misspelled or invented field", () => {
    expect(errorsOf({ ...sample("rome"), nightlfe: {} }, "rome").length).toBeGreaterThan(0);
  });
  it("a currency that is not the country's", () => {
    expect(broken((r) => (r.currency = "USD"))).toContain("currency");
    expect(broken((r) => (r.airport_to_center[0].currency = "GBP"))).toContain("airport_to_center[0].currency");
  });
  it("coordinates outside the country or far from the catalog", () => {
    expect(broken((r) => ((r.lat = 51.5), (r.lng = -0.12)))).toContain("lat");
    expect(broken((r) => (r.lat = 44.4))).toContain("lat");
  });
  it("a made-up time zone", () => {
    expect(broken((r) => (r.timezone = "Europe/Florence"))).toContain("timezone");
  });
  it("a weekend trip that is not a KB city or destination stub", () => {
    expect(broken((r) => r.weekend_trips_from_here.push("atlantis"))).toContain("weekend_trips_from_here[8]");
    expect(broken((r) => r.weekend_trips_from_here.push("cinque-terre", "pisa"))).toEqual([]);
  });
  it("a tourist tax it cannot parse", () => {
    expect(broken((r) => (r.costs.tourist_tax.summary = "It depends on the hotel."))).toContain("costs.tourist_tax.summary");
  });
  it("a transfer from an airport the record does not list", () => {
    expect(broken((r) => (r.airport_to_center[0].from_iata = "JFK"))).toContain("airport_to_center[0].from_iata");
  });
  it("a file whose id does not match its name", () => {
    expect(errorsOf(sample("rome"), "roma")).toContain("id");
  });
  it("a city outside the EU and UK with no dated advisory or health notes", () => {
    const istanbul = { ...structuredClone(sample("rome")), id: "istanbul", country_code: "TR", currency: "TRY", lat: 41.01, lng: 28.98, timezone: "Europe/Istanbul" };
    const tr = { ...countries.IT, code: "TR", name: "Türkiye", eu: false, schengen: false, currency: "TRY" };
    const context = { ...ctx("istanbul"), countries: { ...countries, TR: tr } };
    const paths = validateCity(istanbul, context, "istanbul")
      .issues.filter((i) => i.level === "error")
      .map((i) => i.path);
    expect(paths).toEqual(expect.arrayContaining(["travel_advisory", "health_notes"]));
    const withThem = { ...istanbul, health_notes: "Tap water is not for drinking.", travel_advisory: { level: 2, checked_on: "2026-11-25", url: "https://travel.state.gov/" } };
    const after = validateCity(withThem, context, "istanbul")
      .issues.filter((i) => i.level === "error")
      .map((i) => i.path);
    expect(after).not.toContain("travel_advisory");
    expect(after).not.toContain("health_notes");
  });
  it("warns, without failing, on a verified fact with no source of its own", () => {
    const { issues } = validateCity(sample("london"), ctx("london"), "london");
    expect(issues.filter((i) => i.level === "warning").map((i) => i.path)).toEqual(["getting_around.tickets[0]", "getting_around.tickets[1]"]);
  });
});

describe("guide costs in the trip estimate", () => {
  it("adds tourist tax and airport transfers for a researched city", async () => {
    const { CITIES } = await import("@/data/cities");
    const { guideExtras } = await import("@/lib/plan");
    const { estimateTripCost } = await import("@/lib/tripCost");
    const { RATES } = await import("@/data/rates");
    const london = CITIES.london;

    // Florence: EUR 4 a night in a hostel, EUR 2 tram each way; London adds GBP 5.90 each way.
    const florence = guideExtras(london, CITIES.florence, 3, 35);
    expect(florence.tax).toBe(8);
    expect(florence.transfers).toBeCloseTo(4 + (2 * 5.9) / RATES.GBP, 5);
    expect(florence.dailySpend).toBe(30);

    // Amsterdam: 12.5% of a EUR 40 bed for two nights.
    expect(guideExtras(london, CITIES.amsterdam, 3, 40).tax).toBe(10);
    // Prague: CZK 50 a night, converted.
    expect(guideExtras(london, CITIES.prague, 3, 20).tax).toBeCloseTo(100 / RATES.CZK, 5);
    // Buenos Aires fixes its charge in USD (1.50 a night), not pesos.
    expect(CITIES["buenos-aires"].kb?.touristTaxCurrency).toBe("USD");
    expect(guideExtras(london, CITIES["buenos-aires"], 3, 20).tax).toBeCloseTo(3 / RATES.USD, 5);

    const cost = estimateTripCost(CITIES.florence, 3, 80, 35, florence);
    expect(cost).toMatchObject({ flights: 80, stay: 70, daily: 90, tax: 8, nights: 2 });
    expect(cost.total).toBe(80 + 70 + 90 + 8 + cost.transfers);
  });

  it("adds nothing for a city that is still a stub", async () => {
    const { CITIES } = await import("@/data/cities");
    const { guideExtras } = await import("@/lib/plan");
    const stub = { ...CITIES.florence, id: "somewhere", kb: undefined };
    expect(guideExtras(CITIES.london, stub, 3, 30)).toEqual({});
  });
});
