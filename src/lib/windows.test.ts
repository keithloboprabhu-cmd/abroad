import { describe, expect, it } from "vitest";
import type { ClassMeeting, DatedEvent, TravelWindow } from "./model";
import {
  WEEKEND_SHAPES,
  classifyWindow,
  findConflicts,
  isValidWindow,
  resizeWindow,
  saturdaysIn,
  suggestWindows,
  weekendWindow,
} from "./windows";

// 2027-01-11 is a Monday; 2027-04-23 is a Friday.
const semester = { start: "2027-01-11", end: "2027-04-23" };

const cls = (weekdays: number[]): ClassMeeting => ({
  id: "c",
  name: "Class",
  weekdays,
  startTime: "10:00",
  endTime: "11:30",
});
const event = (kind: DatedEvent["kind"], start: string, end = start, name: string = kind): DatedEvent => ({
  id: `${kind}-${start}`,
  kind,
  name,
  start,
  end,
});
const win = (id: string, start: string, end: string): TravelWindow => ({
  id,
  start,
  end,
  type: "weekend",
  source: "user",
});

describe("weekends", () => {
  it("lists Saturdays whose weekend is inside the semester", () => {
    expect(saturdaysIn({ start: "2027-01-11", end: "2027-01-31" })).toEqual([
      "2027-01-16",
      "2027-01-23",
      "2027-01-30",
    ]);
    // A semester ending on a Saturday does not include that half weekend.
    expect(saturdaysIn({ start: "2027-01-11", end: "2027-01-23" })).toEqual(["2027-01-16"]);
  });

  it("builds a weekend window in the chosen shape", () => {
    expect(weekendWindow("2027-03-10", WEEKEND_SHAPES[2], semester)).toEqual({ start: "2027-03-13", end: "2027-03-14" });
    expect(weekendWindow("2027-03-10", WEEKEND_SHAPES[3], semester)).toEqual({ start: "2027-03-12", end: "2027-03-14" });
    expect(weekendWindow("2027-03-10", WEEKEND_SHAPES[5], semester)).toEqual({ start: "2027-03-11", end: "2027-03-15" });
  });

  it("clips a window to the semester and drops it if too short", () => {
    expect(weekendWindow("2027-04-21", WEEKEND_SHAPES[4], semester)).toBeNull();
    expect(weekendWindow("2027-01-12", WEEKEND_SHAPES[4], { start: "2027-01-16", end: "2027-04-23" })).toEqual({
      start: "2027-01-16",
      end: "2027-01-18",
    });
  });
});

describe("classifying and conflicts", () => {
  it("names windows by length", () => {
    expect(classifyWindow({ start: "2027-03-13", end: "2027-03-14" })).toBe("weekend");
    expect(classifyWindow({ start: "2027-03-12", end: "2027-03-14" })).toBe("long-weekend");
    expect(classifyWindow({ start: "2027-03-12", end: "2027-03-15" })).toBe("long-weekend");
    expect(classifyWindow({ start: "2027-03-11", end: "2027-03-15" })).toBe("break");
  });

  it("calls anything inside a named break a break", () => {
    const events = [event("break", "2027-02-15", "2027-02-19", "Reading week")];
    expect(classifyWindow({ start: "2027-02-13", end: "2027-02-15" }, events)).toBe("break");
  });

  it("flags exams but not breaks", () => {
    const events = [
      event("exam", "2027-03-15"),
      event("exam", "2027-03-20", "2027-03-21"),
      event("break", "2027-03-12", "2027-03-16"),
    ];
    expect(findConflicts({ start: "2027-03-12", end: "2027-03-15" }, events).map((e) => e.kind)).toEqual(["exam"]);
    expect(findConflicts({ start: "2027-03-05", end: "2027-03-07" }, events)).toEqual([]);
  });
});

describe("editing windows", () => {
  const w = { start: "2027-03-12", end: "2027-03-14" };

  it("stretches and shortens within 2 to 5 days", () => {
    expect(resizeWindow(w, "start", -1, semester, [])).toEqual({ start: "2027-03-11", end: "2027-03-14" });
    expect(resizeWindow(w, "end", 2, semester, [])).toEqual({ start: "2027-03-12", end: "2027-03-16" });
    expect(resizeWindow(w, "end", 3, semester, [])).toBeNull(); // 6 days
    expect(resizeWindow(w, "start", 1, semester, [])).toEqual({ start: "2027-03-13", end: "2027-03-14" });
    expect(resizeWindow(w, "start", 2, semester, [])).toBeNull(); // 1 day
  });

  it("refuses to overlap a neighbour or leave the semester", () => {
    const neighbour = { start: "2027-03-15", end: "2027-03-16" };
    expect(resizeWindow(w, "end", 1, semester, [neighbour])).toBeNull();
    expect(isValidWindow({ start: "2027-01-09", end: "2027-01-11" }, semester, [])).toBe(false);
    expect(isValidWindow({ start: "2027-04-22", end: "2027-04-24" }, semester, [])).toBe(false);
  });
});

