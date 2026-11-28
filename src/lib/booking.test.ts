import { describe, expect, it } from "vitest";
import { CITIES } from "@/data/cities";
import { cachedFares, friendsHosting, legLine, mapsLink, searchAll, typicalPrices, type StaySource } from "./booking";
import { FareIndex } from "./fares";
import type { FareQuote } from "./model";

const london = CITIES.london;
const rome = CITIES.rome;

const quote = (departDate: string, price: number): FareQuote => ({
  origin: london.code,
  destination: rome.code,
  departDate,
  returnDate: "2027-03-15",
  price,
  currency: "EUR",
  fetchedAt: "2027-03-01T03:00:00Z",
});

describe("booking sources", () => {
  it("lists a week of departure days from the fare cache, keeping the trip length", async () => {
    const fares = new FareIndex([quote("2027-03-12", 89)]);
    const options = await cachedFares(fares).search({ home: london, city: rome, depart: "2027-03-12", back: "2027-03-15" });
    expect(options).toHaveLength(7);
    const exact = options.find((o) => o.depart === "2027-03-12")!;
    expect(exact.price).toBe(89);
    expect(exact.back).toBe("2027-03-15");
    expect(exact.sample).toBe(true);
    expect(exact.prefill.out).toEqual({ from: london.code, to: rome.code, date: "2027-03-12" });
    // A day with no cached fare says so rather than inventing a price.
    expect(options.find((o) => o.depart === "2027-03-09")!.price).toBeNull();
  });

  it("offers only friends who said they can host", async () => {
    const friend = (id: string, canHost: boolean) => ({ friend: { id, name: id, programCityId: "rome", canHost }, cityId: "rome", presence: null, canHost });
    const options = await friendsHosting.search({ city: rome, checkIn: "2027-03-12", checkOut: "2027-03-15", friends: [friend("Sam", true), friend("Ava", false)] });
    expect(options.map((o) => o.name)).toEqual(["Stay with Sam"]);
    expect(options[0].prefill).toMatchObject({ kind: "friend", friendId: "Sam" });
    expect(options[0].perNight).toBeNull();
  });

  it("prices neighborhoods as a guide with links that carry the dates", async () => {
    const options = await typicalPrices.search({ city: rome, checkIn: "2027-03-12", checkOut: "2027-03-15", friends: [] });
    expect(options.length).toBeGreaterThan(0);
    expect(options.every((o) => o.sample && o.bandId)).toBe(true);
    expect(options[0].links.some((l) => l.url.includes("2027-03-12"))).toBe(true);
  });

  it("keeps what answers when one source fails", async () => {
    const broken: StaySource = { id: "broken", name: "Broken", search: () => Promise.reject(new Error("down")) };
    const options = await searchAll([broken, typicalPrices], { city: rome, checkIn: "2027-03-12", checkOut: "2027-03-15", friends: [] });
    expect(options.length).toBeGreaterThan(0);
  });

  it("writes a saved leg as one line, leaving out what is not known", () => {
    expect(legLine({ date: "2027-03-12", departs: "07:10", arrives: "10:45" })).toBe("Fri Mar 12, 7:10 am → 10:45 am");
    expect(legLine({ date: "2027-03-12", arrives: "10:45" })).toBe("Fri Mar 12, lands 10:45 am");
    expect(legLine({ date: "2027-03-12" })).toBe("Fri Mar 12");
  });

  it("links an address to the maps app with the city added", () => {
    expect(mapsLink("Via dei Serpenti 12", rome)).toBe("https://www.google.com/maps/search/?api=1&query=Via%20dei%20Serpenti%2012%2C%20Rome");
  });
});
