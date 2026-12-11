/**
 * The planning context: one place that joins the saved semester with fares,
 * weather, lodging and exchange rates, so the optimizer, the trip planner and
 * the budget all work from the same numbers.
 */
import { CITIES } from "@/data/cities";
import { lodgingFor } from "@/data/places";
import { RATES } from "@/data/rates";
import { faresFetchedAt, sampleFareIndex, sampleHigh, weatherComfort } from "@/data/sample";
import { convert, summarize, type BudgetSummary } from "./budget";
import type { Deal, FareIndex } from "./fares";
import type { Budget, City, Expense, FareQuote, Friend, FriendPresence, ISODate, Semester, TravelPrefs, TravelWindow, Trip, WishlistItem } from "./model";
import { friendsIn } from "./friends";
import { liveFaresFrom } from "./liveFares";
import { daysNeeded, optimize, type BenchEntry, type OptimizeResult } from "./optimizer/optimize";
import type { ScoreParts, Weights } from "./optimizer/score";
import { touristTax } from "@/kb/touristTax";
import { cheapestBed, cheapestRoom, estimateTripCost, type CostBreakdown, type CostExtras } from "./tripCost";
import { orderWishlist } from "./wishlist";
import { windowDays } from "./windows";
import { tripCityIds } from "./model";

