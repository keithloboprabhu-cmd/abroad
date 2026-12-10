import { describe, expect, it } from "vitest";
import { CITIES } from "@/data/cities";
import type { TravelWindow, Trip } from "./model";
import { nextStep, type NextStepInput } from "./nextStep";

const w = (id: string, start: string, end: string): TravelWindow => ({ id, start, end, type: "weekend", source: "user" });
const windows = [w("a", "2027-01-22", "2027-01-24"), w("b", "2027-02-05", "2027-02-07"), w("c", "2027-02-19", "2027-02-21")];
const base: NextStepInput = { today: "2027-02-01", windows, trips: [], wishlist: [], hasBudget: true, cities: CITIES };
const trip = (windowId: string, cityId: string, more: Partial<Trip> = {}): Trip => ({ id: windowId, windowId, cityId, status: "idea", ...more });
const flight = { out: { date: "2027-02-05" }, source: "you" } as unknown as Trip["flight"];
const stay = { kind: "hostel", name: "Bed", source: "you" } as Trip["stay"];

describe("the next step", () => {
  it("starts with free weekends, then cities, then filling the weekends", () => {
    expect(nextStep({ ...base, windows: [] })?.id).toBe("windows");
    expect(nextStep(base)?.id).toBe("wishlist");
    expect(nextStep({ ...base, wishlist: [{ cityId: "rome", rank: 1, tier: "want" }] })?.action).toMatchObject({ run: "replan" });
  });

  it("hands you the soonest upcoming trip to plan, skipping ones already past", () => {
    const s = nextStep({ ...base, trips: [trip("a", "edinburgh"), trip("c", "rome"), trip("b", "dublin")] });
    expect(s?.title).toBe("Let's plan your trip to Dublin");
    expect(s?.action).toMatchObject({ href: "/trip?w=b&step=flight" });
  });

  it("walks one trip through booking, picking and the days before moving on", () => {
    const go = (t: Partial<Trip>) => nextStep({ ...base, trips: [trip("b", "dublin", t), trip("c", "rome")] })?.title;
    expect(go({ flight })).toBe("Finish booking Dublin");
    expect(nextStep({ ...base, trips: [trip("b", "dublin", { flight })] })?.action).toMatchObject({ href: "/trip?w=b&step=stay" });
    expect(go({ flight, stay })).toBe("Pick what to do in Dublin");
    expect(go({ flight, stay, picks: ["p1"] })).toBe("Build your days in Dublin");
    expect(go({ flight, stay, stops: [{ placeId: "p1", day: 1 }] as Trip["stops"] })).toBe("Let's plan your trip to Rome");
  });

  it("asks how a trip you're back from went, so it can stamp your book", () => {
    const s = nextStep({ ...base, trips: [trip("a", "edinburgh", { status: "booked" }), trip("b", "dublin")] });
    expect(s?.title).toBe("How was Edinburgh?");
    expect(s?.action).toMatchObject({ run: "done", windowId: "a" });
  });

  it("suggests a budget once every trip is planned, then has nothing left to say", () => {
    const done = [trip("b", "dublin", { flight, stay, stops: [{ placeId: "p1", day: 1 }] as Trip["stops"] })];
    expect(nextStep({ ...base, hasBudget: false, trips: done })?.id).toBe("budget");
    expect(nextStep({ ...base, trips: done })).toBeNull();
  });
});
