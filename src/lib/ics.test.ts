import { describe, expect, it } from "vitest";
import { CITIES } from "@/data/cities";
import { itineraryToIcs } from "./ics";
import type { Place } from "./model";
import { buildSchedule } from "./schedule";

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

describe("itineraryToIcs", () => {
  const florence = CITIES.florence;
  const places = [
    place("Duomo, Florence", 43.7731, 11.256, 90, { why: "Brunelleschi's dome; climb it" }),
    place("Piazzale Michelangelo", 43.7629, 11.265, 45, { category: "view" }),
  ];
  const schedule = buildSchedule({
    start: "2027-03-26",
    days: 3,
    places,
    stops: [{ day: 2, order: 0, placeId: "Duomo, Florence" }],
    base: { lat: 43.7705, lon: 11.2495, name: "Santa Maria Novella" },
    tz: florence.tz,
    arrive: "10:30",
  });
  const ics = itineraryToIcs(schedule, florence, "trip1", new Date("2027-01-01T00:00:00Z"));

  it("is a well-formed calendar with CRLF lines no longer than 75 octets", () => {
    expect(ics.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n")).toBe(true);
    expect(ics.trimEnd().endsWith("END:VCALENDAR")).toBe(true);
    for (const line of ics.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(ics.match(/BEGIN:VEVENT/g)?.length).toBe(ics.match(/END:VEVENT/g)?.length);
  });

  it("writes local times as UTC, escapes text and keeps coordinates", () => {
    // Landing at 10:30 in Florence on 26 March (winter time, UTC+1).
    expect(ics).toContain("DTSTART:20270326T093000Z");
    expect(ics).toContain("SUMMARY:Duomo\\, Florence");
    expect(ics).toContain("GEO:43.77310;11.25600");
    expect(ics).toMatch(/SUMMARY:Sunset from Piazzale Michelangelo/);
  });

  it("follows the clocks forward on 28 March", () => {
    // Day 3 is after the change to summer time (UTC+2): a 17:00 flight is 15:00 UTC.
    expect(ics).toContain("DTSTART:20270328T150000Z");
  });
});
