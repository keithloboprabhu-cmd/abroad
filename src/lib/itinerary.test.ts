import { describe, expect, it } from "vitest";
import { flightLinks, stayLinks } from "./deeplinks";
import { autoItinerary, dayCapacity, dayPlans, formatMinutes, legBetween, normalizeStops } from "./itinerary";
import type { City, Place } from "./model";
import { cheapestBed, estimateTripCost } from "./tripCost";

const place = (id: string, lat: number, lon: number, minutes = 60): Place => ({
  id,
  cityId: "rome",
  name: id,
  category: "sight",
  lat,
  lon,
  minutes,
  source: "test",
  link: "",
});

// Real spots in Rome, so distances are believable.
const colosseum = place("colosseum", 41.8902, 12.4922, 120);
const pantheon = place("pantheon", 41.8986, 12.4769, 45);
const trevi = place("trevi", 41.9009, 12.4833, 30);
const vatican = place("vatican", 41.9065, 12.4536, 180);

const city = (id: string, name: string, country: string, code: string): City => ({
  id,
  name,
  country,
  lat: 0,
  lon: 0,
  accent: "sky",
  tz: "UTC",
  code,
  airports: [],
  costLevel: 2,
  highs: Array(12).fill(15),
});

describe("travel legs", () => {
  it("walks short hops and takes transit for long ones", () => {
    const near = legBetween(pantheon, trevi);
    expect(near.mode).toBe("walk");
    expect(near.minutes).toBeGreaterThan(5);
    expect(near.minutes).toBeLessThan(15);

    const far = legBetween(colosseum, vatican);
    expect(far.mode).toBe("transit");
    expect(far.minutes).toBeGreaterThan(15);
    expect(far.minutes).toBeLessThan(40);
  });

  it("formats durations", () => {
    expect(formatMinutes(45)).toBe("45 min");
    expect(formatMinutes(120)).toBe("2 h");
    expect(formatMinutes(135)).toBe("2 h 15 min");
  });
});

describe("autoItinerary", () => {
  const all = [colosseum, pantheon, trevi, vatican];

  it("uses each place once and stays within the trip's days", () => {
    const stops = autoItinerary(all, 3);
    expect(new Set(stops.map((s) => s.placeId)).size).toBe(stops.length);
    expect(stops.every((s) => s.day >= 1 && s.day <= 3)).toBe(true);
    expect(stops).toHaveLength(4);
  });

  it("keeps each day within its capacity", () => {
    const stops = autoItinerary(all, 3);
    for (const plan of dayPlans(stops, all, 3)) {
      if (plan.items.length > 1) expect(plan.minutes).toBeLessThanOrEqual(dayCapacity(plan.day, 3));
    }
  });

  it("puts neighbours on the same day", () => {
    const stops = autoItinerary(all, 4);
    const dayOf = Object.fromEntries(stops.map((s) => [s.placeId, s.day]));
    expect(dayOf.pantheon).toBe(dayOf.trevi);
  });

  it("drops what does not fit rather than cramming it in", () => {
    const many = Array.from({ length: 12 }, (_, i) => place(`p${i}`, 41.89 + i * 0.002, 12.47 + i * 0.002, 180));
    const stops = autoItinerary(many, 2);
    expect(stops.length).toBeLessThan(12);
    expect(stops.every((s) => s.day <= 2)).toBe(true);
  });

  it("handles nothing to plan", () => {
    expect(autoItinerary([], 3)).toEqual([]);
    expect(autoItinerary(all, 0)).toEqual([]);
  });
});

describe("day plans", () => {
  it("lists stops in order with the travel leg into each", () => {
    const stops = [
      { day: 1, order: 1, placeId: "trevi" },
      { day: 1, order: 0, placeId: "pantheon" },
      { day: 2, order: 0, placeId: "vatican" },
    ];
    const plans = dayPlans(stops, [pantheon, trevi, vatican], 3);
    expect(plans.map((p) => p.items.map((i) => i.place.id))).toEqual([["pantheon", "trevi"], ["vatican"], []]);
    expect(plans[0].items[0].leg).toBeNull();
    expect(plans[0].items[1].leg?.mode).toBe("walk");
    expect(plans[0].minutes).toBe(45 + 30 + plans[0].items[1].leg!.minutes);
  });

  it("renumbers stops after an edit", () => {
    const messy = [
      { day: 2, order: 5, placeId: "a" },
      { day: 1, order: 3, placeId: "b" },
      { day: 1, order: 9, placeId: "c" },
    ];
    expect(normalizeStops(messy)).toEqual([
      { day: 1, order: 0, placeId: "b" },
      { day: 1, order: 1, placeId: "c" },
      { day: 2, order: 0, placeId: "a" },
    ]);
  });
});

describe("trip cost", () => {
  it("adds flights, nights and daily spending", () => {
    const rome = city("rome", "Rome", "Italy", "ROM");
    const c = estimateTripCost(rome, 4, 89, 30);
    expect(c).toEqual({ flights: 89, stay: 90, daily: 200, tax: 0, transfers: 0, total: 379, nights: 3 });
  });

  it("assumes a typical fare when none is cached", () => {
    const rome = city("rome", "Rome", "Italy", "ROM");
    expect(estimateTripCost(rome, 2, null, 30).flights).toBe(120);
  });

  it("defaults to the cheapest bed", () => {
    const band = (hostel: number) => ({ id: "", cityId: "", name: "", note: "", hostel, privateRoom: 100 });
    expect(cheapestBed([band(34), band(26), band(32)])).toBe(26);
  });
});

describe("booking links", () => {
  const london = city("london", "London", "United Kingdom", "LON");
  const rome = city("rome", "Rome", "Italy", "ROM");

  it("fills the route and dates into each flight site", () => {
    const links = flightLinks(london, rome, "2027-03-12", "2027-03-15");
    expect(links.map((l) => l.site)).toEqual(["Aviasales", "Google Flights", "Skyscanner"]);
    expect(links[0].url).toBe("https://www.aviasales.com/search/LON1203ROM15031");
    expect(links[1].url).toContain(encodeURIComponent("from London to Rome on 2027-03-12 through 2027-03-15"));
    expect(links[2].url).toBe("https://www.skyscanner.net/transport/flights/lon/rom/270312/270315/");
  });

  it("fills the city and dates into each stay site", () => {
    const links = stayLinks(rome, "2027-03-12", "2027-03-15");
    expect(links.map((l) => l.site)).toEqual(["Hostelworld", "Booking", "Airbnb"]);
    for (const l of links) {
      expect(l.url).toContain("2027-03-12");
      expect(l.url).toContain("2027-03-15");
      expect(l.url).toContain("Rome");
      expect(() => new URL(l.url)).not.toThrow();
    }
  });
});
