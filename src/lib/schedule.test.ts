import { describe, expect, it } from "vitest";
import type { Place } from "./model";
import { planDays, shortPath } from "./route";
import { buildSchedule, fillGaps, problemsOf, type Block } from "./schedule";

const place = (id: string, lat: number, lon: number, minutes: number, extra: Partial<Place> = {}): Place => ({
  id,
  cityId: "florence",
  name: id,
  category: "sight",
  lat,
  lon,
  minutes,
  source: "test",
  link: "",
  ...extra,
});

// Real Florence spots, so distances are believable. 2026-12-07 is a Monday.
const accademia = place("Accademia", 43.7768, 11.2589, 90, { category: "museum", hours: "Tu-Su 08:15-18:50; Mo off" });
const duomo = place("Duomo", 43.7731, 11.256, 90);
const uffizi = place("Uffizi", 43.7678, 11.2553, 150, { category: "museum", hours: "Tu-Su 08:15-18:30; Mo off" });
const pitti = place("Pitti", 43.765, 11.25, 120, { category: "museum" });
const michelangelo = place("Piazzale Michelangelo", 43.7629, 11.265, 45, { category: "view" });
const mercato = place("Mercato Centrale", 43.7764, 11.2531, 60, { category: "market" });
const trattoria = place("Trattoria", 43.7672, 11.2499, 60, { category: "food" });
const base = { lat: 43.7705, lon: 11.2495, name: "Santa Maria Novella" };

const kinds = (blocks: Block[]) => blocks.map((b) => b.kind);
const visits = (blocks: Block[]) => blocks.flatMap((b) => (b.kind === "visit" ? [b] : []));

describe("shortPath", () => {
  it("visits every point once and beats the order given", () => {
    const pts = [uffizi, accademia, pitti, duomo, michelangelo];
    const path = shortPath(pts, base, true);
    expect(new Set(path.map((p) => p.id)).size).toBe(5);
    // Accademia and the Duomo are neighbours; a good loop keeps them together.
    const i = path.indexOf(accademia);
    expect([path[i - 1], path[i + 1]]).toContain(duomo);
  });
});

describe("planDays", () => {
  it("keeps every place you picked, even when the days are full", () => {
    const picks = [accademia, duomo, uffizi, pitti, michelangelo, mercato];
    const stops = planDays(picks, 2, { base });
    expect(stops).toHaveLength(6);
    expect(new Set(stops.map((s) => s.day))).toEqual(new Set([1, 2]));
  });

  it("moves a museum off the day it is closed", () => {
    // Day 1 is a Monday; both museums close on Mondays.
    const stops = planDays([accademia, uffizi, duomo, pitti], 3, { base, start: "2026-12-07" });
    const dayOf = Object.fromEntries(stops.map((s) => [s.placeId, s.day]));
    expect(dayOf.Accademia).not.toBe(1);
    expect(dayOf.Uffizi).not.toBe(1);
  });
});

