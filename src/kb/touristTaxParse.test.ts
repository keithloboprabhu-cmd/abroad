import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TouristTaxRule, type CityRecord } from "@kb/schema";
import { touristTax } from "./touristTax";
import { parseTouristTax } from "./touristTaxParse";

const city = (id: string) => JSON.parse(readFileSync(`data/cities/${id}.json`, "utf8")) as CityRecord;
const ruleOf = (id: string) => {
  const parsed = parseTouristTax(city(id).costs.tourist_tax.summary);
  if (parsed.kind !== "rule") throw new Error(`${id}: ${parsed.kind}`);
  return TouristTaxRule.parse(parsed.rule);
};

describe("parseTouristTax on the sample cities", () => {
  it("Amsterdam: 12.5% of the room price", () => {
    expect(ruleOf("amsterdam")).toMatchObject({ type: "percent_of_room", percent: 12.5 });
    expect(touristTax(ruleOf("amsterdam"), { nights: 2, nightlyRate: 40 })).toBe(10);
  });

  it("Edinburgh: 5%, capped at 5 nights", () => {
    expect(ruleOf("edinburgh")).toMatchObject({ type: "percent_capped", percent: 5, max_nights: 5 });
    expect(touristTax(ruleOf("edinburgh"), { nights: 7, nightlyRate: 30 })).toBe(7.5);
  });

  it("Florence: hostels EUR 4, for up to 7 nights", () => {
    const rule = ruleOf("florence");
    expect(rule).toMatchObject({ type: "per_person_night", amount: 4, max_nights: 7 });
    expect(rule.type === "per_person_night" && rule.by_accommodation_type).toMatchObject({ hostel: 4, hotel_1: 3.5, hotel_3: 6, hotel_5: 8, rental: 6 });
    expect(touristTax(rule, { nights: 9, nightlyRate: 35, accommodationType: "hostel" })).toBe(28);
  });

  it("Barcelona: about EUR 6 a night in hostels", () => {
    const rule = ruleOf("barcelona");
    expect(rule).toMatchObject({ type: "per_person_night", amount: 6 });
    expect(rule.type === "per_person_night" && rule.by_accommodation_type).toMatchObject({ hostel: 6, hotel_4: 8.4, rental: 9.5, hotel_5: 12 });
  });

  it("Paris: hostels and 1-star EUR 2.60", () => {
    const rule = ruleOf("paris");
    expect(rule).toMatchObject({ type: "per_person_night", amount: 2.6 });
    expect(rule.type === "per_person_night" && rule.by_accommodation_type).toMatchObject({ hostel: 2.6, hotel_1: 2.6, hotel_2: 3.25, hotel_3: 5.53 });
    expect(touristTax(rule, { nights: 2, nightlyRate: 60, accommodationType: "hotel_1" })).toBe(5.2);
  });

  it("Berlin, Prague, Lisbon, Rome and London", () => {
    expect(ruleOf("berlin")).toEqual({ type: "percent_of_room", percent: 7.5 });
    expect(ruleOf("prague")).toEqual({ type: "per_person_night", amount: 50 });
    expect(parseTouristTax(city("prague").costs.tourist_tax.summary)).toMatchObject({ currency: "CZK" });
    expect(ruleOf("lisbon")).toEqual({ type: "per_person_night", amount: 4 });
    expect(ruleOf("rome")).toMatchObject({ type: "per_person_night", amount: 3, max_nights: 10 });
    expect(parseTouristTax(city("london").costs.tourist_tax.summary)).toEqual({ kind: "none" });
  });
});

describe("parseTouristTax", () => {
  it("reads a money cap on a percentage", () => {
    expect(parseTouristTax("5% of the room price, capped at EUR 10 per night.")).toEqual({
      kind: "rule",
      currency: "EUR",
      rule: { type: "percent_capped", percent: 5, cap: 10 },
    });
  });

  it("says so when it cannot read the sentence", () => {
    expect(parseTouristTax("Varies by district; ask your host.")).toEqual({ kind: "unparsed" });
  });
});

