/**
 * The seeded "Spring in London" semester. Powers the public demo so visitors
 * can explore without signing up.
 */
import type { ClassMeeting, DatedEvent, Semester, TravelWindow, Trip, WishlistItem } from "@/lib/model";
import { classifyWindow } from "@/lib/windows";

export interface SemesterData {
  semester: Semester;
  classes: ClassMeeting[];
  events: DatedEvent[];
  windows: TravelWindow[];
  wishlist: WishlistItem[];
  trips: Trip[];
}

export function demoSemester(): SemesterData {
  const semester: Semester = {
    cityId: "london",
    university: "University College London",
    housingAddress: "Bloomsbury, London WC1",
    start: "2027-01-11",
    end: "2027-04-23",
    homeAirports: ["JFK", "EWR"],
  };

  const classes: ClassMeeting[] = [
    { id: "c1", name: "British Politics", weekdays: [0, 2], startTime: "10:00", endTime: "11:30" },
    { id: "c2", name: "Art in London", weekdays: [1, 3], startTime: "14:00", endTime: "16:00" },
    { id: "c3", name: "Shakespeare on Stage", weekdays: [1], startTime: "10:00", endTime: "12:00" },
  ];

  const events: DatedEvent[] = [
    { id: "e1", kind: "excursion", name: "Bath and Stonehenge", start: "2027-02-27", end: "2027-02-27" },
    { id: "e2", kind: "exam", name: "Midterms", start: "2027-03-04", end: "2027-03-05" },
    { id: "e3", kind: "break", name: "Easter break", start: "2027-03-26", end: "2027-04-02" },
    { id: "e4", kind: "exam", name: "Finals", start: "2027-04-19", end: "2027-04-23" },
  ];

  const ranges: [string, string, string][] = [
    ["w1", "2027-01-22", "2027-01-24"],
    ["w2", "2027-02-05", "2027-02-07"],
    ["w3", "2027-02-19", "2027-02-22"],
    ["w4", "2027-03-12", "2027-03-15"],
    ["w5", "2027-03-26", "2027-03-30"],
    ["w6", "2027-04-09", "2027-04-12"],
    ["w7", "2027-04-16", "2027-04-18"],
  ];
  const windows: TravelWindow[] = ranges.map(([id, start, end]) => ({
    id,
    start,
    end,
    type: classifyWindow({ start, end }, events),
    source: "user",
  }));

  const wishlist: WishlistItem[] = ["rome", "lisbon", "barcelona", "paris", "amsterdam", "dublin", "edinburgh"].map(
    (cityId, i) => ({ cityId, rank: i + 1 }),
  );

  const trips: Trip[] = [
    { id: "w1:edinburgh", windowId: "w1", cityId: "edinburgh", status: "done" },
    { id: "w2:dublin", windowId: "w2", cityId: "dublin", status: "booked" },
    { id: "w3:amsterdam", windowId: "w3", cityId: "amsterdam", status: "planned" },
    { id: "w4:rome", windowId: "w4", cityId: "rome", status: "idea" },
    { id: "w5:lisbon", windowId: "w5", cityId: "lisbon", status: "idea" },
    { id: "w6:barcelona", windowId: "w6", cityId: "barcelona", status: "idea" },
    { id: "w7:paris", windowId: "w7", cityId: "paris", status: "idea" },
  ];

  return { semester, classes, events, windows, wishlist, trips };
}
