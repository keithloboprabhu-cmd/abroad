import { describe, expect, it } from "vitest";
import { FareIndex, isStale, mergeQuotes, refreshQueue } from "./fares";
import type { FareQuote } from "./model";

const quote = (departDate: string, price: number, over: Partial<FareQuote> = {}): FareQuote => ({
  origin: "LON",
  destination: "ROM",
  departDate,
  returnDate: "2027-03-15",
  price,
  currency: "EUR",
  fetchedAt: "2027-03-01T03:00:00Z",
  ...over,
});

describe("fare cache", () => {
  it("keeps the newest price for the same route and dates", () => {
    const old = quote("2027-03-12", 120, { fetchedAt: "2027-02-20T03:00:00Z" });
    const fresh = quote("2027-03-12", 89, { fetchedAt: "2027-03-01T03:00:00Z" });
    expect(mergeQuotes([old], [fresh])).toEqual([fresh]);
    expect(mergeQuotes([fresh], [old])).toEqual([fresh]);
  });

  it("keeps different dates and routes apart when merging", () => {
    const a = quote("2027-03-12", 89);
    const b = quote("2027-03-13", 95);
    const c = quote("2027-03-12", 60, { destination: "PAR" });
    expect(mergeQuotes([a], [b, c])).toHaveLength(3);
  });

  it("calls a quote stale after three days", () => {
    const q = quote("2027-03-12", 89);
    expect(isStale(q, new Date("2027-03-03T03:00:00Z"))).toBe(false);
    expect(isStale(q, new Date("2027-03-05T03:00:01Z"))).toBe(true);
  });

  it("queues stale future fares for refresh, oldest first, and skips past dates", () => {
    const now = new Date("2027-03-10T03:00:00Z");
    const stalePast = quote("2027-03-01", 70, { fetchedAt: "2027-02-01T03:00:00Z" });
    const staleOld = quote("2027-03-20", 70, { fetchedAt: "2027-02-10T03:00:00Z" });
    const staleNewer = quote("2027-03-21", 70, { fetchedAt: "2027-03-01T03:00:00Z" });
    const fresh = quote("2027-03-22", 70, { fetchedAt: "2027-03-09T03:00:00Z" });
    expect(refreshQueue([fresh, staleNewer, stalePast, staleOld], now)).toEqual([staleOld, staleNewer]);
    expect(refreshQueue([staleNewer, staleOld], now, 1)).toEqual([staleOld]);
  });
});

describe("FareIndex", () => {
  const index = new FareIndex([
    quote("2027-03-12", 110),
    quote("2027-03-12", 89, { returnDate: "2027-03-14" }),
    quote("2027-03-13", 140),
    quote("2027-03-19", 61),
    quote("2027-03-12", 45, { destination: "PAR" }),
  ]);

  it("finds the cheapest fare leaving on a day", () => {
    expect(index.on("LON", "ROM", "2027-03-12")?.price).toBe(89);
    expect(index.on("LON", "ROM", "2027-03-14")).toBeNull();
    expect(index.on("LON", "PAR", "2027-03-12")?.price).toBe(45);
  });

  it("prices a window by its first day, falling back to a neighbouring day", () => {
    expect(index.forWindow("LON", "ROM", { start: "2027-03-12" })?.price).toBe(89);
    expect(index.forWindow("LON", "ROM", { start: "2027-03-20" })?.price).toBe(61);
    expect(index.forWindow("LON", "ROM", { start: "2027-04-02" })).toBeNull();
  });

  it("builds a price calendar with gaps", () => {
    const cal = index.calendar("LON", "ROM", "2027-03-11", "2027-03-13");
    expect(cal.map((d) => d.quote?.price ?? null)).toEqual([null, 89, 140]);
  });

  it("names the cheapest window for a route", () => {
    const windows = [{ id: "a", start: "2027-03-12" }, { id: "b", start: "2027-03-19" }, { id: "c", start: "2027-04-09" }];
    expect(index.cheapestWindow("LON", "ROM", windows)?.window.id).toBe("b");
    expect(index.cheapestWindow("LON", "ATH", windows)).toBeNull();
  });
});
