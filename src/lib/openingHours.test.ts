import { describe, expect, it } from "vitest";
import { clock, clockOf, clockText, closedOn, describeDay, hhmm, nextFit, openFor, parseHours, spansOn, toMinutes } from "./openingHours";

// 2026-12-07 is a Monday.
const MON = "2026-12-07";
const TUE = "2026-12-08";
const SAT = "2026-12-12";

describe("parseHours", () => {
  it("reads the Accademia's hours, closed Mondays and Christmas", () => {
    const h = parseHours("Tu-Su 08:15-18:50; Mo off; Jan 01 off; Dec 25 off")!;
    expect(closedOn(h, MON)).toBe(true);
    expect(describeDay(h, TUE)).toBe("8:15 am to 6:50 pm");
    expect(closedOn(h, "2026-12-25")).toBe(true);
    expect(openFor(h, TUE, toMinutes("09:00"), toMinutes("11:00"))).toBe(true);
    expect(openFor(h, TUE, toMinutes("18:00"), toMinutes("19:00"))).toBe(false);
  });

  it("reads split days and comma lists", () => {
    const h = parseHours("Mo,We,Fr 09:00-12:00,14:00-18:00")!;
    expect(spansOn(h, MON)).toEqual([
      [540, 720],
      [840, 1080],
    ]);
    expect(closedOn(h, TUE)).toBe(true);
    expect(nextFit(h, MON, toMinutes("11:00"), 90)).toBe(840);
  });

  it("reads seasons", () => {
    const h = parseHours("Apr-Oct 09:00-19:00; Nov-Mar 09:00-17:00")!;
    expect(describeDay(h, MON)).toBe("9:00 am to 5:00 pm");
    expect(describeDay(h, "2027-06-07")).toBe("9:00 am to 7:00 pm");
  });

  it("carries a late night past midnight into the next morning", () => {
    const h = parseHours("Mo-Sa 17:30-02:00")!;
    expect(openFor(h, MON, toMinutes("23:00"), toMinutes("25:30"))).toBe(true);
    expect(spansOn(h, TUE)[0]).toEqual([0, 120]);
  });

  it("reads bare times, 24/7 and a wrapping day range", () => {
    expect(describeDay(parseHours("10:00-20:00")!, SAT)).toBe("10:00 am to 8:00 pm");
    expect(describeDay(parseHours("24/7")!, SAT)).toBe("Open 24 hours");
    const weekend = parseHours("Sa-Mo 10:00-16:00")!;
    expect(closedOn(weekend, MON)).toBe(false);
    expect(closedOn(weekend, TUE)).toBe(true);
  });

  it("ignores public-holiday rules rather than failing", () => {
    const h = parseHours("Mo-Fr 08:00-20:00; PH off")!;
    expect(closedOn(h, MON)).toBe(false);
  });

  it("gives up on what it cannot read", () => {
    expect(parseHours("sunrise-sunset")).toBeNull();
    expect(parseHours("by appointment")).toBeNull();
    expect(parseHours("")).toBeNull();
  });

  it("formats clock times", () => {
    expect(hhmm(510)).toBe("08:30");
    expect(hhmm(1500)).toBe("01:00");
    expect(toMinutes("18:50")).toBe(1130);
  });

  it("shows times on a 12-hour clock with am and pm", () => {
    expect(clock(570)).toBe("9:30 am");
    expect(clock(720)).toBe("12:00 pm");
    expect(clock(0)).toBe("12:00 am");
    expect(clock(1130)).toBe("6:50 pm");
    expect(clockOf("07:10")).toBe("7:10 am");
    expect(clockOf("soon")).toBe("soon");
    expect(clockText("Mo-Sa 08:30-19:15; Su off")).toBe("Mo-Sa 8:30 am-7:15 pm; Su off");
  });
});
