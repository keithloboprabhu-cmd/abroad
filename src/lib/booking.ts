/**
 * Booking sources: where the options on a trip's "Flights and stay" step come from.
 *
 * Every source answers one question for a trip ("what could I book?") through the
 * same interface, so a live source drops in beside the ones here without the
 * screen changing. Today's sources only read what the app already has: the
 * shared fare cache, typical nightly prices by neighborhood, and friends who can
 * host. A live flights or stays API runs on the server (a Supabase function on a
 * schedule) and writes into the shared caches (`fare_cache`, `stay_offers`); the
 * app reads those, because it never calls an outside API itself.
 *
 * Abroad! never books anything. An option carries links to sites that do, and a
 * prefill for the form where you record what you booked.
 */
import { hasSeededLodging as seeded, lodgingFor } from "@/data/places";
import { addDays, formatWithWeekday } from "./dates";
import { flightLinks, stayLinks, type DeepLink } from "./deeplinks";
import type { FareIndex } from "./fares";
import type { FriendSpot } from "./friends";
import type { City, FlightBooking, ISODate, StayBooking, StayKind } from "./model";
import { clockOf } from "./openingHours";

export interface FlightQuery {
  home: City;
  city: City;
  /** The trip's first and last days. */
  depart: ISODate;
  back: ISODate;
}

export interface FlightOption {
  id: string;
  source: string;
  /** Leaving on this day, coming back on `back`. */
  depart: ISODate;
  back: ISODate;
  price: number | null;
  currency: string;
  /** When the price was seen, ISO timestamp. */
  fetchedAt: string | null;
  /** True for cached or sample prices, which are not quotes you can book at. */
  sample: boolean;
  links: DeepLink[];
  /** What to fill in when you say you booked this. */
  prefill: Partial<FlightBooking>;
}

export interface FlightSource {
  id: string;
  name: string;
  search(q: FlightQuery): Promise<FlightOption[]>;
}

export interface StayQuery {
  city: City;
  checkIn: ISODate;
  checkOut: ISODate;
  /** Friends in the city on those dates. */
  friends: FriendSpot[];
}

export interface StayOption {
  id: string;
  source: string;
  kind: StayKind;
  name: string;
  note?: string;
  /** Per night, in `currency`. Free when staying with a friend. */
  perNight: { bed?: number; room?: number } | null;
  currency: string;
  sample: boolean;
  /** The neighborhood band this option prices, for the trip's cost estimate. */
  bandId?: string;
  links: DeepLink[];
  prefill: Partial<StayBooking>;
}

export interface StaySource {
  id: string;
  name: string;
  search(q: StayQuery): Promise<StayOption[]>;
}

/** Cheapest round trips seen for each departure day near the trip, from the shared fare cache. */
export function cachedFares(fares: FareIndex): FlightSource {
  return {
    id: "fare-cache",
    name: "Fares seen recently",
    async search({ home, city, depart, back }) {
      const nights = Math.round((Date.parse(back) - Date.parse(depart)) / 86_400_000);
      return fares.calendar(home.code, city.code, addDays(depart, -3), addDays(depart, 3), nights).map(({ date, quote }) => {
        const ret = addDays(date, nights);
        return {
          id: `fare-cache:${date}`,
          source: "fare-cache",
          depart: date,
          back: ret,
          price: quote?.price ?? null,
          currency: quote?.currency ?? "EUR",
          fetchedAt: quote?.fetchedAt ?? null,
          sample: true,
          links: flightLinks(home, city, date, ret),
          prefill: { out: { from: home.code, to: city.code, date }, back: { from: city.code, to: home.code, date: ret }, source: "you" },
        };
      });
    },
  };
}

/** Friends who are in the city then and said they can host. */
export const friendsHosting: StaySource = {
  id: "friends",
  name: "Friends who can host",
  async search({ friends }) {
    return friends
      .filter((f) => f.canHost)
      .map((f) => ({
        id: `friends:${f.friend.id}`,
        source: "friends",
        kind: "friend" as const,
        name: `Stay with ${f.friend.name}`,
        note: f.presence ? "They are there that weekend" : "They study there",
        perNight: null,
        currency: "EUR",
        sample: false,
        links: [],
        prefill: { kind: "friend", name: `${f.friend.name}'s place`, friendId: f.friend.id, source: "you" },
      }));
  },
};

/** Typical nightly prices by neighborhood: a guide to where to look, not a quote. */
export const typicalPrices: StaySource = {
  id: "typical",
  name: "Typical prices by area",
  async search({ city, checkIn, checkOut }) {
    return lodgingFor(city).map((b) => ({
      id: `typical:${b.id}`,
      source: "typical",
      kind: "hostel" as const,
      name: b.name,
      note: seeded(city) ? b.note : `${b.note}. A typical range for a city at this price level`,
      perNight: { bed: b.hostel, room: b.privateRoom },
      currency: "EUR",
      sample: true,
      bandId: b.id,
      links: stayLinks(city, checkIn, checkOut),
      prefill: { source: "you" },
    }));
  },
};

/** Sources the app asks, in the order their options are listed. Live ones join here. */
export function flightSources(fares: FareIndex): FlightSource[] {
  return [cachedFares(fares)];
}

export const STAY_SOURCES: StaySource[] = [friendsHosting, typicalPrices];

/** Asks every source and keeps what answers; one failing source does not hide the rest. */
export async function searchAll<Q, O>(sources: { search(q: Q): Promise<O[]> }[], query: Q): Promise<O[]> {
  const results = await Promise.allSettled(sources.map((s) => s.search(query)));
  return results.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
}

/** "Fri Mar 12, 7:10 am → 10:45 am" style line for a saved leg, leaving out what is not known. */
export function legLine(leg: { date: ISODate; departs?: string; arrives?: string }): string {
  const dep = leg.departs && clockOf(leg.departs);
  const arr = leg.arrives && clockOf(leg.arrives);
  const times = dep && arr ? `${dep} → ${arr}` : dep || (arr ? `lands ${arr}` : "");
  return times ? `${formatWithWeekday(leg.date)}, ${times}` : formatWithWeekday(leg.date);
}

export const STAY_KIND_LABEL: Record<StayKind, string> = {
  hostel: "Hostel",
  hotel: "Hotel",
  rental: "Flat or room",
  friend: "A friend's place",
  other: "Somewhere else",
};

/** A link that opens an address in the phone's maps app. */
export const mapsLink = (address: string, city: City) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${address}, ${city.name}`)}`;
