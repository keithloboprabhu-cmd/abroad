/**
 * Budget math. Everything is converted into the budget's currency first.
 *
 *   discretionary = total - fixed costs
 *   safe spend per weekend = (total - fixed - spent - planned) / free windows remaining
 *
 * "Planned" is what is still to pay on trips you have committed to (planned
 * or booked): the estimate minus what you have already logged against the
 * trip. Logged expenses replace the estimate as they come in, so nothing is
 * counted twice, and a finished trip counts only what you actually spent.
 */
import type { Budget, Expense, ISODate, TravelWindow, Trip } from "./model";

/** Units of each currency per 1 EUR, as published by the ECB. */
export type Rates = Record<string, number>;

/** Converts between any two currencies in the table. Unknown currencies pass through unchanged. */
export function convert(amount: number, from: string, to: string, rates: Rates): number {
  if (from === to) return amount;
  const f = rates[from];
  const t = rates[to];
  if (!f || !t) return amount;
  return (amount / f) * t;
}

export interface BudgetInput {
  budget: Budget;
  expenses: Expense[];
  trips: Trip[];
  windows: TravelWindow[];
  rates: Rates;
  /** The app's estimate for a trip, in the budget currency, when you have not set your own. */
  estimateFor: (trip: Trip) => number;
  today: ISODate;
}

export interface BudgetSummary {
  total: number;
  fixed: number;
  /** total - fixed: what is yours to spend. */
  discretionary: number;
  /** Everything logged so far. */
  spent: number;
  /** What is still to pay on committed trips: estimates minus what is already logged. */
  planned: number;
  /** discretionary - spent - planned. Can go negative. */
  left: number;
  /** Windows still ahead with no committed trip. */
  freeWindowsLeft: number;
  /** What you can spend on each remaining free window. Null when none remain. */
  safeSpend: number | null;
  /** Logged spend per trip window. */
  spentByWindow: Record<string, number>;
}

const isCommitted = (t: Trip) => t.status === "planned" || t.status === "booked" || t.status === "done";

export function summarize(input: BudgetInput): BudgetSummary {
  const { budget, expenses, trips, windows, rates, today } = input;
  const to = budget.currency;

  const fixed = budget.fixed.reduce((sum, f) => sum + convert(f.amount, f.currency, to, rates), 0);
  const spentByWindow: Record<string, number> = {};
  let spent = 0;
  for (const e of expenses) {
    const amount = convert(e.amount, e.currency, to, rates);
    spent += amount;
    if (e.windowId) spentByWindow[e.windowId] = (spentByWindow[e.windowId] ?? 0) + amount;
  }

  // Logged expenses eat into a trip's estimate: only what is still to pay is
  // set aside. Once the trip is done, only what you actually spent counts.
  let planned = 0;
  for (const t of trips) {
    if (!isCommitted(t) || t.status === "done") continue;
    const estimate = t.estimatedCost ?? input.estimateFor(t);
    planned += Math.max(0, estimate - (spentByWindow[t.windowId] ?? 0));
  }

  const committed = new Set(trips.filter(isCommitted).map((t) => t.windowId));
  const freeWindowsLeft = windows.filter((w) => w.end >= today && !committed.has(w.id)).length;

  const discretionary = budget.total - fixed;
  const left = discretionary - spent - planned;
  return {
    total: budget.total,
    fixed,
    discretionary,
    spent,
    planned,
    left,
    freeWindowsLeft,
    safeSpend: freeWindowsLeft > 0 ? Math.max(0, left) / freeWindowsLeft : null,
    spentByWindow,
  };
}

/** How far a cost is over the safe spend, as a whole percent. 0 when it fits. */
export function overSafeSpend(cost: number, safeSpend: number | null): number {
  if (safeSpend === null || safeSpend <= 0 || cost <= safeSpend) return 0;
  return Math.round(((cost - safeSpend) / safeSpend) * 100);
}

export interface BurnPoint {
  date: ISODate;
  /** Discretionary money left at the end of that day. */
  left: number;
}

/**
 * Money left over time: one point at the start, then one per day that had
 * spending, ending today. Draw it against a straight line to zero to see
 * whether you are ahead or behind.
 */
export function burnDown(discretionary: number, expenses: Expense[], currency: string, rates: Rates, start: ISODate, today: ISODate): BurnPoint[] {
  const byDay = new Map<ISODate, number>();
  for (const e of expenses) {
    const day = e.date < start ? start : e.date;
    byDay.set(day, (byDay.get(day) ?? 0) + convert(e.amount, e.currency, currency, rates));
  }
  const points: BurnPoint[] = [{ date: start, left: discretionary - (byDay.get(start) ?? 0) }];
  let left = points[0].left;
  for (const day of [...byDay.keys()].sort()) {
    if (day === start) continue;
    left -= byDay.get(day)!;
    points.push({ date: day, left });
  }
  const last = points[points.length - 1];
  if (today > last.date) points.push({ date: today, left });
  return points;
}
