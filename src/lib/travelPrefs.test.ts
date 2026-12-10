import { describe, expect, it } from "vitest";
import { CITIES } from "@/data/cities";
import { lodgingFor } from "@/data/places";
import { flightLinks, stayLinks } from "./deeplinks";
import type { Semester, TravelWindow } from "./model";
import { planContext, type PlanState } from "./plan";
import { DEFAULT_PREFS } from "./store";
import { cheapestBed, cheapestRoom } from "./tripCost";

const semester: Semester = { cityId: "london", university: "", housingAddress: "", start: "2027-01-11", end: "2027-05-07", homeAirports: [] };
const w: TravelWindow = { id: "w1", start: "2027-02-12", end: "2027-02-14", type: "weekend", source: "user" };
const base: PlanState = {
  semester,
  windows: [w],
  wishlist: [],
  trips: [],
  skipped: [],
  weights: { price: 60, weather: 40 },
  budget: { total: 0, currency: "USD", fixed: [] },
  expenses: [],
  clock: null,
};

describe("travel preferences in trip costs", () => {
  const rome = CITIES.rome;

  it("prices a dorm bed by default and a private room when you prefer one", () => {
    const dorm = planContext({ ...base, prefs: DEFAULT_PREFS })!.costFor(rome, w);
    const room = planContext({ ...base, prefs: { ...DEFAULT_PREFS, stay: "private" } })!.costFor(rome, w);
    expect(cheapestRoom(lodgingFor(rome))).toBeGreaterThan(cheapestBed(lodgingFor(rome)));
    expect(room.total).toBeGreaterThan(dorm.total);
  });

  it("counts nights with a friend who can host as free, unless you turn that off", () => {
    const friends = [{ id: "f1", name: "Sam", programCityId: "rome", canHost: true }];
    const paid = planContext({ ...base, prefs: DEFAULT_PREFS })!.costFor(rome, w);
    const hosted = planContext({ ...base, prefs: DEFAULT_PREFS, friends, presences: [] })!.costFor(rome, w);
    const off = planContext({ ...base, prefs: { ...DEFAULT_PREFS, stayWithFriends: false }, friends, presences: [] })!.costFor(rome, w);
    expect(hosted.total).toBeLessThan(paid.total);
    expect(off.total).toBe(paid.total);
  });
});

describe("booking searches follow your travel style", () => {
  it("opens searches for your group and leads with the kind of stay you book", () => {
    const fl = flightLinks(CITIES.london, CITIES.rome, "2027-02-12", "2027-02-14", 3);
    expect(fl.find((l) => l.site === "Skyscanner")!.url).toContain("adultsv2=3");
    expect(stayLinks(CITIES.rome, "2027-02-12", "2027-02-14", 2, "private").map((l) => l.site)).toEqual(["Booking", "Airbnb", "Hostelworld"]);
    expect(stayLinks(CITIES.rome, "2027-02-12", "2027-02-14").map((l) => l.site)[0]).toBe("Hostelworld");
  });
});