describe("a tax with a start date", () => {
  it("reads the date and charges nothing before it (Glasgow)", () => {
    const parsed = parseTouristTax(city("glasgow").costs.tourist_tax.summary);
    expect(parsed).toMatchObject({ kind: "rule", rule: { type: "percent_of_room", percent: 5, starts_on: "2027-01-25" } });
    if (parsed.kind !== "rule") return;
    expect(touristTax(parsed.rule, { nights: 2, nightlyRate: 30, date: "2027-01-22" })).toBe(0);
    expect(touristTax(parsed.rule, { nights: 2, nightlyRate: 30, date: "2027-02-05" })).toBe(3);
    // With no date given, the tax is assumed to apply.
    expect(touristTax(parsed.rule, { nights: 2, nightlyRate: 30 })).toBe(3);
  });

  it("keeps Edinburgh's 24 July 2026 start", () => {
    expect(ruleOf("edinburgh")).toEqual({ type: "percent_capped", percent: 5, max_nights: 5, starts_on: "2026-07-24" });
  });
});

describe("a charge per room, not per person", () => {
  it("reads Manchester and Liverpool as per room", () => {
    expect(ruleOf("manchester")).toEqual({ type: "per_room_night", amount: 1 });
    expect(ruleOf("liverpool")).toEqual({ type: "per_room_night", amount: 2, starts_on: "2025-06-01" });
  });

  it("charges the room once, however many share it", () => {
    const rule = ruleOf("liverpool")!;
    expect(touristTax(rule, { nights: 3, people: 2, nightlyRate: 40 })).toBe(6);
    expect(touristTax(rule, { nights: 3, people: 4, rooms: 2, nightlyRate: 40 })).toBe(12);
  });

  it("reads either word order", () => {
    expect(parseTouristTax("GBP 2 per room per night.")).toMatchObject({ kind: "rule", currency: "GBP", rule: { type: "per_room_night", amount: 2 } });
  });
});

describe("a grid charged by the room (Greece)", () => {
  it("keeps the star rates and charges them per room", () => {
    const rule = ruleOf("athens");
    expect(rule).toMatchObject({ type: "per_room_night", amount: 2, by_accommodation_type: { hotel_3: 5, rental: 8 } });
    expect(touristTax(rule, { nights: 2, people: 3, nightlyRate: 30, accommodationType: "rental" })).toBe(16);
  });
});

describe("announced rate changes", () => {
  it("applies Riga's doubling from 1 January 2027", () => {
    const rule = ruleOf("riga");
    expect(rule.changes).toEqual([{ from: "2027-01-01", amount: 2 }]);
    expect(touristTax(rule, { nights: 3, nightlyRate: 20, date: "2026-12-10" })).toBe(3);
    expect(touristTax(rule, { nights: 3, nightlyRate: 20, date: "2027-02-10" })).toBe(6);
  });

  it("applies Vienna's 8% from 1 July 2027 and Amsterdam's 16% in 2027", () => {
    expect(touristTax(ruleOf("vienna"), { nights: 2, nightlyRate: 50, date: "2027-03-01" })).toBe(5);
    expect(touristTax(ruleOf("vienna"), { nights: 2, nightlyRate: 50, date: "2027-08-01" })).toBe(8);
    expect(ruleOf("amsterdam").changes).toEqual([{ from: "2027-01-01", percent: 16 }]);
  });

  it("puts Istanbul back to 2% on 1 January 2027", () => {
    expect(ruleOf("istanbul")).toMatchObject({ percent: 1, changes: [{ from: "2027-01-01", percent: 2 }] });
  });

  it("does not read a change to a legal maximum as the tax's start (Gdańsk)", () => {
    const rule = ruleOf("gdansk");
    expect(rule.starts_on).toBeUndefined();
    expect(rule.changes).toBeUndefined();
    expect(touristTax(rule, { nights: 2, nightlyRate: 60, date: "2026-12-01" })).toBe(6.92);
  });
});
