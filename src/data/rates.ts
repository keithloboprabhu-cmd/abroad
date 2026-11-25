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
  // Fetched 2026-11-25 so guide prices in other currencies can be converted.
  // From Frankfurter (ECB reference rates):
  NOK: 10.78,
  ISK: 137.2,
  RON: 5.343,
  TRY: 55.42,
  JPY: 174.22,
  KRW: 1471.19,
  CNY: 7.3,
  HKD: 8.571,
  SGD: 1.413,
  THB: 37.32,
  IDR: 20055.72,
  MYR: 4.505,
  AUD: 1.664,
  NZD: 2.005,
  MXN: 21.54,
  BRL: 6.453,
  ZAR: 19.35,
  // Not published by the ECB; from open.er-api.com:
  RSD: 117.67,
  MAD: 10.95,
  JOD: 0.777,
  TWD: 36.03,
  VND: 28239,
  CRC: 488.76,
  ARS: 1744.75,
  CLP: 1111.76,
  PEN: 3.806,
  COP: 3849.25,
  GHS: 13.0,
  KES: 142.5,
  XOF: 655.957,
  TZS: 2894.88,
};

/** Currencies offered for a budget or an expense. Guides may quote others. */
export const CURRENCIES = ["EUR", "USD", "GBP", "CHF", "DKK", "SEK", "CZK", "HUF", "PLN"];

const SYMBOL: Record<string, string> = { EUR: "€", USD: "$", GBP: "£" };

/** "$1,240" or "CHF 80". Whole units; budgets do not need cents. */
export function money(amount: number, currency: string): string {
  const n = Math.round(amount).toLocaleString("en-US");
  const sym = SYMBOL[currency];
  if (!sym) return `${currency} ${n}`;
  return amount < 0 ? `-${sym}${n.replace("-", "")}` : `${sym}${n}`;
}