describe("buildSchedule", () => {
  const stops = [
    { day: 1, order: 0, placeId: "Duomo" },
    { day: 2, order: 0, placeId: "Accademia" },
    { day: 2, order: 1, placeId: "Mercato Centrale" },
    { day: 2, order: 2, placeId: "Uffizi" },
    { day: 2, order: 3, placeId: "Piazzale Michelangelo" },
    { day: 3, order: 0, placeId: "Pitti" },
  ];
  const input = {
    start: "2026-12-08", // a Tuesday
    days: 3,
    stops,
    places: [accademia, duomo, uffizi, pitti, michelangelo, mercato, trattoria],
    base,
    transfer: { minutes: 20, label: "T2 tram from the airport" },
  };

  it("starts day 1 with the arrival, the ride in and dropping bags", () => {
    const [d1] = buildSchedule(input);
    expect(kinds(d1.blocks).slice(0, 3)).toEqual(["arrive", "travel", "settle"]);
    expect(d1.blocks[0]).toMatchObject({ start: 11 * 60, assumed: true });
    expect(d1.blocks[1]).toMatchObject({ mode: "transfer", end: 11 * 60 + 20 });
  });

  it("runs a full day in order, with lunch at the market and dinner after", () => {
    const d2 = buildSchedule(input)[1];
    expect(visits(d2.blocks).map((v) => v.place.id)).toEqual(["Accademia", "Mercato Centrale", "Uffizi", "Piazzale Michelangelo"]);
    expect(d2.blocks[0]).toMatchObject({ kind: "travel", start: 9 * 60 });
    // The market stop ends near midday, so it is lunch; no separate lunch block.
    expect(visits(d2.blocks).find((v) => v.place.id === "Mercato Centrale")?.note).toBe("Have lunch here.");
    expect(d2.blocks.some((b) => b.kind === "meal" && b.meal === "lunch")).toBe(false);
    const dinner = d2.blocks.find((b) => b.kind === "meal" && b.meal === "dinner")!;
    expect(dinner.start).toBeGreaterThanOrEqual(19 * 60 + 30);
    expect(d2.blocks.at(-1)?.kind).toBe("home");
    // Times only move forward.
    for (let i = 1; i < d2.blocks.length; i++) expect(d2.blocks[i].start).toBeGreaterThanOrEqual(d2.blocks[i - 1].start);
  });

  it("ends the last day at the airport in time for the flight", () => {
    const d3 = buildSchedule({ ...input, leave: "16:00" })[2];
    expect(d3.blocks.at(-1)).toMatchObject({ kind: "depart", start: 16 * 60, assumed: false });
    const toAirport = d3.blocks.at(-2)!;
    expect(toAirport).toMatchObject({ kind: "travel", mode: "transfer" });
    expect(toAirport.end).toBeLessThanOrEqual(16 * 60 - 90);
  });

  it("flags a museum planned on its closing day", () => {
    const monday = buildSchedule({ ...input, start: "2026-12-07" });
    const accademiaVisit = visits(monday[1].blocks).find((v) => v.place.id === "Accademia");
    expect(accademiaVisit?.problem).toBeUndefined(); // day 2 is a Tuesday
    const closed = buildSchedule({ ...input, start: "2026-12-06", stops: [{ day: 2, order: 0, placeId: "Uffizi" }], days: 2 });
    expect(visits(closed[1].blocks)[0]).toMatchObject({ problem: "closed" });
    expect(problemsOf(closed)[0].text).toMatch(/Closed on Mondays/);
  });

  it("waits for a place to open, and keeps a booked slot", () => {
    const early = buildSchedule({ ...input, pace: "packed", stops: [{ day: 2, order: 0, placeId: "Uffizi" }] })[1];
    // Packed starts 08:30; the Uffizi opens 08:15, so no wait. Book it at 11:00 instead.
    const booked = buildSchedule({ ...input, stops: [{ day: 2, order: 0, placeId: "Uffizi", at: "11:00" }] })[1];
    expect(visits(booked.blocks)[0].start).toBe(11 * 60);
    expect(booked.blocks.some((b) => b.kind === "free")).toBe(true);
    expect(visits(early.blocks)[0].start).toBeLessThan(9 * 60);
  });

  it("has lunch before a long museum visit that would run through midday", () => {
    const d = buildSchedule({ ...input, stops: [{ day: 2, order: 0, placeId: "Duomo" }, { day: 2, order: 1, placeId: "Pitti" }, { day: 2, order: 2, placeId: "Uffizi" }] })[1];
    const order = d.blocks.filter((b) => b.kind === "visit" || b.kind === "meal").map((b) => (b.kind === "visit" ? b.place.id : b.kind === "meal" ? b.meal : ""));
    expect(order.indexOf("lunch")).toBeLessThan(order.indexOf("Uffizi"));
    const lunch = d.blocks.find((b) => b.kind === "meal" && b.meal === "lunch")!;
    expect(lunch.start).toBeGreaterThanOrEqual(11 * 60 + 30);
    expect(lunch.start).toBeLessThanOrEqual(14 * 60);
  });

  it("adds an evening out when asked", () => {
    const area = place("Santo Spirito", 43.7665, 11.2475, 120, { category: "area" });
    const d2 = buildSchedule({ ...input, evenings: true, nightArea: area })[1];
    expect(d2.blocks.some((b) => b.kind === "evening")).toBe(true);
  });
});

describe("insertStop", () => {
  it("adds a place to the day that passes closest and re-orders that day", async () => {
    const { insertStop } = await import("./route");
    const all = new Map([accademia, duomo, pitti, michelangelo, mercato].map((p) => [p.id, p]));
    const stops = [
      { day: 1, order: 0, placeId: "Accademia" },
      { day: 1, order: 1, placeId: "Duomo" },
      { day: 2, order: 0, placeId: "Pitti" },
      { day: 2, order: 1, placeId: "Piazzale Michelangelo" },
    ];
    // The market is next to the Accademia, so it joins day 1.
    const next = insertStop(stops, mercato, all, 2, base);
    expect(next.find((s) => s.placeId === "Mercato Centrale")?.day).toBe(1);
    expect(next.filter((s) => s.day === 1).map((s) => s.order).sort()).toEqual([0, 1, 2]);
  });
});

