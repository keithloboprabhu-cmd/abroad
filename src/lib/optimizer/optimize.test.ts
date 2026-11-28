import { describe, expect, it } from "vitest";
import type { City, TravelWindow, Trip, WishlistItem } from "../model";
import { benchText, daysNeeded, optimize, type OptimizeInput } from "./optimize";
import { DEFAULT_WEIGHTS, budgetScore, explain, fitScore, priceScore, totalScore, weatherScore } from "./score";

const city = (id: string, lat: number, lon: number): City => ({
  id,
  name: id,
  country: "",
  lat,
  lon,
  accent: "sky",
  tz: "UTC",
  code: id.slice(0, 3).toUpperCase(),
  airports: [],
  costLevel: 2,
  highs: Array(12).fill(15),
});

const london = city("london", 51.5074, -0.1278);
const cities = {
  paris: city("paris", 48.8566, 2.3522),
  dublin: city("dublin", 53.3498, -6.2603),
  rome: city("rome", 41.9028, 12.4964),
  lisbon: city("lisbon", 38.7223, -9.1393),
};

const win = (id: string, start: string, end: string): TravelWindow => ({ id, start, end, type: "weekend", source: "user" });
const windows = [
  win("w1", "2027-01-22", "2027-01-24"), // 3 days
  win("w2", "2027-02-05", "2027-02-08"), // 4 days
  win("w3", "2027-02-19", "2027-02-21"), // 3 days
  win("w4", "2027-03-11", "2027-03-15"), // 5 days
];
const wish = (...ids: string[]): WishlistItem[] => ids.map((cityId, i) => ({ cityId, rank: i + 1 }));
const trip = (windowId: string, cityId: string, extra: Partial<Trip> = {}): Trip => ({
  id: `${windowId}:${cityId}`,
  windowId,
  cityId,
  status: "idea",
  ...extra,
});

const base = (over: Partial<OptimizeInput> = {}): OptimizeInput => ({
  windows,
  wishlist: wish("rome", "paris", "lisbon", "dublin"),
  trips: [],
  skipped: [],
  cities,
  home: london,
  weights: DEFAULT_WEIGHTS,
  fareFor: () => 80,
  highFor: () => 18,
  costFor: (_c, _w, fare) => (fare ?? 100) + 150,
  safeSpend: null,
  ...over,
});

const pairs = (trips: Trip[]) => trips.map((t) => `${t.windowId}:${t.cityId}`);

describe("score parts", () => {
  it("rates weather by comfort", () => {
    expect(weatherScore(20)).toBe(1);
    expect(weatherScore(2)).toBe(0);
    expect(weatherScore(10)).toBeCloseTo(0.5);
    expect(weatherScore(32)).toBeCloseTo(0.5);
  });

  it("rules out short windows for far cities and saves long ones for them", () => {
    expect(fitScore(3, true)).toBeNull();
    expect(fitScore(5, true)).toBeGreaterThan(fitScore(4, true)!);
    expect(fitScore(3, false)).toBeGreaterThan(fitScore(5, false)!);
  });

  it("rates price against the city's own range and in absolute terms", () => {
    expect(priceScore(40, 40, 120)).toBeGreaterThan(priceScore(120, 40, 120));
    expect(priceScore(null, 0, 0)).toBe(0.4);
    expect(priceScore(400, 400, 400)).toBeLessThan(0.3);
  });

  it("rates budget fit against the safe spend", () => {
    expect(budgetScore(200, 300)).toBe(1);
    expect(budgetScore(450, 300)).toBeCloseTo(0.5);
    expect(budgetScore(900, 300)).toBe(0);
    expect(budgetScore(200, null)).toBe(0.7);
  });

  it("lets the sliders shift the balance between price and weather", () => {
    const cheapButCold = { price: 1, weather: 0, fit: 1, budget: 1, rank: 1 };
    // Rank scales the whole score: half the rank value, half the total.
    const even = { price: 50, weather: 50 };
    expect(totalScore({ ...cheapButCold, rank: 0.5 }, even)).toBeCloseTo(0.5 * totalScore(cheapButCold, even), 10);
    const warmButPricey = { price: 0, weather: 1, fit: 1, budget: 1, rank: 1 };
    expect(totalScore(cheapButCold, { price: 90, weather: 10 })).toBeGreaterThan(totalScore(warmButPricey, { price: 90, weather: 10 }));
    expect(totalScore(cheapButCold, { price: 10, weather: 90 })).toBeLessThan(totalScore(warmButPricey, { price: 10, weather: 90 }));
  });

  it("explains a pick in plain words", () => {
    expect(explain({ price: 0.9, weather: 0.9, fit: 1, budget: 1, rank: 1, feature: 1, total: 1, fare: 40, high: 20, cost: 200 })).toBe(
      "Cheap that weekend, good weather",
    );
    expect(explain({ price: 0.5, weather: 0.5, fit: 1, budget: 0.2, rank: 1, feature: 1, total: 1, fare: 90, high: 12, cost: 700 })).toBe(
      "Over your safe spend",
    );
  });
});

