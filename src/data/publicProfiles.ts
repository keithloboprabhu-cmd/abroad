/**
 * Public Abroad! accounts you can add as friends.
 *
 * Accounts are not live yet: until Supabase is connected this is a small set
 * of sample accounts, the same way fares run on sample data. The shape matches
 * `public_profiles` and `profile_away` in the database (see
 * supabase/migrations/20261210000000_public_profiles.sql), so swapping the
 * source later does not change the screens.
 *
 * A public account shares only what a friend needs: a name, the program city,
 * whether they can host, and the city-level stretches they are away. Never a
 * live location.
 */
import type { FriendPresence, ISODate } from "@/lib/model";

export interface PublicProfile {
  id: string;
  handle: string;
  name: string;
  /** Where they are studying this semester. */
  programCityId: string;
  canHost: boolean;
  /** Their calendar: when they are out of their program city, and where. */
  away: { cityId: string; start: ISODate; end: ISODate; canHost: boolean }[];
}

/** True until accounts go live; the screens say so. */
export const SAMPLE_PROFILES = true;

const PROFILES: PublicProfile[] = [
  {
    id: "acct-ella",
    handle: "ella.w",
    name: "Ella Whitaker",
    programCityId: "madrid",
    canHost: true,
    away: [
      { cityId: "lisbon", start: "2027-02-12", end: "2027-02-14", canHost: false },
      { cityId: "paris", start: "2027-03-19", end: "2027-03-21", canHost: false },
    ],
  },
  {
    id: "acct-jonah",
    handle: "jonahk",
    name: "Jonah Kim",
    programCityId: "berlin",
    canHost: false,
    away: [
      { cityId: "prague", start: "2027-02-05", end: "2027-02-07", canHost: false },
      { cityId: "amsterdam", start: "2027-04-02", end: "2027-04-05", canHost: false },
    ],
  },
  {
    id: "acct-aria",
    handle: "aria.patel",
    name: "Aria Patel",
    programCityId: "florence",
    canHost: true,
    away: [{ cityId: "rome", start: "2027-03-05", end: "2027-03-07", canHost: false }],
  },
  {
    id: "acct-theo",
    handle: "theo_m",
    name: "Theo Martin",
    programCityId: "dublin",
    canHost: true,
    away: [],
  },
  {
    id: "acct-lena",
    handle: "lena.s",
    name: "Lena Schulz",
    programCityId: "vienna",
    canHost: false,
    away: [
      { cityId: "budapest", start: "2027-02-19", end: "2027-02-21", canHost: false },
      { cityId: "london", start: "2027-04-09", end: "2027-04-11", canHost: false },
    ],
  },
  {
    id: "acct-marco",
    handle: "marcor",
    name: "Marco Rossi",
    programCityId: "amsterdam",
    canHost: true,
    away: [{ cityId: "bruges", start: "2027-03-12", end: "2027-03-14", canHost: false }],
  },
  {
    id: "acct-zoe",
    handle: "zoe.c",
    name: "Zoe Chen",
    programCityId: "copenhagen",
    canHost: false,
    away: [{ cityId: "stockholm", start: "2027-02-26", end: "2027-02-28", canHost: false }],
  },
];

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/^@/, "")
    .trim();

/** Accounts whose name or handle starts with what you typed (any word of the name), best match first. */
export function searchProfiles(query: string, limit = 5): PublicProfile[] {
  const q = fold(query);
  if (q.length < 2) return [];
  const score = (p: PublicProfile) => {
    if (fold(p.handle).startsWith(q)) return 0;
    if (fold(p.name).startsWith(q)) return 1;
    if (fold(p.name).split(/\s+/).some((w) => w.startsWith(q))) return 2;
    return -1;
  };
  return PROFILES.map((p) => ({ p, s: score(p) }))
    .filter((x) => x.s >= 0)
    .sort((a, b) => a.s - b.s || a.p.name.localeCompare(b.p.name))
    .slice(0, limit)
    .map((x) => x.p);
}

export function getProfile(id: string): PublicProfile | null {
  return PROFILES.find((p) => p.id === id) ?? null;
}

/** A linked friend's calendar as presences, marked so they cannot be edited by hand. */
export function calendarPresences(profile: PublicProfile, friendId: string): Omit<FriendPresence, "id">[] {
  return profile.away.map((a) => ({ friendId, cityId: a.cityId, start: a.start, end: a.end, canHost: a.canHost, source: "calendar" as const }));
}
