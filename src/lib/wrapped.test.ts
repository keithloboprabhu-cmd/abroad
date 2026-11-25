import { describe, expect, it } from "vitest";
import type { City, Friend, TravelWindow, Trip } from "./model";
import { homeStats, wrappedStats, wrappedText } from "./wrapped";

const city = (id: string, name: string, country: string, lat: number, lon: number): City => ({
  id,
  name,
  country,
  lat,
  lon,
  accent: "sky",
  tz: "UTC",
  code: id.slice(0, 3).toUpperCase(),
  airports: [],
  costLevel: 2,
  highs: Array(12).fill(15),
});

const london = city("london", "London", "United Kingdom", 51.5074, -0.1278);
const cities = {
  london,
  edinburgh: city("edinburgh", "Edinburgh", "United Kingdom", 55.9533, -3.1883),
  dublin: city("dublin", "Dublin", "Ireland", 53.3498, -6.2603),
  rome: city("rome", "Rome", "Italy", 41.9028, 12.4964),
  florence: city("florence", "Florence", "Italy", 43.7696, 11.2558),
};

const win = (id: string, start: string, end: string): TravelWindow => ({ id, start, end, type: "weekend", source: "user" });
const windows = [
  win("w1", "2027-01-22", "2027-01-24"),
  win("w2", "2027-02-05", "2027-02-07"),
  win("w3", "2027-03-12", "2027-03-15"),
  win("w4", "2027-04-09", "2027-04-12"),
];
const trip = (windowId: string, cityId: string, status: Trip["status"]): Trip => ({ id: windowId, windowId, cityId, status });

describe("home stats", () => {
  const trips = [trip("w1", "edinburgh", "done"), trip("w2", "dublin", "booked"), trip("w3", "rome", "idea")];

  it("counts down to the next committed trip", () => {
    const s = homeStats(london, windows, trips, cities, "2027-02-01");
    expect(s.next).toMatchObject({ days: 4, city: { id: "dublin" } });
  });

  it("falls back to the next idea when nothing is committed", () => {
    const s = homeStats(london, windows, [trip("w3", "rome", "idea")], cities, "2027-02-01");
    expect(s.next?.city.id).toBe("rome");
    expect(s.next?.days).toBe(39);
  });

  it("says zero days for a trip under way, and skips finished ones", () => {
    expect(homeStats(london, windows, trips, cities, "2027-02-06").next).toMatchObject({ days: 0, city: { id: "dublin" } });
    expect(homeStats(london, windows, [trip("w1", "edinburgh", "done")], cities, "2027-01-23").next).toBeNull();
  });

  it("counts free windows ahead and countries beyond home", () => {
    const s = homeStats(london, windows, trips, cities, "2027-02-01");
    expect(s.windowsLeft).toBe(2); // w3 is only an idea, w4 is open
    expect(s.countries).toEqual([]); // Edinburgh is in the country you live in
    expect(s.citiesDone).toBe(1);
    const later = homeStats(london, windows, [...trips, trip("w4", "rome", "done")].filter((t) => t.windowId !== "w3"), cities, "2027-04-20");
    expect(later.countries).toEqual(["Italy"]);
  });
});

describe("wrapped", () => {
  const base = {
    home: london,
    cities,
    windows,
    fareFor: (c: City) => ({ edinburgh: 48, dublin: 38, rome: 89, florence: 95 })[c.id] ?? null,
    spentByWindow: { w1: 210, w3: 430 },
    friends: [] as Friend[],
    presences: [],
  };

  it("adds up trips, distance, days and spend", () => {
    const s = wrappedStats({ ...base, trips: [trip("w3", "rome", "done"), trip("w1", "edinburgh", "done")] });
    expect(s.trips).toBe(2);
    expect(s.cityIds).toEqual(["edinburgh", "rome"]); // in the order you went
    expect(s.countries).toEqual(["United Kingdom", "Italy"]);
    expect(s.daysAway).toBe(7);
    expect(s.spent).toBe(640);
    expect(s.km).toBeGreaterThan(3800);
    expect(s.km).toBeLessThan(4100);
  });

  it("finds the farthest, cheapest and longest", () => {
    const s = wrappedStats({ ...base, trips: [trip("w1", "edinburgh", "done"), trip("w2", "dublin", "done"), trip("w3", "rome", "done")] });
    expect(s.farthest?.cityId).toBe("rome");
    expect(s.cheapest).toEqual({ cityId: "dublin", fare: 38 });
    expect(s.longest).toEqual({ cityId: "rome", days: 4 });
  });

  it("counts a country once however many cities you saw there", () => {
    const s = wrappedStats({ ...base, trips: [trip("w3", "rome", "done"), trip("w4", "florence", "done")] });
    expect(s.countries).toEqual(["United Kingdom", "Italy"]);
    expect(s.cityIds).toHaveLength(2);
  });

  it("lists friends who were there too", () => {
    const sam: Friend = { id: "sam", name: "Sam", programCityId: "rome", canHost: true };
    const s = wrappedStats({ ...base, friends: [sam], trips: [trip("w3", "rome", "done"), trip("w1", "edinburgh", "done")] });
    expect(s.friendsMet).toEqual([{ name: "Sam", cityId: "rome" }]);
  });

  it("handles a semester with no trips yet", () => {
    const s = wrappedStats({ ...base, trips: [] });
    expect(s).toMatchObject({ trips: 0, km: 0, farthest: null, cheapest: null, countries: ["United Kingdom"] });
    expect(wrappedText(london, cities, s)).toContain("just getting started");
  });

  it("writes a sentence to share", () => {
    const s = wrappedStats({ ...base, trips: [trip("w1", "edinburgh", "done"), trip("w3", "rome", "done")] });
    const text = wrappedText(london, cities, s);
    expect(text).toMatch(/^My semester in London: 2 trips, 2 countries, [\d,]+ km\. Edinburgh and Rome\. Planned with Abroad!$/);
  });
});
