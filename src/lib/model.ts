/**
 * The app's data model. These shapes mirror the Postgres tables in
 * supabase/migrations so the local store and the database stay interchangeable.
 */
import type { TouristTaxRule } from "@kb/schema";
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
  /** City code used for fares, e.g. "LON". */
  code: string;
  /** Main airport codes. */
  airports: string[];
  /** Rough cost of a day there: 1 cheap, 2 mid, 3 expensive. */
  costLevel: 1 | 2 | 3;
  /** Average daily high in °C for each month, January first. */
  highs: number[];
  /** Rainy days (1 mm or more) for each month, when climate data is in. */
  rainDays?: number[];
  /** Grouping used when browsing the catalog, e.g. "Italy" or "Asia". */
  region?: string;
  /** Other names people search by: "Firenze", "Praha". */
  aliases?: string[];
  /** Where the city's guide stands in the knowledge base. */
  kbStatus?: "stub" | "auto_researched" | "verified" | "needs_review";
  /** 1 (cheapest) to 5, from the knowledge base. */
  budgetTier?: number;
  /** Fewest days worth giving the city. */
  minStay?: number;
  /** Months 1 to 12 that are best, and ones to avoid or take care in. */
  bestMonths?: number[];
  avoidMonths?: number[];
  tags?: string[];
  /** Costs and hints from the city's researched guide; absent while it is a stub. */
  kb?: CityGuideFacts;
}

