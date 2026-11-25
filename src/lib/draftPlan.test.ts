import { describe, expect, it } from "vitest";
import { distanceKm, draftPlan, isFar, minDaysFor } from "./draftPlan";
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
  paris: city("paris", 48.8566, 2.3522),
  dublin: city("dublin", 53.3498, -6.2603),
  rome: city("rome", 41.9028, 12.4964),
  lisbon: city("lisbon", 38.7223, -9.1393),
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

  it("treats Rome and Lisbon as far from London, Paris and Dublin as near", () => {
    expect(isFar(london, cities.rome)).toBe(true);
    expect(isFar(london, cities.lisbon)).toBe(true);
    expect(isFar(london, cities.paris)).toBe(false);
    expect(minDaysFor(london, cities.rome)).toBe(4);
    expect(minDaysFor(london, cities.dublin)).toBe(2);
  });
});

describe("draftPlan", () => {
  const pairs = (trips: { windowId: string; cityId: string }[]) => trips.map((t) => `${t.windowId}:${t.cityId}`);

  it("gives far cities the long windows and fills the rest in rank order", () => {
    const plan = draftPlan(windows, wish("rome", "paris", "lisbon", "dublin"), cities, london);
    expect(pairs(plan)).toEqual(["w1:paris", "w2:rome", "w3:dublin", "w4:lisbon"]);
    expect(plan.every((t) => t.status === "idea")).toBe(true);
  });

  it("honours a pinned window first", () => {
    const list = wish("paris", "dublin");
    list[1].pin = { windowId: "w1", reason: "Visiting Maya" };
    expect(pairs(draftPlan(windows, list, cities, london))).toEqual(["w1:dublin", "w2:paris"]);
  });

  it("leaves out a city that fits no window", () => {
    const short = [win("w1", "2027-01-23", "2027-01-24"), win("w3", "2027-02-19", "2027-02-21")];
    expect(pairs(draftPlan(short, wish("rome", "paris"), cities, london))).toEqual(["w1:paris"]);
  });

  it("stops placing cities once the windows run out", () => {
    const one = [win("w2", "2027-02-05", "2027-02-08")];
    expect(pairs(draftPlan(one, wish("rome", "lisbon", "paris"), cities, london))).toEqual(["w2:rome"]);
  });

  it("keeps trips you already have and plans around them", () => {
    const existing = [{ id: "x", windowId: "w2", cityId: "paris", status: "booked" as const }];
    const plan = draftPlan(windows, wish("rome", "paris", "dublin"), cities, london, existing);
    expect(pairs(plan)).toEqual(["w1:dublin", "w2:paris", "w4:rome"]);
    expect(plan.find((t) => t.windowId === "w2")?.status).toBe("booked");
  });

  it("drops existing trips whose window is gone and ignores unknown cities", () => {
    const existing = [{ id: "x", windowId: "gone", cityId: "paris", status: "planned" as const }];
    const plan = draftPlan(windows, wish("atlantis", "paris"), cities, london, existing);
    expect(pairs(plan)).toEqual(["w1:paris"]);
  });
});
