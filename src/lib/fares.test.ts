import { describe, expect, it } from "vitest";
import { addDays } from "./dates";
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

describe("good deals", () => {
  // Fridays in March: three seen, so the usual Friday fare is the middle one, €100.
  const fridays = [quote("2027-03-05", 100), quote("2027-03-19", 120), quote("2027-03-26", 90)];

  it("knows the usual fare for that day of the week, and needs three to say", () => {
    const idx = new FareIndex([...fridays, quote("2027-03-10", 40)]);
    expect(idx.usualFor("LON", "ROM", "2027-03-12")).toBe(100);
    expect(idx.usualFor("LON", "ROM", "2027-03-11")).toBeNull();
  });

  it("calls a fare a good deal at 15% or more under the usual", () => {
    const cheap = new FareIndex([...fridays, quote("2027-03-12", 75)]).dealFor("LON", "ROM", { start: "2027-03-12" })!;
    expect(cheap.usual).toBe(95); // the middle of 75, 90, 100 and 120
    expect(cheap.good).toBe(true);
    expect(cheap.saving).toBe(20);
    const usual = new FareIndex([...fridays, quote("2027-03-12", 99)]).dealFor("LON", "ROM", { start: "2027-03-12" })!;
    expect(usual.good).toBe(false);
  });

  it("has nothing to say with no fare for the weekend", () => {
    expect(new FareIndex(fridays).dealFor("LON", "ROM", { start: "2027-04-02" })).toBeNull();
  });
});

describe("trip length", () => {
  // The cache keeps the cheapest round trip per day, whatever its length.
  const weekend = { start: "2027-03-12", end: "2027-03-15" };

  it("never prices a weekend with a much longer trip", () => {
    const idx = new FareIndex([quote("2027-03-12", 30, { returnDate: "2027-03-26" })]);
    expect(idx.forWindow("LON", "ROM", weekend)).toBeNull();
    expect(idx.dealFor("LON", "ROM", weekend)).toBeNull();
    expect(idx.calendar("LON", "ROM", "2027-03-12", "2027-03-12", 3)[0].quote).toBeNull();
  });

  it("takes the cheapest trip within a day of the weekend's length", () => {
    const idx = new FareIndex([
      quote("2027-03-12", 30, { returnDate: "2027-03-26" }),
      quote("2027-03-12", 70, { returnDate: "2027-03-16" }),
      quote("2027-03-12", 65, { returnDate: "2027-03-14" }),
    ]);
    expect(idx.forWindow("LON", "ROM", weekend)?.price).toBe(65);
    // With no end date, any length counts, as before.
    expect(idx.forWindow("LON", "ROM", { start: "2027-03-12" })?.price).toBe(30);
  });

  it("compares a weekend fare with the usual for weekends, not for long trips", () => {
    const fridays = ["2027-03-05", "2027-03-19", "2027-03-26"].flatMap((d, i) => [
      quote(d, 100 + i * 10, { returnDate: addDays(d, 3) }),
      quote(d, 40, { returnDate: addDays(d, 14) }),
    ]);
    const deal = new FareIndex([...fridays, quote("2027-03-12", 80, { returnDate: "2027-03-15" })]).dealFor("LON", "ROM", weekend)!;
    expect(deal.usual).toBe(105); // the middle of 80, 100, 110 and 120; the €40 fortnights don't count
    expect(deal.good).toBe(true);
  });
});
