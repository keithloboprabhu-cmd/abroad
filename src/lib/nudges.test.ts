import { describe, expect, it } from "vitest";
import { friendsIn, friendsOn, nameList, whereIs, whosWhere } from "./friends";
import type { City, Friend, FriendPresence, TravelWindow, Trip, WishlistItem } from "./model";
import { buildNudges, type NudgeInput } from "./nudges";

const city = (id: string, name: string): City => ({
  id,
  name,
  country: "",
  lat: 0,
  lon: 0,
  accent: "sky",
  tz: "UTC",
  code: id.slice(0, 3).toUpperCase(),
  airports: [],
  costLevel: 2,
  highs: Array(12).fill(15),
});

const london = city("london", "London");
const cities = {
  london,
  rome: city("rome", "Rome"),
  paris: city("paris", "Paris"),
  lisbon: city("lisbon", "Lisbon"),
  barcelona: city("barcelona", "Barcelona"),
};
const FAR = new Set(["rome", "lisbon", "barcelona"]);

const win = (id: string, start: string, end: string): TravelWindow => ({ id, start, end, type: "weekend", source: "user" });
const windows = [
  win("w1", "2027-02-05", "2027-02-07"), // 3 days
  win("w2", "2027-03-12", "2027-03-15"), // 4 days
  win("w3", "2027-03-26", "2027-03-30"), // 5 days
  win("w4", "2027-04-16", "2027-04-18"), // 3 days
];
const days = (w: TravelWindow) => (Date.parse(w.end) - Date.parse(w.start)) / 86400000 + 1;

const trip = (windowId: string, cityId: string, status: Trip["status"] = "idea"): Trip => ({ id: `${windowId}:${cityId}`, windowId, cityId, status });
const wish = (...ids: string[]): WishlistItem[] => ids.map((cityId, i) => ({ cityId, rank: i + 1 }));
const friend = (id: string, name: string, programCityId: string, canHost = false): Friend => ({ id, name, programCityId, canHost });
const away = (friendId: string, cityId: string, start: string, end: string, canHost = false): FriendPresence => ({
  id: `${friendId}-${cityId}`,
  friendId,
  cityId,
  start,
  end,
  canHost,
});

const base = (over: Partial<NudgeInput> = {}): NudgeInput => ({
  home: london,
  today: "2027-02-01",
  cities,
  windows,
  trips: [],
  wishlist: [],
  friends: [],
  presences: [],
  fareFor: () => 100,
  fits: (c, w) => !FAR.has(c.id) || days(w) >= 4,
  estimateFor: () => 300,
  safeSpend: null,
  left: null,
  formatMoney: (n) => `$${Math.round(n)}`,
  ...over,
});

describe("who's where", () => {
  const maya = friend("maya", "Maya", "barcelona", true);
  const presences = [away("maya", "lisbon", "2027-03-26", "2027-03-29")];

  it("puts a friend in their program city unless a trip covers the dates", () => {
    expect(whereIs(maya, presences, { start: "2027-03-12", end: "2027-03-15" })).toMatchObject({ cityId: "barcelona", presence: null, canHost: true });
    expect(whereIs(maya, presences, { start: "2027-03-28", end: "2027-03-30" })).toMatchObject({ cityId: "lisbon", canHost: false });
  });

  it("lists friends by city for a range and for a day", () => {
    const sam = friend("sam", "Sam", "rome");
    expect(friendsIn("lisbon", { start: "2027-03-26", end: "2027-03-30" }, [maya, sam], presences).map((s) => s.friend.name)).toEqual(["Maya"]);
    const onDay = friendsOn("2027-03-27", [maya, sam], presences);
    expect([...onDay.keys()].sort()).toEqual(["lisbon", "rome"]);
  });

  it("builds a row per weekend and marks friends who are where you are", () => {
    const rows = whosWhere(
      { start: "2027-03-08", end: "2027-03-31" },
      "london",
      windows,
      [trip("w3", "lisbon")],
      [maya],
      presences,
    );
    expect(rows.map((r) => r.start)).toEqual(["2027-03-12", "2027-03-20", "2027-03-26"]);
    expect(rows[0]).toMatchObject({ myCityId: "london", end: "2027-03-15" }); // a window with no trip: you are home
    expect(rows[1]).toMatchObject({ window: null, end: "2027-03-21" }); // a plain weekend
    expect(rows[2].myCityId).toBe("lisbon");
    expect(rows[2].friends[0]).toMatchObject({ cityId: "lisbon", withMe: true });
    expect(rows[0].friends[0].withMe).toBe(false);
  });

  it("joins names in plain English", () => {
    expect(nameList(["Maya"])).toBe("Maya");
    expect(nameList(["Maya", "Sam"])).toBe("Maya and Sam");
    expect(nameList(["Maya", "Sam", "Leo"])).toBe("Maya, Sam and Leo");
  });
});