/** Today as a calendar day in the device's own time zone. */
export function todayISO(): ISODate {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export interface PlanState {
  semester: Semester | null;
  windows: TravelWindow[];
  wishlist: WishlistItem[];
  trips: Trip[];
  skipped: string[];
  weights: Weights;
  budget: Budget;
  expenses: Expense[];
  /** The demo runs on a fixed "today" so its past trips make sense. */
  clock: ISODate | null;
  /** How you like to travel; costs use your kind of stay. Defaults to a dorm bed. */
  prefs?: TravelPrefs;
  friends?: Friend[];
  presences?: FriendPresence[];
}

export interface PlanContext {
  home: City;
  today: ISODate;
  fares: FareIndex;
  /** "live" once the server's fare cache answers; "sample" until then, and always in the demo. */
  fareSource: "live" | "sample";
  /** When the newest fare was seen, as an ISO timestamp; null if no real fare has been seen yet. */
  faresSeen: string | null;
  quoteFor: (city: City, w: TravelWindow) => FareQuote | null;
  fareFor: (city: City, w: TravelWindow) => number | null;
  /** The weekend's fare against the route's usual price: is it a good deal? */
  dealFor: (city: City, w: TravelWindow) => Deal | null;
  highFor: (city: City, w: TravelWindow) => number;
  /** Estimated cost in EUR. `lodgingId` picks a neighborhood; otherwise the cheapest bed. */
  costFor: (city: City, w: TravelWindow, lodgingId?: string) => CostBreakdown;
  /** A trip's cost in the budget currency: your own estimate if you set one. */
  estimateFor: (trip: Trip) => number;
  /** True once a total budget has been entered. */
  hasBudget: boolean;
  summary: BudgetSummary;
  /** Safe spend per window in EUR, for comparing against trip costs. Null with no budget. */
  safeSpendEur: number | null;
}

const toEur = (amount: number, currency: string) => convert(amount, currency, "EUR", RATES);

/**
 * What the city's guide adds to a trip's cost, in EUR: the tourist tax on a
 * hostel stay, airport transfers both ways at each end, and a daily figure
 * taken from the guide's own budget (its all-in day less the hostel bed).
 */
export function guideExtras(home: City, city: City, days: number, nightlyEur: number, date?: ISODate): CostExtras {
  const kb = city.kb;
  if (!kb) return {};
  const nights = Math.max(1, days - 1);
  const taxCurrency = kb.touristTaxCurrency ?? kb.currency;
  const nightlyInTaxCurrency = convert(nightlyEur, "EUR", taxCurrency, RATES);
  const tax = toEur(touristTax(kb.touristTax, { nights, nightlyRate: nightlyInTaxCurrency, accommodationType: "hostel", date }), taxCurrency);
  const there = kb.airportTransfer !== null ? 2 * toEur(kb.airportTransfer, kb.currency) : 0;
  const back = home.kb && home.kb.airportTransfer !== null ? 2 * toEur(home.kb.airportTransfer, home.kb.currency) : 0;
  // Never less than 40% of the day, in case the hostel range runs high.
  const dailySpend = toEur(Math.max(kb.dailyBudget - kb.hostelBed[0], 0.4 * kb.dailyBudget), kb.costsCurrency);
  return { dailySpend, tax, transfers: there + back };
}

export function planContext(s: PlanState): PlanContext | null {
  const home = s.semester && CITIES[s.semester.cityId];
  if (!s.semester || !home) return null;
  const today = s.clock ?? todayISO();
  // Real fares when the server has them. Routes it has not fetched yet show no fare, never a sample one.
  const live = s.clock ? null : liveFaresFrom(home.code);
  const fares = live?.index ?? sampleFareIndex(home, s.semester.start, s.semester.end);
  const fareSource = live ? "live" : "sample";
  const faresSeen = live ? live.seen : `${faresFetchedAt}T03:00:00Z`;
  const windowById = new Map(s.windows.map((w) => [w.id, w]));

  const quoteFor = (city: City, w: TravelWindow) => fares.forWindow(home.code, city.code, w);
  const fareFor = (city: City, w: TravelWindow) => quoteFor(city, w)?.price ?? null;
  const dealFor = (city: City, w: TravelWindow) => fares.dealFor(home.code, city.code, w);
  const costFor = (city: City, w: TravelWindow, lodgingId?: string) => {
    const bands = lodgingFor(city);
    const band = bands.find((b) => b.id === lodgingId);
    const priv = s.prefs?.stay === "private";
    // A neighborhood you picked means you're paying to stay there; otherwise a friend who can host makes the nights free.
    const hosted = !band && s.prefs?.stayWithFriends !== false && friendsIn(city.id, w, s.friends ?? [], s.presences ?? []).some((f) => f.canHost);
    const nightly = hosted ? 0 : band ? (priv ? band.privateRoom : band.hostel) : priv ? cheapestRoom(bands) : cheapestBed(bands);
    return estimateTripCost(city, windowDays(w), fareFor(city, w), nightly, guideExtras(home, city, windowDays(w), nightly, w.start));
  };
  const estimateFor = (trip: Trip) => {
    if (trip.estimatedCost !== undefined) return trip.estimatedCost;
    const w = windowById.get(trip.windowId);
    const city = CITIES[trip.cityId];
    if (!w || !city) return 0;
    return convert(costFor(city, w, trip.lodgingId).total, "EUR", s.budget.currency, RATES);
  };

  const summary = summarize({
    budget: s.budget,
    expenses: s.expenses,
    trips: s.trips,
    windows: s.windows,
    rates: RATES,
    estimateFor,
    today,
  });
  const hasBudget = s.budget.total > 0;
  const safeSpendEur = hasBudget && summary.safeSpend !== null ? convert(summary.safeSpend, s.budget.currency, "EUR", RATES) : null;

  return { home, today, fares, fareSource, faresSeen, quoteFor, fareFor, dealFor, highFor: sampleHigh, costFor, estimateFor, hasBudget, summary, safeSpendEur };
}

function optimizeInput(s: PlanState, ctx: PlanContext, trips: Trip[]) {
  return {
    windows: s.windows,
    wishlist: s.wishlist,
    trips,
    skipped: s.skipped,
    cities: CITIES,
    home: ctx.home,
    weights: s.weights,
    fareFor: ctx.fareFor,
    highFor: ctx.highFor,
    weatherFor: weatherComfort,
    costFor: (city: City, w: TravelWindow) => ctx.costFor(city, w).total,
    safeSpend: ctx.safeSpendEur,
    today: ctx.today,
  };
}

/** Re-plans every unlocked idea around what is fixed. */
export function replan(s: PlanState): OptimizeResult | null {
  const ctx = planContext(s);
  return ctx ? optimize(optimizeInput(s, ctx, s.trips)) : null;
}

/** Scores the plan as it stands, without moving anything. */
export function scorePlan(s: PlanState): Record<string, ScoreParts> {
  const ctx = planContext(s);
  if (!ctx) return {};
  const frozen = s.trips.map((t) => ({ ...t, locked: true }));
  return optimize({ ...optimizeInput(s, ctx, frozen), wishlist: [] }).parts;
}

/**
 * The bench as the plan stands: wishlist cities with no trip, best-ranked
 * first, each with the reason it is waiting. Nothing is moved.
 */
export function currentBench(s: PlanState): BenchEntry[] {
  const ctx = planContext(s);
  if (!ctx) return [];
  const placed = new Set(s.trips.flatMap(tripCityIds));
  const taken = new Set(s.trips.map((t) => t.windowId));
  const skipped = new Set(s.skipped);
  const open = s.windows.filter((w) => !taken.has(w.id) && !skipped.has(w.id) && w.end >= ctx.today);
  return orderWishlist(s.wishlist)
    .filter((w) => CITIES[w.cityId] && !placed.has(w.cityId))
    .map((w): BenchEntry => {
      const needs = daysNeeded(ctx.home, CITIES[w.cityId]);
      if (open.length === 0) return { cityId: w.cityId, reason: "no-windows" };
      if (!open.some((o) => windowDays(o) >= needs)) return { cityId: w.cityId, reason: "too-short", needs };
      return { cityId: w.cityId, reason: "can-fit" };
    });
}
