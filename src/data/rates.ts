import type { Rates } from "@/lib/budget";

/**
 * Sample exchange rates: units of each currency per 1 EUR. These stand in
 * until the Frankfurter (ECB) feed is cached through Supabase, and the UI
 * shows the date wherever a converted amount appears.
 */
export const ratesDate = "2026-11-20";

export const RATES: Rates = {
  EUR: 1,
  USD: 1.08,
  GBP: 0.86,
  CHF: 0.95,
  DKK: 7.46,
  SEK: 11.3,
  CZK: 25.2,
  HUF: 395,
  PLN: 4.3,
};

export const CURRENCIES = Object.keys(RATES);

const SYMBOL: Record<string, string> = { EUR: "€", USD: "$", GBP: "£" };

/** "$1,240" or "CHF 80". Whole units; budgets do not need cents. */
export function money(amount: number, currency: string): string {
  const n = Math.round(amount).toLocaleString("en-US");
  const sym = SYMBOL[currency];
  if (!sym) return `${currency} ${n}`;
  return amount < 0 ? `-${sym}${n.replace("-", "")}` : `${sym}${n}`;
}
