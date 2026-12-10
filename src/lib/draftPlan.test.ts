import { describe, expect, it } from "vitest";
import { bundleDays, distanceKm, draftPlan, isFar, minDaysFor } from "./draftPlan";
import type { City, TravelWindow, WishlistItem } from "./model";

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
  paris: { ...city("paris", 48.8566, 2.3522), minStay: 3 },
  dublin: { ...city("dublin", 53.3498, -6.2603), minStay: 2 },
  rome: { ...city("rome", 41.9028, 12.4964), minStay: 2 },
  lisbon: { ...city("lisbon", 38.7223, -9.1393), minStay: 2 },
  tokyo: { ...city("tokyo", 35.6762, 139.6503), minStay: 2 },
  bath: city("bath", 51.3811, -2.359),
};

const win = (id: string, start: string, end: string): TravelWindow => ({ id, start, end, type: "weekend", source: "user" });
const windows = [
  win("w1", "2027-01-23", "2027-01-24"), // 2 days
  win("w2", "2027-02-05", "2027-02-08"), // 4 days
  win("w3", "2027-02-19", "2027-02-21"), // 3 days
  win("w4", "2027-03-11", "2027-03-15"), // 5 days
];
const wish = (...ids: string[]): WishlistItem[] => ids.map((cityId, i) => ({ cityId, rank: i + 1 }));

describe("distance", () => {
  it("matches known distances", () => {
    expect(distanceKm(london, cities.paris)).toBeGreaterThan(335);
    expect(distanceKm(london, cities.paris)).toBeLessThan(350);
    expect(distanceKm(london, london)).toBe(0);
  });

  it("only counts long-haul trips as far", () => {
    expect(isFar(london, cities.tokyo)).toBe(true);
    expect(isFar(london, cities.rome)).toBe(false);
    expect(isFar(london, cities.lisbon)).toBe(false);
  });

  it("gives each city its own days, plus two for a long-haul trip", () => {
    expect(minDaysFor(london, cities.paris)).toBe(3);
    expect(minDaysFor(london, cities.rome)).toBe(2);
    expect(minDaysFor(london, cities.bath)).toBe(1);
    expect(minDaysFor(london, cities.tokyo)).toBe(4);
    expect(bundleDays(london, [cities.paris, cities.bath])).toBe(4);
    expect(bundleDays(london, [cities.tokyo])).toBe(4);
  });
});

describe("draftPlan", () => {
  const pairs = (trips: { windowId: string; cityId: string }[]) => trips.map((t) => `${t.windowId}:${t.cityId}`);

  it("gives each city the first window long enough for it, in rank order", () => {
    const plan = draftPlan(windows, wish("tokyo", "paris", "rome", "dublin"), cities, london);
    expect(pairs(plan)).toEqual(["w1:rome", "w2:tokyo", "w3:paris", "w4:dublin"]);
    expect(plan.every((t) => t.status === "idea")).toBe(true);
  });

  it("honours a pinned window first", () => {
    const list = wish("paris", "dublin");
    list[1].pin = { windowId: "w1", reason: "Visiting Maya" };
    expect(pairs(draftPlan(windows, list, cities, london))).toEqual(["w1:dublin", "w2:paris"]);
  });

  it("leaves out a city that fits no window", () => {
    const short = [win("w1", "2027-01-23", "2027-01-24"), win("w3", "2027-02-19", "2027-02-21")];
    expect(pairs(draftPlan(short, wish("tokyo", "paris"), cities, london))).toEqual(["w3:paris"]);
  });

  it("stops placing cities once the windows run out", () => {
    const one = [win("w2", "2027-02-05", "2027-02-08")];
    expect(pairs(draftPlan(one, wish("tokyo", "lisbon", "paris"), cities, london))).toEqual(["w2:tokyo"]);
  });

  it("keeps trips you already have and plans around them", () => {
    const existing = [{ id: "x", windowId: "w2", cityId: "paris", status: "booked" as const }];
    const plan = draftPlan(windows, wish("tokyo", "paris", "dublin"), cities, london, existing);
    expect(pairs(plan)).toEqual(["w1:dublin", "w2:paris", "w4:tokyo"]);
    expect(plan.find((t) => t.windowId === "w2")?.status).toBe("booked");
  });

  it("drops existing trips whose window is gone and ignores unknown cities", () => {
    const existing = [{ id: "x", windowId: "gone", cityId: "paris", status: "planned" as const }];
    const plan = draftPlan(windows, wish("atlantis", "paris"), cities, london, existing);
    expect(pairs(plan)).toEqual(["w2:paris"]);
  });
});