describe("optimize", () => {
  it("places every city once, with far cities only in 4 or 5 day windows", () => {
    const { trips, unplaced } = optimize(base());
    expect(unplaced).toEqual([]);
    expect(new Set(trips.map((t) => t.cityId)).size).toBe(4);
    expect(new Set(trips.map((t) => t.windowId)).size).toBe(4);
    const windowOf = Object.fromEntries(trips.map((t) => [t.cityId, t.windowId]));
    expect(["w2", "w4"]).toContain(windowOf.rome);
    expect(["w2", "w4"]).toContain(windowOf.lisbon);
    expect(["w1", "w3"]).toContain(windowOf.paris);
    expect(["w1", "w3"]).toContain(windowOf.dublin);
  });

  it("chases the cheap dates when price matters most", () => {
    // Paris is a bargain on w3 and dear on w1; Dublin costs the same either way.
    const fareFor: OptimizeInput["fareFor"] = (c, w) => (c.id === "paris" ? (w.id === "w3" ? 30 : 160) : 80);
    const { trips } = optimize(base({ wishlist: wish("paris", "dublin"), fareFor, weights: { price: 100, weather: 0 } }));
    expect(pairs(trips)).toContain("w3:paris");
  });

  it("chases the warm dates when weather matters most", () => {
    const highFor: OptimizeInput["highFor"] = (c, w) => (c.id === "paris" && w.id === "w1" ? 22 : 6);
    const { trips } = optimize(base({ wishlist: wish("paris", "dublin"), highFor, weights: { price: 0, weather: 100 } }));
    expect(pairs(trips)).toContain("w1:paris");
  });

  it("finds the best overall plan, not the greedy one", () => {
    // Rome scores best in w4, but Lisbon needs w4 far more than Rome does.
    const fareFor: OptimizeInput["fareFor"] = (c, w) => {
      if (c.id === "rome") return w.id === "w4" ? 60 : 70;
      if (c.id === "lisbon") return w.id === "w4" ? 40 : 290;
      return 80;
    };
    const { trips } = optimize(base({ wishlist: wish("rome", "lisbon"), fareFor, weights: { price: 100, weather: 0 } }));
    expect(pairs(trips)).toEqual(["w2:rome", "w4:lisbon"]);
  });

  it("leaves locked, planned and booked trips where they are and plans around them", () => {
    const trips = [
      trip("w4", "paris", { locked: true }),
      trip("w2", "dublin", { status: "booked" }),
      trip("w1", "rome"), // an unlocked idea in a window Rome cannot use
    ];
    const result = optimize(base({ trips }));
    expect(pairs(result.trips)).toContain("w4:paris");
    expect(pairs(result.trips)).toContain("w2:dublin");
    expect(result.trips.find((t) => t.windowId === "w2")?.status).toBe("booked");
    // Both long windows are taken, so the far cities cannot be placed.
    expect(result.unplaced.sort()).toEqual(["lisbon", "rome"]);
  });

  it("honors a pin and locks it", () => {
    const wishlist = wish("paris", "dublin", "rome");
    wishlist[0].pin = { windowId: "w4", reason: "Visiting a friend" };
    const { trips } = optimize(base({ wishlist }));
    const paris = trips.find((t) => t.cityId === "paris")!;
    expect(paris.windowId).toBe("w4");
    expect(paris.locked).toBe(true);
    expect(trips.find((t) => t.cityId === "rome")?.windowId).toBe("w2");
  });

  it("keeps skipped windows open", () => {
    const { trips } = optimize(base({ skipped: ["w4"] }));
    expect(trips.some((t) => t.windowId === "w4")).toBe(false);
  });

  it("does not touch windows that have already passed", () => {
    const trips = [trip("w1", "dublin")];
    const result = optimize(base({ trips, today: "2027-02-01" }));
    expect(pairs(result.trips)).toContain("w1:dublin");
    expect(result.trips.filter((t) => t.cityId === "dublin")).toHaveLength(1);
  });

  it("keeps planning already done when a city stays in its window", () => {
    const stops = [{ day: 1, order: 0, placeId: "p1" }];
    const first = optimize(base({ wishlist: wish("paris") }));
    const withStops = first.trips.map((t) => ({ ...t, stops }));
    const again = optimize(base({ wishlist: wish("paris"), trips: withStops }));
    expect(again.trips[0].stops).toEqual(stops);
  });

  it("reports a score breakdown for every trip", () => {
    const { trips, parts } = optimize(base({ trips: [trip("w2", "dublin", { status: "planned" })] }));
    for (const t of trips) {
      expect(parts[t.windowId]).toBeDefined();
      expect(parts[t.windowId].total).toBeGreaterThan(0);
    }
  });

  it("returns nothing to place when the wishlist or the windows are empty", () => {
    expect(optimize(base({ wishlist: [] })).trips).toEqual([]);
    expect(optimize(base({ windows: [] })).unplaced).toEqual(["rome", "paris", "lisbon", "dublin"]);
  });
});

