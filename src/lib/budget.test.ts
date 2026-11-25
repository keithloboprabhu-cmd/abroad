import { describe, expect, it } from "vitest";
import { burnDown, convert, overSafeSpend, summarize, type BudgetInput } from "./budget";
import type { Expense, TravelWindow, Trip } from "./model";

const rates = { EUR: 1, USD: 1.1, GBP: 0.85 };

const win = (id: string, start: string, end: string): TravelWindow => ({ id, start, end, type: "weekend", source: "user" });
const windows = [
  win("w1", "2027-01-22", "2027-01-24"),
  win("w2", "2027-02-05", "2027-02-07"),
  win("w3", "2027-02-19", "2027-02-21"),
  win("w4", "2027-03-12", "2027-03-15"),
];
const trip = (windowId: string, status: Trip["status"], estimatedCost?: number): Trip => ({
  id: windowId,
  windowId,
  cityId: "rome",
  status,
  estimatedCost,
});
const expense = (amount: number, currency: string, date: string, windowId?: string): Expense => ({
  id: `${date}-${amount}`,
  amount,
  currency,
  category: "other",
  date,
  note: "",
  windowId,
});

const base = (over: Partial<BudgetInput> = {}): BudgetInput => ({
  budget: { total: 5000, currency: "USD", fixed: [{ id: "f", name: "Phone", amount: 200, currency: "USD" }] },
  expenses: [],
  trips: [],
  windows,
  rates,
  estimateFor: () => 300,
  today: "2027-01-11",
  ...over,
});

describe("currency", () => {
  it("converts through EUR", () => {
    expect(convert(100, "EUR", "USD", rates)).toBeCloseTo(110);
    expect(convert(110, "USD", "EUR", rates)).toBeCloseTo(100);
    expect(convert(85, "GBP", "USD", rates)).toBeCloseTo(110);
    expect(convert(50, "USD", "USD", rates)).toBe(50);
  });

  it("passes unknown currencies through rather than guessing", () => {
    expect(convert(50, "XYZ", "USD", rates)).toBe(50);
  });
});

describe("safe spend", () => {
  it("splits what is left across the free windows", () => {
    const s = summarize(base());
    expect(s.discretionary).toBe(4800);
    expect(s.freeWindowsLeft).toBe(4);
    expect(s.safeSpend).toBe(1200);
  });

  it("converts fixed costs and expenses into the budget currency", () => {
    const s = summarize(
      base({
        budget: { total: 5000, currency: "USD", fixed: [{ id: "f", name: "Transit pass", amount: 85, currency: "GBP" }] },
        expenses: [expense(100, "EUR", "2027-01-15")],
      }),
    );
    expect(s.fixed).toBeCloseTo(110);
    expect(s.spent).toBeCloseTo(110);
  });

  it("sets aside estimates for planned and booked trips, but not ideas", () => {
    const s = summarize(base({ trips: [trip("w1", "booked", 400), trip("w2", "planned"), trip("w3", "idea", 999)] }));
    expect(s.planned).toBe(700); // 400 of your own estimate + 300 from the app
    expect(s.freeWindowsLeft).toBe(2); // w3 (still an idea) and w4
    expect(s.safeSpend).toBe((4800 - 700) / 2);
  });

  it("replaces a trip's estimate with logged expenses as they come in", () => {
    const trips = [trip("w1", "booked", 400)];
    const before = summarize(base({ trips }));
    const after = summarize(base({ trips, expenses: [expense(250, "USD", "2027-01-20", "w1")] }));
    expect(before.planned).toBe(400);
    expect(after.spent).toBe(250);
    expect(after.planned).toBe(150); // the rest of the estimate is still set aside
    expect(after.spentByWindow.w1).toBe(250);
    expect(after.left).toBe(before.left); // nothing counted twice

    // Spending past the estimate does not make "planned" negative.
    const over = summarize(base({ trips, expenses: [expense(520, "USD", "2027-01-20", "w1")] }));
    expect(over.planned).toBe(0);
    expect(over.left).toBe(before.left - 120);
  });

  it("stops counting an estimate once the trip is done", () => {
    const s = summarize(base({ trips: [trip("w1", "done", 400)] }));
    expect(s.planned).toBe(0);
  });

  it("ignores windows that have passed", () => {
    const s = summarize(base({ today: "2027-02-10" }));
    expect(s.freeWindowsLeft).toBe(2);
    expect(s.safeSpend).toBe(2400);
  });

  it("never reports a negative safe spend, and none at all with no windows left", () => {
    const broke = summarize(base({ expenses: [expense(6000, "USD", "2027-01-12")] }));
    expect(broke.left).toBeLessThan(0);
    expect(broke.safeSpend).toBe(0);
    expect(summarize(base({ today: "2027-06-01" })).safeSpend).toBeNull();
  });

  it("says how far over the safe spend a trip is", () => {
    expect(overSafeSpend(336, 300)).toBe(12);
    expect(overSafeSpend(250, 300)).toBe(0);
    expect(overSafeSpend(250, null)).toBe(0);
  });
});

describe("burn-down", () => {
  it("steps down on each day with spending and ends today", () => {
    const points = burnDown(
      1000,
      [expense(100, "USD", "2027-01-20"), expense(50, "USD", "2027-01-20"), expense(110, "USD", "2027-02-03")],
      "USD",
      rates,
      "2027-01-11",
      "2027-02-10",
    );
    expect(points).toEqual([
      { date: "2027-01-11", left: 1000 },
      { date: "2027-01-20", left: 850 },
      { date: "2027-02-03", left: 740 },
      { date: "2027-02-10", left: 740 },
    ]);
  });

  it("counts spending from before the semester on day one", () => {
    const points = burnDown(1000, [expense(200, "USD", "2026-12-20")], "USD", rates, "2027-01-11", "2027-01-11");
    expect(points).toEqual([{ date: "2027-01-11", left: 800 }]);
  });
});
