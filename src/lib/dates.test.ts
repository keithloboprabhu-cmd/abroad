import { describe, expect, it } from "vitest";
import {
  addDays,
  boardDate,
  diffDays,
  eachDay,
  formatRange,
  isISODate,
  rangesOverlap,
  spanDays,
  weekStart,
  weekday,
} from "./dates";

describe("dates", () => {
  it("adds days across months, years and leap days", () => {
    expect(addDays("2027-01-31", 1)).toBe("2027-02-01");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
  });

  it("is not thrown off by daylight saving", () => {
    // UK clocks change on 2027-03-28; a day is still a day.
    expect(addDays("2027-03-27", 2)).toBe("2027-03-29");
    expect(diffDays("2027-03-27", "2027-03-29")).toBe(2);
  });

  it("counts inclusive spans", () => {
    expect(spanDays("2027-03-12", "2027-03-15")).toBe(4);
    expect(spanDays("2027-03-12", "2027-03-12")).toBe(1);
  });

  it("numbers weekdays from Monday", () => {
    expect(weekday("2027-01-01")).toBe(4); // a Friday
    expect(weekday("2027-01-04")).toBe(0);
    expect(weekday("2027-01-03")).toBe(6);
    expect(weekStart("2027-01-03")).toBe("2026-12-28");
    expect(weekStart("2027-01-04")).toBe("2027-01-04");
  });

  it("lists days and detects overlap", () => {
    expect(eachDay("2027-02-27", "2027-03-01")).toEqual(["2027-02-27", "2027-02-28", "2027-03-01"]);
    expect(rangesOverlap("2027-03-12", "2027-03-14", "2027-03-14", "2027-03-16")).toBe(true);
    expect(rangesOverlap("2027-03-12", "2027-03-14", "2027-03-15", "2027-03-16")).toBe(false);
  });

  it("formats ranges for people and for the board", () => {
    expect(formatRange("2027-03-12", "2027-03-15")).toBe("Mar 12–15");
    expect(formatRange("2027-03-30", "2027-04-02")).toBe("Mar 30 – Apr 2");
    expect(formatRange("2027-03-15", "2027-03-15")).toBe("Mar 15");
    expect(boardDate("2027-03-12", "2027-03-15")).toBe("MAR 12–15");
    expect(boardDate("2027-02-05", "2027-02-07")).toHaveLength(9);
  });

  it("validates ISO dates", () => {
    expect(isISODate("2027-02-28")).toBe(true);
    expect(isISODate("2027-02-30")).toBe(false);
    expect(isISODate("27-2-3")).toBe(false);
  });
});
