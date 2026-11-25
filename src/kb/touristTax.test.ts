import { describe, expect, it } from "vitest";
import { TouristTaxRule } from "@kb/schema";
import { describeTax, touristTax } from "./touristTax";

const rule = (r: unknown) => TouristTaxRule.parse(r);

describe("touristTax", () => {
  it("Amsterdam: 12.5% of the room price", () => {
    const amsterdam = rule({ type: "percent_of_room", percent: 12.5 });
    expect(touristTax(amsterdam, { nights: 3, nightlyRate: 40 })).toBe(15);
    expect(describeTax(amsterdam, "€")).toBe("12.5% of the room price");
  });

  it("Edinburgh: 5%, charged on the first 5 nights only", () => {
    const edinburgh = rule({ type: "percent_capped", percent: 5, max_nights: 5 });
    expect(touristTax(edinburgh, { nights: 3, nightlyRate: 30 })).toBe(4.5);
    expect(touristTax(edinburgh, { nights: 8, nightlyRate: 30 })).toBe(7.5);
  });

  it("Florence: a hostel pays €4 a night for up to 7 nights", () => {
    const florence = rule({
      type: "per_person_night",
      amount: 6,
      max_nights: 7,
      by_accommodation_type: { hostel: 4, hotel_3: 6, hotel_5: 8 },
    });
    expect(touristTax(florence, { nights: 2, nightlyRate: 35, accommodationType: "hostel" })).toBe(8);
    expect(touristTax(florence, { nights: 10, nightlyRate: 35, accommodationType: "hostel" })).toBe(28);
    expect(describeTax(florence, "€", "hostel")).toBe("€4 a person a night, for up to 7 nights");
  });

  it("Barcelona: a hostel pays about €6 a night", () => {
    const barcelona = rule({ type: "per_person_night", amount: 6, max_nights: 7, by_accommodation_type: { hostel: 6 } });
    expect(touristTax(barcelona, { nights: 3, nightlyRate: 40, accommodationType: "hostel" })).toBe(18);
  });

  it("Paris: a 1-star hotel pays €2.60 a night", () => {
    const paris = rule({ type: "per_person_night", amount: 2.6, by_accommodation_type: { hotel_1: 2.6, hotel_3: 5.2 } });
    expect(touristTax(paris, { nights: 2, nightlyRate: 60, accommodationType: "hotel_1" })).toBe(5.2);
    expect(touristTax(paris, { nights: 2, people: 2, nightlyRate: 60, accommodationType: "hotel_1" })).toBe(10.4);
  });

  it("falls back to the base amount for an unknown kind of stay", () => {
    const r = rule({ type: "per_person_night", amount: 3, by_accommodation_type: { hostel: 1 } });
    expect(touristTax(r, { nights: 2, nightlyRate: 20, accommodationType: "campsite" })).toBe(6);
  });

  it("caps a percentage tax per night", () => {
    const r = rule({ type: "percent_capped", percent: 5, cap: 2 });
    expect(touristTax(r, { nights: 2, nightlyRate: 100 })).toBe(4);
  });

  it("is zero with no rule or no nights", () => {
    expect(touristTax(null, { nights: 3, nightlyRate: 40 })).toBe(0);
    expect(touristTax(rule({ type: "percent_of_room", percent: 10 }), { nights: 0, nightlyRate: 40 })).toBe(0);
  });

  it("rejects a rule with no rate", () => {
    expect(TouristTaxRule.safeParse({ type: "percent_of_room" }).success).toBe(false);
  });
});
