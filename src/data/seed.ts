/**
 * Seeded "Spring in London" semester for the prototype and the public demo.
 * Fares and temperatures here are sample values, not live data.
 */
import type { AccentName } from "@/design/tokens";

export type TripStatus = "idea" | "planned" | "booked" | "done";

export type LabelSide = "left" | "right" | "top" | "bottom";

export interface City {
  id: string;
  name: string;
  country: string;
  lat: number;
  lon: number;
  accent: AccentName;
  /** Where the map label sits relative to the pin, to keep neighbours apart. */
  labelSide: LabelSide;
  /** Typical return fare from London in EUR (sample). */
  baseFare: number;
  /** Average daily high in °C for Jan, Feb, Mar, Apr. */
  highs: [number, number, number, number];
  /** Needs a 4–5 day window to be worth the travel time. */
  far: boolean;
}

export const home: City = {
  id: "london",
  name: "London",
  country: "United Kingdom",
  lat: 51.5074,
  lon: -0.1278,
  accent: "coral",
  labelSide: "left",
  baseFare: 0,
  highs: [8, 9, 12, 15],
  far: false,
};

export const homeTimeZone = "Europe/London";

export const cities: Record<string, City> = {
  edinburgh: {
    id: "edinburgh",
    name: "Edinburgh",
    country: "United Kingdom",
    lat: 55.9533,
    lon: -3.1883,
    accent: "lilac",
    labelSide: "right",
    baseFare: 42,
    highs: [7, 7, 9, 12],
    far: false,
  },
  dublin: {
    id: "dublin",
    name: "Dublin",
    country: "Ireland",
    lat: 53.3498,
    lon: -6.2603,
    accent: "mint",
    labelSide: "left",
    baseFare: 38,
    highs: [8, 8, 10, 12],
    far: false,
  },
  amsterdam: {
    id: "amsterdam",
    name: "Amsterdam",
    country: "Netherlands",
    lat: 52.3676,
    lon: 4.9041,
    accent: "sunflower",
    labelSide: "right",
    baseFare: 61,
    highs: [6, 7, 10, 14],
    far: false,
  },
  paris: {
    id: "paris",
    name: "Paris",
    country: "France",
    lat: 48.8566,
    lon: 2.3522,
    accent: "sky",
    labelSide: "right",
    baseFare: 55,
    highs: [7, 8, 12, 16],
    far: false,
  },
  rome: {
    id: "rome",
    name: "Rome",
    country: "Italy",
    lat: 41.9028,
    lon: 12.4964,
    accent: "coral",
    labelSide: "right",
    baseFare: 89,
    highs: [12, 13, 17, 19],
    far: true,
  },
  lisbon: {
    id: "lisbon",
    name: "Lisbon",
    country: "Portugal",
    lat: 38.7223,
    lon: -9.1393,
    accent: "mint",
    labelSide: "bottom",
    baseFare: 104,
    highs: [15, 16, 19, 20],
    far: true,
  },
  barcelona: {
    id: "barcelona",
    name: "Barcelona",
    country: "Spain",
    lat: 41.3874,
    lon: 2.1686,
    accent: "sunflower",
    labelSide: "bottom",
    baseFare: 76,
    highs: [14, 15, 17, 19],
    far: true,
  },
};

export interface TravelWindow {
  id: string;
  /** ISO dates, inclusive. */
  start: string;
  end: string;
}

export const windows: TravelWindow[] = [
  { id: "w1", start: "2027-01-22", end: "2027-01-24" },
  { id: "w2", start: "2027-02-05", end: "2027-02-07" },
  { id: "w3", start: "2027-02-19", end: "2027-02-22" },
  { id: "w4", start: "2027-03-12", end: "2027-03-15" },
  { id: "w5", start: "2027-03-26", end: "2027-03-30" },
  { id: "w6", start: "2027-04-09", end: "2027-04-12" },
  { id: "w7", start: "2027-04-16", end: "2027-04-18" },
];

export interface PlanRow {
  windowId: string;
  cityId: string;
  status: TripStatus;
}

export const initialPlan: PlanRow[] = [
  { windowId: "w1", cityId: "edinburgh", status: "done" },
  { windowId: "w2", cityId: "dublin", status: "booked" },
  { windowId: "w3", cityId: "amsterdam", status: "planned" },
  { windowId: "w4", cityId: "rome", status: "idea" },
  { windowId: "w5", cityId: "lisbon", status: "idea" },
  { windowId: "w6", cityId: "barcelona", status: "idea" },
  { windowId: "w7", cityId: "paris", status: "idea" },
];

/** When the sample fares were "fetched". Every price shows this date. */
export const faresFetchedAt = "2026-11-22";

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function parts(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return { y, m: m - 1, d };
}

export function windowDays(w: TravelWindow): number {
  const a = parts(w.start);
  const b = parts(w.end);
  return Math.round((Date.UTC(b.y, b.m, b.d) - Date.UTC(a.y, a.m, a.d)) / 86400000) + 1;
}

/** "MAR 12–15": the departure-board date format. */
export function boardDate(w: TravelWindow): string {
  const a = parts(w.start);
  const b = parts(w.end);
  return `${MONTHS[a.m]} ${String(a.d).padStart(2, "0")}–${String(b.d).padStart(2, "0")}`;
}

/** "March 12" for sentences. */
export function spokenDate(iso: string): string {
  const p = parts(iso);
  return `${MONTH_NAMES[p.m]} ${p.d}`;
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

/** Sample fare in EUR for a city on a window. Stable for a given pair. */
export function sampleFare(city: City, w: TravelWindow): number {
  return Math.round(city.baseFare * (0.84 + 0.36 * hash(`${city.id}:${w.id}`)));
}

/** Sample average high in °C for the window's month. */
export function sampleHigh(city: City, w: TravelWindow): number {
  return city.highs[Math.min(3, parts(w.start).m)];
}
