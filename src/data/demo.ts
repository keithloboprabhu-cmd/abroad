/**
 * The seeded "Spring in London" semester. Powers the public demo so visitors
 * can explore without signing up.
 */
import type {
  Budget,
  ClassMeeting,
  DatedEvent,
  Expense,
  Friend,
  FriendPresence,
  ISODate,
  Semester,
  TravelWindow,
  Trip,
  WishlistItem,
} from "@/lib/model";
import { classifyWindow } from "@/lib/windows";

export interface SemesterData {
  semester: Semester;
  classes: ClassMeeting[];
  events: DatedEvent[];
  windows: TravelWindow[];
  wishlist: WishlistItem[];
  trips: Trip[];
  budget: Budget;
  expenses: Expense[];
  clock: ISODate | null;
  friends: Friend[];
  presences: FriendPresence[];
}

/** The demo pretends it is this day, three weeks into the semester. */
export const DEMO_TODAY: ISODate = "2027-02-01";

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
    (cityId, i) => ({ cityId, rank: i + 1, tier: i < 3 ? "must" : i < 6 ? "want" : "maybe" }),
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

  const budget: Budget = {
    total: 6000,
    currency: "USD",
    fixed: [
      { id: "f1", name: "Phone plan", amount: 120, currency: "USD" },
      { id: "f2", name: "Transit pass", amount: 300, currency: "GBP" },
      { id: "f3", name: "Books", amount: 150, currency: "USD" },
    ],
  };

  // Edinburgh is done, so it has real expenses. Dublin's flight is already paid.
  const expenses: Expense[] = [
    { id: "x6", windowId: "w2", amount: 38, currency: "EUR", category: "flights", date: "2027-01-28", note: "Dublin flights" },
    { id: "x5", amount: 25, currency: "GBP", category: "fun", date: "2027-01-27", note: "Theatre tickets" },
    { id: "x4", windowId: "w1", amount: 18, currency: "GBP", category: "fun", date: "2027-01-23", note: "Castle entry" },
    { id: "x3", windowId: "w1", amount: 41, currency: "GBP", category: "food", date: "2027-01-23", note: "Food in Edinburgh" },
    { id: "x2", windowId: "w1", amount: 58, currency: "GBP", category: "stay", date: "2027-01-22", note: "Hostel, two nights" },
    { id: "x1", windowId: "w1", amount: 52, currency: "GBP", category: "transport", date: "2027-01-14", note: "Train to Edinburgh" },
  ];

  // Five ghost friends at other programs, with a few trips of their own.
  const friends: Friend[] = [
    { id: "maya", name: "Maya", programCityId: "barcelona", canHost: true },
    { id: "sam", name: "Sam", programCityId: "rome", canHost: true },
    { id: "priya", name: "Priya", programCityId: "paris", canHost: false },
    { id: "leo", name: "Leo", programCityId: "edinburgh", canHost: true },
    { id: "noor", name: "Noor", programCityId: "copenhagen", canHost: false },
  ];
  const presences: FriendPresence[] = [
    { id: "p1", friendId: "noor", cityId: "amsterdam", start: "2027-02-19", end: "2027-02-22", canHost: false },
    { id: "p2", friendId: "priya", cityId: "london", start: "2027-02-26", end: "2027-02-28", canHost: false },
    { id: "p3", friendId: "maya", cityId: "lisbon", start: "2027-03-26", end: "2027-03-29", canHost: false },
    { id: "p4", friendId: "sam", cityId: "paris", start: "2027-04-16", end: "2027-04-18", canHost: false },
  ];

  return { semester, classes, events, windows, wishlist, trips, budget, expenses, clock: DEMO_TODAY, friends, presences };
}
