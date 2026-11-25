/**
 * Turns monthly climate into a comfort score and best / shoulder / avoid
 * months. The research pipeline uses this for cities nobody has reviewed yet,
 * and the optimizer uses the score for its weather part.
 */
import type { Climate } from "@kb/schema";

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** 1 between 18 and 27°C, falling to 0 at 0°C or 39°C. */
export function temperatureComfort(high: number): number {
  if (high >= 18 && high <= 27) return 1;
  return high < 18 ? clamp01(high / 18) : clamp01((39 - high) / 12);
}

/** 1 with 4 rainy days a month or fewer, falling to 0.35 at 20 or more. */
export function rainComfort(rainDays: number): number {
  return 1 - 0.65 * clamp01((rainDays - 4) / 16);
}

/** How pleasant a month is to be outdoors, 0 to 1. `month` is 0 for January. */
export function comfort(climate: Climate, month: number): number {
  return temperatureComfort(climate.high[month]) * rainComfort(climate.rain_days[month]);
}

export interface Seasons {
  /** Months as 1 to 12. */
  best: number[];
  shoulder: number[];
  avoid: number[];
}

/**
 * Best months score within 0.1 of the city's best month (and at least 0.75);
 * avoid months score under 0.35; the rest are shoulder. A city that is never
 * comfortable still gets its three best months, so there is always an answer.
 */
export function seasons(climate: Climate): Seasons {
  const scores = Array.from({ length: 12 }, (_, m) => comfort(climate, m));
  const top = Math.max(...scores);
  const out: Seasons = { best: [], shoulder: [], avoid: [] };
  scores.forEach((s, m) => {
    if (s >= Math.max(0.75, top - 0.1)) out.best.push(m + 1);
    else if (s < 0.35) out.avoid.push(m + 1);
    else out.shoulder.push(m + 1);
  });
  if (out.best.length === 0) {
    const ranked = scores.map((s, m) => ({ s, m: m + 1 })).sort((a, b) => b.s - a.s).slice(0, 3);
    out.best = ranked.map((r) => r.m).sort((a, b) => a - b);
    out.shoulder = out.shoulder.filter((m) => !out.best.includes(m));
    out.avoid = out.avoid.filter((m) => !out.best.includes(m));
  }
  return out;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "Warmest in July (31°C), coolest in January (12°C). Wettest in November (11 rainy days)." */
export function weatherSummary(climate: Climate): string {
  const at = (values: number[], pick: (...v: number[]) => number) => values.indexOf(pick(...values));
  const hot = at(climate.high, Math.max);
  const cold = at(climate.high, Math.min);
  const wet = at(climate.rain_days, Math.max);
  return (
    `Warmest in ${MONTHS[hot]} (${Math.round(climate.high[hot])}°C by day), coolest in ${MONTHS[cold]} (${Math.round(climate.high[cold])}°C). ` +
    `Wettest in ${MONTHS[wet]} (about ${Math.round(climate.rain_days[wet])} rainy days).`
  );
}