describe("filling the day", () => {
  const all = [accademia, duomo, uffizi, pitti, michelangelo, mercato, trattoria];
  // 2026-12-08 is a Tuesday; day 2 is the Wednesday.
  const input = { start: "2026-12-08", days: 3, places: all, base, tz: "Europe/Rome" };

  it("offers places that fit a long gap, and none you already planned", () => {
    const [, day2] = buildSchedule({ ...input, stops: [{ day: 2, order: 0, placeId: "Duomo" }] });
    const gap = day2.blocks.find((b) => b.kind === "free" && b.suggestions);
    expect(gap?.kind).toBe("free");
    if (gap?.kind !== "free") return;
    const offered = gap.suggestions!.map((s) => s.place.id);
    expect(offered.length).toBeGreaterThan(0);
    expect(offered).not.toContain("Duomo");
    expect(offered).not.toContain("Trattoria");
    // Each fits: there and back inside the gap.
    for (const s of gap.suggestions!) expect(s.minutes + s.stay).toBeLessThanOrEqual(gap.end - gap.start);
  });

  it("times a viewpoint for sunset and puts dinner after it", () => {
    const [, day2] = buildSchedule({ ...input, stops: [{ day: 2, order: 0, placeId: "Duomo" }] });
    expect(day2.sunset).toBeGreaterThan(16 * 60 + 30);
    expect(day2.sunset).toBeLessThan(17 * 60);
    const sunset = day2.blocks.find((b) => b.kind === "sunset");
    expect(sunset?.kind === "sunset" && sunset.place.id).toBe("Piazzale Michelangelo");
    const k = kinds(day2.blocks);
    expect(k.indexOf("sunset")).toBeLessThan(k.lastIndexOf("meal"));
  });

  it("puts a late summer sunset after dinner", () => {
    // Sunset in Florence on 21 June is near 20:55.
    const [, day2] = buildSchedule({ ...input, start: "2027-06-20", stops: [{ day: 2, order: 0, placeId: "Duomo" }] });
    expect(day2.sunset).toBeGreaterThan(20 * 60 + 40);
    expect(day2.blocks.some((b) => b.kind === "sunset")).toBe(true);
  });

  it("fills the gaps until the days are full", () => {
    const stops = fillGaps({ ...input, stops: [{ day: 2, order: 0, placeId: "Duomo" }] });
    expect(stops.length).toBeGreaterThan(2);
    expect(new Set(stops.map((s) => s.placeId)).size).toBe(stops.length);
    const days = buildSchedule({ ...input, stops });
    const longGaps = days.flatMap((d) => d.blocks).filter((b) => b.kind === "free" && b.suggestions?.length && b.end - b.start >= 75);
    expect(longGaps).toHaveLength(0);
    // Nothing added breaks the plan.
    expect(problemsOf(days).filter((p) => /Closed|Closes/.test(p.text))).toHaveLength(0);
  });

  it("offers a museum when an outdoor stop meets rain", () => {
    const [, day2] = buildSchedule({ ...input, stops: [{ day: 2, order: 0, placeId: "Piazzale Michelangelo" }] });
    const view = visits(day2.blocks)[0];
    expect(view.rainSwap?.place.category).toBe("museum");
  });

  it("spends a day trip out of town and leaves planned stops out with a warning", () => {
    const trip = { day: 2, name: "Siena", minutes: 75, mode: "Bus", why: "Gothic hill town" };
    const [, day2] = buildSchedule({ ...input, stops: [{ day: 2, order: 0, placeId: "Duomo" }], dayTrips: [trip] });
    expect(kinds(day2.blocks).slice(0, 3)).toEqual(["travel", "daytrip", "travel"]);
    const there = day2.blocks[1];
    expect(there.end - there.start).toBeGreaterThanOrEqual(240);
    expect(visits(day2.blocks)).toHaveLength(0);
    expect(day2.warnings.join(" ")).toMatch(/left out/);
    expect(day2.blocks.some((b) => b.kind === "meal" && b.meal === "dinner")).toBe(true);
  });

  it("plans around day-trip days", () => {
    const stops = planDays([accademia, duomo, uffizi, pitti, mercato], 3, { base, skipDays: [2] });
    expect(stops.every((s) => s.day !== 2)).toBe(true);
    expect(stops).toHaveLength(5);
  });
});