describe("optimize with a ranked, tiered wishlist", () => {
  const one = [win("w1", "2027-01-22", "2027-01-24")];

  it("gives a scarce window to the Must over a cheaper Maybe", () => {
    const wishlist: WishlistItem[] = [
      { cityId: "paris", rank: 1, tier: "must" },
      { cityId: "dublin", rank: 2, tier: "maybe" },
    ];
    const fareFor: OptimizeInput["fareFor"] = (c) => (c.id === "dublin" ? 20 : 140);
    const result = optimize(base({ windows: one, wishlist, fareFor }));
    expect(pairs(result.trips)).toEqual(["w1:paris"]);
    expect(result.bench).toEqual([{ cityId: "dublin", reason: "outranked" }]);
  });

  it("lets a much better deal lower down win over a near-equal rank", () => {
    const wishlist = wish("paris", "dublin");
    const fareFor: OptimizeInput["fareFor"] = (c) => (c.id === "dublin" ? 15 : 290);
    const result = optimize(base({ windows: one, wishlist, fareFor, weights: { price: 100, weather: 0 } }));
    expect(pairs(result.trips)).toEqual(["w1:dublin"]);
  });

  it("takes any number of cities and benches the rest in rank order", () => {
    const many: Record<string, City> = {};
    for (let i = 0; i < 60; i++) many[`c${i}`] = city(`c${i}`, 48 + (i % 6), 2 + (i % 9));
    const wishlist = Object.keys(many).map((cityId, i): WishlistItem => ({ cityId, rank: i + 1, tier: i < 5 ? "must" : "want" }));
    const result = optimize(base({ cities: many, wishlist }));
    expect(result.trips).toHaveLength(4);
    expect(result.bench).toHaveLength(56);
    // With equal fares and weather, the four windows go to the top of the list.
    expect(result.trips.map((t) => t.cityId).sort()).toEqual(["c0", "c1", "c2", "c3"]);
    expect(result.bench[0].cityId).toBe("c4");
  });

  it("says why a city is on the bench", () => {
    const short = [win("w1", "2027-01-22", "2027-01-24"), win("w3", "2027-02-19", "2027-02-21")];
    const result = optimize(base({ windows: short, wishlist: wish("rome", "paris", "dublin", "lisbon") }));
    const reason = Object.fromEntries(result.bench.map((b) => [b.cityId, b]));
    expect(reason.rome).toEqual({ cityId: "rome", reason: "too-short", needs: 4 });
    expect(reason.lisbon.reason).toBe("too-short");
    expect(benchText(reason.rome)).toBe("Needs 4 days, and no free weekend is that long.");
    expect(optimize(base({ windows: [] })).bench.every((b) => b.reason === "no-windows")).toBe(true);
  });

  it("respects a city's minimum stay from the knowledge base", () => {
    const slow = { ...cities, paris: { ...cities.paris, minStay: 4 } };
    const result = optimize(base({ cities: slow, wishlist: wish("paris") }));
    expect(["w2", "w4"]).toContain(result.trips[0].windowId);
    expect(daysNeeded(london, slow.paris)).toBe(4);
    const none = optimize(base({ cities: slow, wishlist: wish("paris"), windows: one }));
    expect(none.bench).toEqual([{ cityId: "paris", reason: "too-short", needs: 4 }]);
  });

  it("uses weather comfort when it is given", () => {
    const weatherFor: OptimizeInput["weatherFor"] = (c, w) => (c.id === "paris" && w.id === "w3" ? 1 : 0.1);
    const { trips, parts } = optimize(base({ wishlist: wish("paris"), weatherFor, weights: { price: 0, weather: 100 } }));
    expect(pairs(trips)).toEqual(["w3:paris"]);
    expect(parts.w3.weather).toBe(1);
    expect(parts.w3.total).toBeCloseTo(parts.w3.feature * parts.w3.rank, 10);
  });
});
