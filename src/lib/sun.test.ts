import { describe, expect, it } from "vitest";
import { localToUtc, sunsetLocal } from "./sun";

const within = (got: number | null, h: number, m: number, slack = 5) => {
  expect(got).not.toBeNull();
  expect(Math.abs(got! - (h * 60 + m))).toBeLessThanOrEqual(slack);
};

describe("sunsetLocal", () => {
  // Expected times are rough almanac values; the check allows five minutes either way.
  it("matches published sunsets", () => {
    within(sunsetLocal("2027-03-15", 41.9, 12.5, "Europe/Rome"), 18, 14);
    within(sunsetLocal("2027-06-21", 51.51, -0.13, "Europe/London"), 21, 21);
    within(sunsetLocal("2027-01-10", -36.85, 174.76, "Pacific/Auckland"), 20, 42);
    within(sunsetLocal("2027-02-01", 19.43, -99.13, "America/Mexico_City"), 18, 29);
    within(sunsetLocal("2026-12-21", 64.15, -21.94, "Atlantic/Reykjavik"), 15, 30);
  });
  it("is null when the sun does not set", () => {
    expect(sunsetLocal("2027-06-21", 78.2, 15.6, "Arctic/Longyearbyen")).toBeNull();
  });
});

describe("localToUtc", () => {
  it("converts wall-clock times, past midnight and across a clock change", () => {
    expect(localToUtc("2027-03-15", 9 * 60, "Europe/Rome").toISOString()).toBe("2027-03-15T08:00:00.000Z");
    // Clocks go forward in Rome on 28 March 2027; 01:30 the next morning is still winter time.
    expect(localToUtc("2027-03-27", 25 * 60 + 30, "Europe/Rome").toISOString()).toBe("2027-03-28T00:30:00.000Z");
    expect(localToUtc("2027-07-01", 20 * 60, "Europe/Rome").toISOString()).toBe("2027-07-01T18:00:00.000Z");
  });
});
