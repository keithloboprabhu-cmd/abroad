/**
 * The app's data model. These shapes mirror the Postgres tables in
 * supabase/migrations so the local store and the database stay interchangeable.
 */
import type { AccentName } from "@/design/tokens";

/** A calendar day as "YYYY-MM-DD". Trips are about days, not instants, so no time zones here. */
export type ISODate = string;

export interface City {
  id: string;
  name: string;
  country: string;
  lat: number;
  lon: number;
  accent: AccentName;
  /** IANA time zone, for the home clock. */
  tz: string;
  /** Main airport codes. */
  airports: string[];
  /** Average daily high in °C for each month, January first. */
  highs: number[];
}

export interface Semester {
  cityId: string;
  university: string;
  housingAddress: string;
  start: ISODate;
  end: ISODate;
  /** Airports back home, e.g. ["JFK", "EWR"]. */
  homeAirports: string[];
}

/** A recurring class. Weekdays use 0 = Monday through 6 = Sunday. */
export interface ClassMeeting {
  id: string;
  name: string;
  weekdays: number[];
  /** "HH:MM", 24-hour. */
  startTime: string;
  endTime: string;
}

export type EventKind = "exam" | "excursion" | "break";

/** Something on fixed dates: an exam, a program excursion, or a break. */
export interface DatedEvent {
  id: string;
  kind: EventKind;
  name: string;
  start: ISODate;
  end: ISODate;
}

export type WindowType = "weekend" | "long-weekend" | "break";

/** A stretch of 2 to 5 free days you could travel in. */
export interface TravelWindow {
  id: string;
  start: ISODate;
  end: ISODate;
  type: WindowType;
  source: "user" | "suggested";
}

export interface WishlistItem {
  cityId: string;
  /** 1 = most wanted. */
  rank: number;
  /** Optional pin: a fixed window and/or the reason for it. */
  pin?: { windowId?: string; reason?: string };
}

export type TripStatus = "idea" | "planned" | "booked" | "done";

export interface Trip {
  id: string;
  windowId: string;
  cityId: string;
  status: TripStatus;
}