describe("price nudges", () => {
  it("suggests moving an idea to a clearly cheaper window", () => {
    const fareFor: NudgeInput["fareFor"] = (c, w) => (c.id === "rome" ? (w.id === "w3" ? 70 : 120) : 100);
    const [n] = buildNudges(base({ wishlist: wish("rome"), trips: [trip("w2", "rome")], fareFor }));
    expect(n).toMatchObject({
      type: "price",
      text: "Rome's cheapest the weekend of March 26, €50 less than March 12.",
      action: { kind: "move", from: "w2", to: "w3", label: "Move it" },
    });
  });

  it("stays quiet when the saving is small or the city is committed", () => {
    const small: NudgeInput["fareFor"] = (c, w) => (w.id === "w3" ? 112 : 120);
    expect(buildNudges(base({ wishlist: wish("rome"), trips: [trip("w2", "rome")], fareFor: small }))).toEqual([]);
    const big: NudgeInput["fareFor"] = (c, w) => (w.id === "w3" ? 60 : 120);
    expect(buildNudges(base({ wishlist: wish("rome"), trips: [trip("w2", "rome", "booked")], fareFor: big }))).toEqual([]);
  });

  it("never suggests a window that is too short, taken, or already past", () => {
    // w1 is cheapest but only 3 days; w3 is booked; so nothing beats w2.
    const fareFor: NudgeInput["fareFor"] = (c, w) => (c.id === "rome" ? { w1: 20, w2: 120, w3: 30, w4: 25 }[w.id]! : 100);
    const trips = [trip("w2", "rome"), trip("w3", "paris", "booked")];
    expect(buildNudges(base({ wishlist: wish("rome"), trips, fareFor }))).toEqual([]);
    // And a window before today is ignored.
    const early = buildNudges(base({ wishlist: wish("paris"), trips: [trip("w4", "paris")], fareFor: (c, w) => (w.id === "w1" ? 20 : 120), today: "2027-03-01" }));
    expect(early.every((n) => n.action?.kind !== "move" || n.action.to !== "w1")).toBe(true);
  });

  it("only offers a swap when the other trip fits the window it would move to", () => {
    // Paris sits in the 3-day w4. Rome is in w2. Moving Paris to w2 would send Rome to w4, where it cannot go.
    const fareFor: NudgeInput["fareFor"] = (c, w) => (c.id === "paris" ? (w.id === "w2" ? 30 : 120) : 100);
    const trips = [trip("w4", "paris"), trip("w2", "rome"), trip("w3", "lisbon", "booked"), trip("w1", "barcelona", "booked")];
    expect(buildNudges(base({ wishlist: wish("paris"), trips, fareFor }))).toEqual([]);
  });

  it("points an unplaced wishlist city at its cheapest open window", () => {
    const fareFor: NudgeInput["fareFor"] = (c, w) => ({ w1: 60, w2: 95, w3: 80, w4: 40 })[w.id]!;
    const [n] = buildNudges(base({ wishlist: wish("paris"), fareFor }));
    expect(n.text).toBe("London to Paris is cheapest the weekend of April 16, at €40.");
    expect(n.action).toEqual({ kind: "place", windowId: "w4", cityId: "paris", label: "Plan it" });
  });
});

