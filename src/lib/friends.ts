/**
 * Who's where: city-level presence for you and your friends.
 * A friend is in their program city unless one of their trips covers the dates.
 */
import { addDays, rangesOverlap } from "./dates";
import type { Friend, FriendPresence, ISODate, TravelWindow, Trip } from "./model";
import { saturdaysIn } from "./windows";

interface Range {
  start: ISODate;
  end: ISODate;
}

export interface FriendSpot {
  friend: Friend;
  cityId: string;
  /** The trip that puts them there, or null when they are at their program city. */
  presence: FriendPresence | null;
  canHost: boolean;
}

/** Where a friend is during a range. If several trips overlap it, the one starting first wins. */
export function whereIs(friend: Friend, presences: FriendPresence[], range: Range): FriendSpot {
  const trip = presences
    .filter((p) => p.friendId === friend.id && rangesOverlap(p.start, p.end, range.start, range.end))
    .sort((a, b) => (a.start < b.start ? -1 : 1))[0];
  return trip
    ? { friend, cityId: trip.cityId, presence: trip, canHost: trip.canHost }
    : { friend, cityId: friend.programCityId, presence: null, canHost: friend.canHost };
}

/** Friends who are in a city during a range. */
export function friendsIn(cityId: string, range: Range, friends: Friend[], presences: FriendPresence[]): FriendSpot[] {
  return friends.map((f) => whereIs(f, presences, range)).filter((s) => s.cityId === cityId);
}

/** City id to the friends there on one day. */
export function friendsOn(day: ISODate, friends: Friend[], presences: FriendPresence[]): Map<string, FriendSpot[]> {
  const out = new Map<string, FriendSpot[]>();
  for (const f of friends) {
    const spot = whereIs(f, presences, { start: day, end: day });
    out.set(spot.cityId, [...(out.get(spot.cityId) ?? []), spot]);
  }
  return out;
}

export interface WeekendRow extends Range {
  /** Your free window that weekend, if you have one. */
  window: TravelWindow | null;
  /** Where you are: a trip's city, or home. */
  myCityId: string;
  myTrip: Trip | null;
  friends: (FriendSpot & { withMe: boolean })[];
}

/**
 * One row per weekend of the semester. A weekend you have a window for uses
 * the window's full dates; otherwise it is Saturday and Sunday.
 */
export function whosWhere(
  semester: Range,
  homeCityId: string,
  windows: TravelWindow[],
  trips: Trip[],
  friends: Friend[],
  presences: FriendPresence[],
): WeekendRow[] {
  const tripByWindow = new Map(trips.map((t) => [t.windowId, t]));
  return saturdaysIn(semester).map((sat) => {
    const sun = addDays(sat, 1);
    const window = windows.find((w) => rangesOverlap(w.start, w.end, sat, sun)) ?? null;
    const range = window ? { start: window.start, end: window.end } : { start: sat, end: sun };
    const myTrip = window ? (tripByWindow.get(window.id) ?? null) : null;
    const myCityId = myTrip ? myTrip.cityId : homeCityId;
    return {
      ...range,
      window,
      myCityId,
      myTrip,
      friends: friends.map((f) => {
        const spot = whereIs(f, presences, range);
        return { ...spot, withMe: spot.cityId === myCityId };
      }),
    };
  });
}

/** "Maya", "Maya and Sam", "Maya, Sam and Leo". */
export function nameList(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
