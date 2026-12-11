import { afterEach, describe, expect, it } from "vitest";
import { CITIES } from "@/data/cities";
import { fareCacheConfig, readFares, watchFares } from "./fareCache";
import { fareQueryFor, fareQueryString, parseFareQuery, readRange } from "./fareQuery";
import { useLiveFares } from "./liveFares";
import type { FareQuote, Semester, TravelWindow } from "./model";
import { planContext, type PlanState } from "./plan";

const semester: Semester = { cityId: "london", university: "", housingAddress: "", start: "2027-01-11", end: "2027-05-07", homeAirports: [] };
const w: TravelWindow = { id: "w1", start: "2027-02-12", end: "2027-02-14", type: "weekend", source: "user" };
const base: PlanState = {
  semester,
  windows: [w],
  wishlist: [
    { cityId: "rome", rank: 1, tier: "must" },
    { cityId: "paris", rank: 2, tier: "want" },
  ],
  trips: [{ id: "t1", windowId: "w1", cityId: "barcelona", status: "idea" }],
  skipped: [],
  weights: { price: 60, weather: 40 },
  budget: { total: 0, currency: "USD", fixed: [] },
  expenses: [],
  clock: null,
};
const TODAY = "2026-12-11";

describe("the fare query", () => {
  const w2: TravelWindow = { id: "w2", start: "2027-01-22", end: "2027-01-25", type: "long-weekend", source: "user" };
  const w3: TravelWindow = { id: "w3", start: "2027-03-05", end: "2027-03-07", type: "weekend", source: "user" };
  const three = { ...base, windows: [w, w2, w3] };

  it("asks for home to every wishlist and trip city, on each free weekend, earliest first", () => {
    expect(fareQueryFor(three, TODAY)).toEqual({
      origin: "LON",
      destinations: ["BCN", "PAR", "ROM"],
      windows: [
        { start: "2027-01-22", end: "2027-01-25" },
        { start: "2027-02-12", end: "2027-02-14" },
        { start: "2027-03-05", end: "2027-03-07" },
      ],
    });
  });

  it("leaves out weekends you skipped and weekends that are over", () => {
    expect(fareQueryFor({ ...three, skipped: ["w2"] }, TODAY)!.windows.map((x) => x.start)).toEqual(["2027-02-12", "2027-03-05"]);
    expect(fareQueryFor(three, "2027-02-20")!.windows.map((x) => x.start)).toEqual(["2027-03-05"]);
  });

  it("asks nothing for the demo or before a home base", () => {
    expect(fareQueryFor({ ...base, clock: "2026-11-22" }, TODAY)).toBeNull();
    expect(fareQueryFor({ ...base, semester: null }, TODAY)).toBeNull();
  });

  it("round-trips through the query string the server reads", () => {
    const q = fareQueryFor(three, TODAY)!;
    expect(parseFareQuery(new URLSearchParams(fareQueryString(q)))).toEqual(q);
  });

  it("reads fares a few days either side of the first and last weekend", () => {
    expect(readRange(fareQueryFor(three, TODAY)!)).toEqual({ from: "2027-01-19", to: "2027-03-08" });
    expect(readRange({ origin: "LON", destinations: ["ROM"], windows: [] })).toBeNull();
  });

  it("turns away unknown cities, home as a destination, and odd weekends", () => {
    const ok = { from: "LON", to: "ROM", w: "2027-03-12_2027-03-15" };
    const parse = (o: Record<string, string>) => parseFareQuery(new URLSearchParams({ ...ok, ...o }));
    expect(parse({})).toEqual({ origin: "LON", destinations: ["ROM"], windows: [{ start: "2027-03-12", end: "2027-03-15" }] });
    expect(parse({ from: "XXX" })).toHaveProperty("error");
    expect(parse({ to: "ROM,ZZZ" })).toHaveProperty("error");
    expect(parse({ to: "LON" })).toHaveProperty("error");
    expect(parse({ w: "2027-03-15_2027-03-12" })).toHaveProperty("error");
    expect(parse({ w: "2027-03-01_2027-04-01" })).toHaveProperty("error");
    expect(parse({ w: "soon_later" })).toHaveProperty("error");
    expect(parse({ w: "2027-03-12_2027-03-15_x" })).toHaveProperty("error");
    const day = (n: number) => new Date(Date.UTC(2027, 0, 1 + n)).toISOString().slice(0, 10);
    expect(parse({ w: Array.from({ length: 40 }, (_, i) => `${day(i * 3)}_${day(i * 3 + 2)}`).join(",") })).not.toHaveProperty("error");
    expect(parse({ w: Array.from({ length: 41 }, (_, i) => `${day(i * 3)}_${day(i * 3 + 2)}`).join(",") })).toEqual({ error: "at most 40 weekends" });
    expect(parse({ to: "", w: "" })).toEqual({ origin: "LON", destinations: [], windows: [] });
  });
});

