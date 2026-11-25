import { describe, expect, it } from "vitest";
import type { Climate } from "@kb/schema";
import { comfort, rainComfort, seasons, temperatureComfort, weatherSummary } from "./climate";

const climate = (high: number[], rain: number[]): Climate => ({
  high,
  low: high.map((h) => h - 8),
  rain_days: rain,
  sun_hours: Array(12).fill(6),
});

// Roughly Rome: mild winters, hot dry summers, wet autumn.
const rome = climate([13, 14, 17, 20, 24, 29, 32, 32, 27, 23, 17, 13], [8, 8, 8, 9, 6, 3, 2, 3, 6, 9, 11, 10]);
// Roughly Reykjavik: cool all year.
const reykjavik = climate([2, 3, 4, 7, 10, 13, 15, 14, 11, 7, 4, 2], [14, 13, 14, 12, 10, 10, 10, 12, 14, 15, 13, 14]);

describe("comfort", () => {
  it("is highest for warm, dry months", () => {
    expect(temperatureComfort(22)).toBe(1);
    expect(temperatureComfort(9)).toBe(0.5);
    expect(temperatureComfort(33)).toBe(0.5);
    expect(rainComfort(3)).toBe(1);
    expect(rainComfort(20)).toBeCloseTo(0.35, 10);
    expect(comfort(rome, 4)).toBeGreaterThan(comfort(rome, 0));
    expect(comfort(rome, 4)).toBeGreaterThan(comfort(rome, 7));
  });
});

describe("seasons", () => {
  it("picks spring and autumn for a hot-summer city", () => {
    const s = seasons(rome);
    expect(s.best).toEqual(expect.arrayContaining([5, 9]));
    expect(s.best).not.toContain(1);
    expect(s.best).not.toContain(8);
  });

  it("still names the best months of a city that is never warm", () => {
    const s = seasons(reykjavik);
    expect(s.best).toEqual([6, 7, 8]);
    expect(s.avoid).toEqual(expect.arrayContaining([1, 2, 12]));
  });

  it("puts every month in exactly one group", () => {
    for (const c of [rome, reykjavik]) {
      const s = seasons(c);
      expect([...s.best, ...s.shoulder, ...s.avoid].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    }
  });
});

describe("weatherSummary", () => {
  it("names the warmest, coolest and wettest months", () => {
    expect(weatherSummary(rome)).toBe(
      "Warmest in July (32°C by day), coolest in January (13°C). Wettest in November (about 11 rainy days).",
    );
  });
});