describe("friend nudges", () => {
  const maya = friend("maya", "Maya", "barcelona", true);

  it("says when a friend's trip lines up with a free window", () => {
    const presences = [away("maya", "lisbon", "2027-03-26", "2027-03-29")];
    const [n] = buildNudges(base({ friends: [maya], presences }));
    expect(n).toMatchObject({
      type: "friend",
      text: "Maya is in Lisbon Mar 26–29 and you're free.",
      action: { kind: "place", windowId: "w3", cityId: "lisbon", label: "Go too" },
    });
  });

  it("falls back to their program city, and mentions hosting", () => {
    const [n] = buildNudges(base({ friends: [maya] }));
    expect(n.text).toBe("Maya studies in Barcelona, and you're free Mar 12–15. Maya can host.");
    expect(n.action).toMatchObject({ kind: "place", windowId: "w2", label: "Visit Maya" });
  });

  it("celebrates when you are already headed where they will be", () => {
    const sam = friend("sam", "Sam", "rome");
    const [n] = buildNudges(base({ friends: [sam], trips: [trip("w2", "rome", "planned")] }));
    expect(n.text).toBe("Sam's in Rome when you are, Mar 12–15.");
    expect(n.action).toEqual({ kind: "open", windowId: "w2", label: "Open trip" });
  });

  it("gives one nudge per friend and none for a friend in your own city", () => {
    const sam = friend("sam", "Sam", "london");
    const nudges = buildNudges(base({ friends: [maya, sam], presences: [away("maya", "lisbon", "2027-03-26", "2027-03-29")] }));
    expect(nudges.filter((n) => n.type === "friend")).toHaveLength(1);
  });

  it("does not offer a window you have committed, or a city too far for it", () => {
    // Barcelona is far: only w2 and w3 could take it, and both are booked.
    const trips = [trip("w2", "rome", "booked"), trip("w3", "lisbon", "planned")];
    expect(buildNudges(base({ friends: [maya], trips }))).toEqual([]);
  });
});

describe("budget nudges", () => {
  it("flags ideas that run over the safe spend, worst first", () => {
    const trips = [trip("w2", "rome"), trip("w3", "lisbon"), trip("w4", "paris")];
    const estimateFor = (t: Trip) => ({ rome: 336, lisbon: 420, paris: 250 })[t.cityId]!;
    const nudges = buildNudges(base({ trips, estimateFor, safeSpend: 300 }));
    expect(nudges.map((n) => n.text)).toEqual(["Lisbon puts you 40% over your safe spend.", "Rome puts you 12% over your safe spend."]);
    expect(nudges[0].action).toEqual({ kind: "open", windowId: "w3", label: "See costs" });
  });

  it("says nothing with no budget, or for trips already committed", () => {
    const trips = [trip("w2", "rome", "booked")];
    expect(buildNudges(base({ trips, estimateFor: () => 900, safeSpend: 300 }))).toEqual([]);
    expect(buildNudges(base({ trips: [trip("w2", "rome")], estimateFor: () => 900 }))).toEqual([]);
  });

  it("puts being over budget first", () => {
    const nudges = buildNudges(base({ trips: [trip("w2", "rome")], estimateFor: () => 400, safeSpend: 300, left: -120 }));
    expect(nudges[0]).toMatchObject({ id: "budget:over", text: "You're $120 over budget. Trim a trip or raise the total." });
  });
});

describe("dismissing", () => {
  it("hides a dismissed nudge but not a different one", () => {
    const maya = friend("maya", "Maya", "barcelona");
    const all = buildNudges(base({ friends: [maya], wishlist: wish("paris") }));
    expect(all).toHaveLength(2);
    const rest = buildNudges(base({ friends: [maya], wishlist: wish("paris"), dismissed: [all[0].id] }));
    expect(rest.map((n) => n.id)).toEqual([all[1].id]);
  });
});