describe("reading the fare cache", () => {
  const cfg = { url: "https://example.supabase.co", key: "sb_secret_test" };
  const q = { origin: "LON", destinations: ["ROM"], windows: [{ start: "2027-02-12", end: "2027-02-15" }] };

  it("is off until the URL and the server key are both set", () => {
    expect(fareCacheConfig({})).toBeNull();
    expect(fareCacheConfig({ NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co" })).toBeNull();
    expect(fareCacheConfig({ NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co/", SUPABASE_SERVICE_ROLE_KEY: "k" })).toEqual({ url: "https://x.supabase.co", key: "k" });
  });

  it("pages through rows and maps them to quotes", async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const row = (i: number) => ({
      origin: "LON",
      destination: "ROM",
      depart_date: "2027-02-12",
      return_date: "2027-02-15",
      price: String(40 + (i % 5)),
      currency: "EUR",
      fetched_at: `2026-12-1${i % 2}T03:00:00Z`,
    });
    const fetcher = (async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      const n = calls.length === 1 ? 1000 : 3;
      return new Response(JSON.stringify(Array.from({ length: n }, (_, i) => row(i))));
    }) as typeof fetch;
    const quotes = await readFares(cfg, q, fetcher);
    expect(quotes).toHaveLength(1003);
    expect(quotes[0]).toEqual({
      origin: "LON",
      destination: "ROM",
      departDate: "2027-02-12",
      returnDate: "2027-02-15",
      price: 40,
      currency: "EUR",
      fetchedAt: "2026-12-10T03:00:00Z",
    });
    expect(calls[0].url).toContain("destination=in.%28ROM%29");
    expect(calls[0].url).toContain("depart_date=gte.2027-02-09&depart_date=lte.2027-02-15");
    expect((calls[1].init?.headers as Record<string, string>).Range).toBe("1000-1999");
    // New-style secret keys never go in the Authorization header.
    expect(calls[0].init?.headers).not.toHaveProperty("Authorization");
  });

  it("notes every destination on every weekend as wanted", async () => {
    let body = "";
    const fetcher = (async (_url: string, init?: RequestInit) => {
      body = String(init?.body);
      return new Response("1");
    }) as typeof fetch;
    await watchFares(cfg, q, fetcher);
    expect(JSON.parse(body)).toEqual({ p_origin: "LON", p_destinations: ["ROM"], p_departs: ["2027-02-12"], p_returns: ["2027-02-15"] });
  });
});

describe("live fares in the plan", () => {
  afterEach(() => useLiveFares.getState().clear());
  const rome = CITIES.rome;
  const quote: FareQuote = { origin: "LON", destination: "ROM", departDate: "2027-02-12", returnDate: "2027-02-15", price: 61, currency: "EUR", fetchedAt: "2026-12-10T03:17:00Z" };

  it("uses sample fares until the server answers", () => {
    const ctx = planContext(base)!;
    expect(ctx.fareSource).toBe("sample");
    expect(ctx.fareFor(rome, w)).toEqual(expect.any(Number));
  });

  it("uses the server's fares once they arrive, and shows none rather than a sample where it has none", () => {
    useLiveFares.getState().set("k", "LON", [quote]);
    const ctx = planContext(base)!;
    expect(ctx.fareSource).toBe("live");
    expect(ctx.faresSeen).toBe(quote.fetchedAt);
    expect(ctx.fareFor(rome, w)).toBe(61);
    expect(ctx.fareFor(CITIES.paris, w)).toBeNull();
  });

  it("keeps the demo on sample fares, and ignores fares from another home city", () => {
    useLiveFares.getState().set("k", "LON", [quote]);
    expect(planContext({ ...base, clock: "2026-11-22" })!.fareSource).toBe("sample");
    expect(planContext({ ...base, semester: { ...semester, cityId: "paris" } })!.fareSource).toBe("sample");
  });

  it("stays on sample fares when the server has no fare cache", () => {
    useLiveFares.getState().set("k", "LON", null);
    expect(planContext(base)!.fareSource).toBe("sample");
  });
});