describe("suggesting windows from classes", () => {
  it("finds Friday to Sunday when there is no Friday class", () => {
    const s = suggestWindows(semester, [cls([0, 1, 2, 3])], []);
    expect(s[0]).toMatchObject({ start: "2027-01-15", end: "2027-01-17", type: "long-weekend", reason: "No Friday class" });
    expect(s.every((x) => x.end <= semester.end && x.start >= semester.start)).toBe(true);
  });

  it("finds Friday to Monday when neither has class", () => {
    const s = suggestWindows(semester, [cls([1, 2, 3])], []);
    expect(s[0]).toMatchObject({ start: "2027-01-15", end: "2027-01-18", reason: "No Friday or Monday class" });
  });

  it("falls back to plain weekends with a full week of class", () => {
    const s = suggestWindows(semester, [cls([0, 1, 2, 3, 4])], []);
    expect(s[0]).toMatchObject({ start: "2027-01-16", end: "2027-01-17", type: "weekend", reason: "Weekend" });
  });

  it("with no classes yet, only stretches a weekend into a break", () => {
    const easter: DatedEvent = { id: "e", kind: "break", name: "Easter break", start: "2027-03-26", end: "2027-04-02" };
    const s = suggestWindows(semester, [], [easter]);
    expect(s.filter((x) => x.type !== "weekend").every((x) => x.start <= easter.end && x.end >= easter.start)).toBe(true);
    expect(s.find((x) => x.start === "2027-01-16")).toMatchObject({ end: "2027-01-17", type: "weekend" });
  });

  it("never suggests more than five days or overlapping windows", () => {
    const s = suggestWindows(semester, [], []);
    for (let i = 0; i < s.length; i++) {
      const days = (Date.parse(s[i].end) - Date.parse(s[i].start)) / 86400000 + 1;
      expect(days).toBeLessThanOrEqual(5);
      expect(days).toBeGreaterThanOrEqual(2);
      if (i > 0) expect(s[i].start > s[i - 1].end).toBe(true);
    }
  });

  it("skips a weekend with an exam and trims around a Friday exam", () => {
    const classes = [cls([0, 1, 2, 3])];
    const satExam = suggestWindows(semester, classes, [event("exam", "2027-01-16")]);
    expect(satExam.some((x) => x.start <= "2027-01-16" && x.end >= "2027-01-16")).toBe(false);
    const friExam = suggestWindows(semester, classes, [event("exam", "2027-01-15")]);
    expect(friExam[0]).toMatchObject({ start: "2027-01-16", end: "2027-01-17", reason: "Weekend" });
  });

  it("turns a break into windows on both sides", () => {
    const events = [event("break", "2027-02-15", "2027-02-19", "Reading week")];
    const s = suggestWindows(semester, [cls([0, 1, 2, 3, 4])], events);
    const inBreak = s.filter((x) => x.type === "break");
    expect(inBreak).toEqual([
      { start: "2027-02-13", end: "2027-02-17", type: "break", reason: "Reading week", stretches: undefined },
      { start: "2027-02-18", end: "2027-02-21", type: "break", reason: "Reading week", stretches: undefined },
    ]);
  });

  it("leaves out windows you already have and offers to stretch shorter ones", () => {
    const classes = [cls([0, 1, 2, 3])];
    const same = suggestWindows(semester, classes, [], [win("a", "2027-01-15", "2027-01-17")]);
    expect(same.some((x) => x.start === "2027-01-15")).toBe(false);

    const shorter = suggestWindows(semester, classes, [], [win("b", "2027-01-16", "2027-01-17")]);
    expect(shorter[0]).toMatchObject({ start: "2027-01-15", end: "2027-01-17", stretches: "b" });

    const clashing = suggestWindows(semester, classes, [], [win("c", "2027-01-17", "2027-01-18")]);
    expect(clashing.some((x) => x.start === "2027-01-15")).toBe(false);
  });
});