export interface CityGuideFacts {
  tagline: string;
  /** The city's own currency. */
  currency: string;
  idealStay: number;
  /** A student's day all in (hostel bed included) and a hostel bed (low, high), in `costsCurrency`. */
  dailyBudget: number;
  hostelBed: [number, number];
  costsCurrency: string;
  /** Null when there is no overnight tax. Amounts are in `touristTaxCurrency`. */
  touristTax: TouristTaxRule | null;
  /** The tax's own currency: usually `currency`, but some cities fix it in USD. */
  touristTaxCurrency?: string;
  /** The usual way in from the main airport (the first priced one listed), in the city's currency. */
  airportTransfer: number | null;
  quality: number;
  lastResearched: ISODate;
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

export type EventKind = "exam" | "break";

/** Something on fixed dates: an exam or a break. */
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

/** How much you want to go. Rank runs through Must, then Want, then Maybe. */
export type WishTier = "must" | "want" | "maybe";

export const WISH_TIERS: WishTier[] = ["must", "want", "maybe"];

export interface WishlistItem {
  cityId: string;
  /** 1 = most wanted, counted across all tiers. */
  rank: number;
  /** Saves from before tiers existed have none and count as Must. */
  tier?: WishTier;
  /** Optional pin: a fixed window and/or the reason for it. */
  pin?: { windowId?: string; reason?: string };
}

export const tierOf = (w: Pick<WishlistItem, "tier">): WishTier => w.tier ?? "must";

export type TripStatus = "idea" | "planned" | "booked" | "done";

/** One stop on a trip's day-by-day plan. */
export interface TripStop {
  /** 1 = the first day of the window. */
  day: number;
  order: number;
  placeId: string;
  /** A fixed start, "HH:MM", for a booked slot. The schedule plans around it. */
  at?: string;
  /** Your own time on site, in minutes, instead of the typical one. */
  minutes?: number;
}

/** A whole day spent out of the city, from the guide's day trips. */
export interface DayTrip {
  day: number;
  name: string;
  /** One way, door to door, as the guide gives it. */
  minutes: number;
  mode: string;
  why?: string;
}

/** One flight as you booked it. Times are local to each airport, "HH:MM". */
export interface FlightLeg {
  /** Airport or city codes, e.g. "LGW" and "FCO". */
  from: string;
  to: string;
  date: ISODate;
  departs?: string;
  arrives?: string;
  /** "Ryanair", "easyJet"… */
  carrier?: string;
  /** "FR 1234" */
  number?: string;
}

/** The flights for a trip. Typed in by you for now; a booking source can fill it later. */
export interface FlightBooking {
  out: FlightLeg;
  back?: FlightLeg;
  confirmation?: string;
  /** What you paid, all in. */
  price?: number;
  currency?: string;
  /** "you" when typed in, or the id of the booking source it came from. */
  source: string;
}

export type StayKind = "hostel" | "hotel" | "rental" | "friend" | "other";

/** Where you sleep on a trip. */
export interface StayBooking {
  kind: StayKind;
  name: string;
  address?: string;
  /** Check-in and check-out times, "HH:MM". */
  checkIn?: string;
  checkOut?: string;
  confirmation?: string;
  /** What it costs for the whole stay. */
  price?: number;
  currency?: string;
  /** The friend you stay with, when kind is "friend". */
  friendId?: string;
  phone?: string;
  note?: string;
  /** "you" when typed in, or the id of the booking source it came from. */
  source: string;
}

/** How full the days are: start time, time on site and when sightseeing stops. */
export type Pace = "relaxed" | "balanced" | "packed";

export interface Trip {
  id: string;
  windowId: string;
  cityId: string;
  /** Other cities on the same weekend, close to `cityId`, in the order you visit them after it. */
  also?: string[];
  status: TripStatus;
  /** Locked picks stay put when the semester is re-planned. */
  locked?: boolean;
  /** Your own estimate of the trip's cost, in the budget currency. Overrides the app's guess. */
  estimatedCost?: number;
  /** Neighborhood chosen to stay in. */
  lodgingId?: string;
  stops?: TripStop[];
  /** The neighborhood you sleep in, as a place id; days start and end there. */
  baseId?: string;
  /** Places you dropped on the map yourself. */
  customPlaces?: Place[];
  /** When you land or arrive on day 1 and when you leave on the last day, "HH:MM". */
  arrive?: string;
  leave?: string;
  pace?: Pace;
  /** Plan an evening out after dinner. */
  evenings?: boolean;
  /** Days spent on a day trip out of the city. */
  dayTrips?: DayTrip[];
  /** Places you want to do that are not on a day yet. */
  picks?: string[];
  flight?: FlightBooking;
  stay?: StayBooking;
}

/** A cached fare: the cheapest round trip seen for these dates. */
export interface FareQuote {
  /** City codes, e.g. "LON" and "ROM". */
  origin: string;
  destination: string;
  departDate: ISODate;
  returnDate: ISODate;
  price: number;
  currency: string;
  /** When this price was seen, as an ISO timestamp. */
  fetchedAt: string;
}

export type PlaceCategory = "sight" | "museum" | "food" | "park" | "view" | "market" | "cafe" | "night" | "area";

export interface Place {
  id: string;
  cityId: string;
  name: string;
  category: PlaceCategory;
  lat: number;
  lon: number;
  /** Typical time to spend, in minutes. */
  minutes: number;
  /** Where the entry came from, and a link to read more. */
  source: string;
  link: string;
  /** Why go, from the guide. */
  why?: string;
  priceNote?: string;
  booking?: "required" | "recommended" | "no" | string;
  /** OpenStreetMap opening_hours, when known. */
  hours?: string;
  website?: string;
  /** Which part of the guide it came from: "top_attractions", "hidden_gems"... */
  from?: string;
  /** The name as the guide writes it, to match a guide entry to its pin. */
  guideName?: string;
  /** Dropped on the map by you, not from the guide. */
  custom?: boolean;
}

/** A neighborhood to stay in, with typical nightly prices in EUR. */
export interface LodgingBand {
  id: string;
  cityId: string;
  name: string;
  note: string;
  /** Dorm bed per night. */
  hostel: number;
  /** Private room or small flat per night. */
  privateRoom: number;
}

/** How you like to travel. Set once in onboarding; every trip starts from it. */
export interface TravelPrefs {
  /** Where you usually sleep: a dorm bed, or a private room or small flat. Costs use the matching price. */
  stay: "hostel" | "private";
  /** Stay with a friend for free when one can host you there. */
  stayWithFriends: boolean;
  /** What you usually fly with. Budget fares often cover only a small under-seat bag. */
  bags: "personal" | "carry-on" | "checked";
  /** How full you like your days; a trip's own pace overrides it. */
  pace: Pace;
  /** How many of you usually travel together, for booking searches. */
  travelers: number;
}

export interface FixedCost {
  id: string;
  name: string;
  amount: number;
  currency: string;
}

export type ExpenseCategory = "flights" | "stay" | "food" | "fun" | "transport" | "other";

export interface Expense {
  id: string;
  /** The trip's window, when the expense belongs to a trip. */
  windowId?: string;
  amount: number;
  currency: string;
  category: ExpenseCategory;
  date: ISODate;
  note: string;
}

export interface Budget {
  /** Everything you have for the semester, in `currency`. */
  total: number;
  currency: string;
  fixed: FixedCost[];
}

/**
 * A friend abroad. A "ghost" friend is one you typed in yourself; linked
 * accounts come later. Only cities are ever stored, never a live location.
 */
export interface Friend {
  id: string;
  name: string;
  /** Where they are studying this semester. */
  programCityId: string;
  /** They have said you can stay with them in their program city. */
  canHost: boolean;
  /**
   * Their public Abroad! account, when they have one. Their trips then come
   * from their own calendar. Without one they are assumed to be in their
   * program city every weekend until you add a trip for them.
   */
  accountId?: string;
}

/** A stretch when a friend is somewhere other than their program city. */
export interface FriendPresence {
  id: string;
  friendId: string;
  cityId: string;
  start: ISODate;
  end: ISODate;
  /** They can put you up there (a rented flat with a spare couch, say). */
  canHost: boolean;
  /** "calendar" when it comes from a linked friend's own account; you cannot edit those. */
  source?: "calendar";
}

/** Every city a trip visits: the main one first, then the nearby ones added to the same weekend. */
export function tripCityIds(t: Pick<Trip, "cityId" | "also">): string[] {
  return t.also?.length ? [t.cityId, ...t.also] : [t.cityId];
}
