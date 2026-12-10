/**
 * Nudges: short, timely suggestions. Three kinds for now.
 *   price   "Rome's cheapest the weekend of March 26."
 *   friend  "Maya is in Lisbon March 26–29 and you're free."
 *   budget  "Lisbon puts you 12% over your safe spend."
 *
 * Everything here is a pure function of the plan, so a nudge appears exactly
 * when it is true and goes away when it stops being true. The copy is written
 * from templates; a language model may polish it later, but never decides it.
 */
import { overSafeSpend } from "./budget";
import { formatLong, formatRange } from "./dates";
import { whereIs } from "./friends";
import { tripCityIds, type City, type Friend, type FriendPresence, type ISODate, type TravelWindow, type Trip, type WishlistItem } from "./model";
import { sortWindows } from "./windows";

export type NudgeAction =
  /** Put a city in a window. */
  | { kind: "place"; windowId: string; cityId: string; label: string }
  /** Move a trip to another window (swapping if that one has a trip). */
  | { kind: "move"; from: string; to: string; label: string }
  /** Open a trip's planner. */
  | { kind: "open"; windowId: string; label: string }
  /** Open the budget. */
  | { kind: "budget"; label: string };

export interface Nudge {
  /** Stable for as long as the nudge means the same thing, so a dismissal sticks. */
  id: string;
  type: "price" | "friend" | "budget";
  text: string;
  action?: NudgeAction;
  /** The window to show on the globe for context. */
  windowId?: string;
  /** Higher shows first. */
  weight: number;
}

export interface NudgeInput {
  home: City;
  today: ISODate;
  cities: Record<string, City>;
  windows: TravelWindow[];
  trips: Trip[];
  wishlist: WishlistItem[];
  friends: Friend[];
  presences: FriendPresence[];
  fareFor: (city: City, w: TravelWindow) => number | null;
  /** Can this city go in this window at all (far cities need 4 days)? */
  fits: (city: City, w: TravelWindow) => boolean;
  /** A trip's estimated cost, in the budget currency. */
  estimateFor: (trip: Trip) => number;
  /** Safe spend per window in the budget currency; null with no budget. */
  safeSpend: number | null;
  /** Money left after spending and planned trips; null with no budget. */
  left: number | null;
  formatMoney: (amount: number) => string;
  dismissed?: string[];
}

/** A fare difference has to be worth acting on: at least 15 EUR and 12%. */
const worthIt = (from: number, to: number) => from - to >= 15 && (from - to) / from >= 0.12;

const isCommitted = (t: Trip | undefined) => Boolean(t && t.status !== "idea");

export function buildNudges(input: NudgeInput): Nudge[] {
  const { home, cities, today } = input;
  const upcoming = sortWindows(input.windows).filter((w) => w.start >= today);
  const tripByWindow = new Map(input.trips.map((t) => [t.windowId, t]));
  const tripByCity = new Map(input.trips.flatMap((t) => tripCityIds(t).map((id) => [id, t] as const)));
  // A weekend with several nearby cities moves as one, so price nudges leave it alone.
  const grouped = (t: Trip | undefined) => Boolean(t?.also?.length);
  const out: Nudge[] = [];

  // ---- Price timing ----
  for (const item of input.wishlist) {
    const city = cities[item.cityId];
    const current = tripByCity.get(item.cityId);
    if (!city || isCommitted(current) || grouped(current)) continue;

    if (current) {
      // An idea with a window: is another window you could use clearly cheaper?
      const from = upcoming.find((w) => w.id === current.windowId);
      const fromFare = from && input.fareFor(city, from);
      if (!from || fromFare == null) continue;
      let best: { w: TravelWindow; fare: number } | null = null;
      for (const w of upcoming) {
        if (w.id === from.id || !input.fits(city, w)) continue;
        const other = tripByWindow.get(w.id);
        if (isCommitted(other) || grouped(other)) continue;
        // A swap only works if the trip coming back the other way fits too.
        if (other && !input.fits(cities[other.cityId], from)) continue;
        const fare = input.fareFor(city, w);
        if (fare !== null && (!best || fare < best.fare)) best = { w, fare };
      }
      if (best && worthIt(fromFare, best.fare)) {
        out.push({
          id: `price:${city.id}:${best.w.id}`,
          type: "price",
          text: `${city.name}'s cheapest the weekend of ${formatLong(best.w.start)}, €${fromFare - best.fare} less than ${formatLong(from.start)}.`,
          action: { kind: "move", from: from.id, to: best.w.id, label: "Move it" },
          windowId: best.w.id,
          weight: 40 + (fromFare - best.fare) / 2,
        });
      }
    } else {
      // On the wishlist with no window yet: point at the cheapest open one.
      let best: { w: TravelWindow; fare: number } | null = null;
      for (const w of upcoming) {
        if (tripByWindow.has(w.id) || !input.fits(city, w)) continue;
        const fare = input.fareFor(city, w);
        if (fare !== null && (!best || fare < best.fare)) best = { w, fare };
      }
      if (best) {
        out.push({
          id: `price:${city.id}:${best.w.id}`,
          type: "price",
          text: `${home.name} to ${city.name} is cheapest the weekend of ${formatLong(best.w.start)}, at €${best.fare}.`,
          action: { kind: "place", windowId: best.w.id, cityId: city.id, label: "Plan it" },
          windowId: best.w.id,
          weight: 35,
        });
      }
    }
  }

  // ---- Friend overlap: the best one per friend ----
  for (const friend of input.friends) {
    let best: Nudge | null = null;
    for (const w of upcoming) {
      const spot = whereIs(friend, input.presences, w);
      const city = cities[spot.cityId];
      if (!city || city.id === home.id) continue;
      const mine = tripByWindow.get(w.id);
      const hosting = spot.canHost ? ` ${friend.name} can host.` : "";
      let nudge: Nudge | null = null;

      if (mine?.cityId === city.id) {
        // Already going where they will be.
        nudge = {
          id: `friend:${friend.id}:${w.id}:${city.id}:both`,
          type: "friend",
          text: `${friend.name}'s in ${city.name} when you are, ${formatRange(w.start, w.end)}.${hosting}`,
          action: { kind: "open", windowId: w.id, label: "Open trip" },
          windowId: w.id,
          weight: 60,
        };
      } else if (!isCommitted(mine) && !isCommitted(tripByCity.get(city.id)) && input.fits(city, w)) {
        // You are free (open, or only an idea) while they are somewhere you could go.
        const away = spot.presence;
        nudge = {
          id: `friend:${friend.id}:${w.id}:${city.id}`,
          type: "friend",
          text: away
            ? `${friend.name} is in ${city.name} ${formatRange(away.start, away.end)} and you're free.${hosting}`
            : `${friend.name} studies in ${city.name}, and you're free ${formatRange(w.start, w.end)}.${hosting}`,
          action: { kind: "place", windowId: w.id, cityId: city.id, label: away ? "Go too" : `Visit ${friend.name}` },
          windowId: w.id,
          // A friend's own trip is a rarer chance than their program city; an open window beats displacing an idea.
          weight: (away ? 50 : 30) + (mine ? 0 : 5),
        };
      }
      if (nudge && (!best || nudge.weight > best.weight)) best = nudge;
    }
    if (best) out.push(best);
  }

  // ---- Budget ----
  if (input.safeSpend !== null) {
    const over = input.trips
      .filter((t) => t.status === "idea" && upcoming.some((w) => w.id === t.windowId) && cities[t.cityId])
      .map((t) => ({ t, pct: overSafeSpend(input.estimateFor(t), input.safeSpend) }))
      .filter((x) => x.pct >= 5)
      .sort((a, b) => b.pct - a.pct)
      .slice(0, 2);
    for (const { t, pct } of over) {
      out.push({
        id: `budget:${t.windowId}:${t.cityId}`,
        type: "budget",
        text: `${cities[t.cityId].name} puts you ${pct}% over your safe spend.`,
        action: { kind: "open", windowId: t.windowId, label: "See costs" },
        windowId: t.windowId,
        weight: 45 + Math.min(30, pct / 2),
      });
    }
  }
  if (input.left !== null && input.left < 0) {
    out.push({
      id: "budget:over",
      type: "budget",
      text: `You're ${input.formatMoney(-input.left)} over budget. Trim a trip or raise the total.`,
      action: { kind: "budget", label: "Open budget" },
      weight: 90,
    });
  }

  const dismissed = new Set(input.dismissed ?? []);
  return out.filter((n) => !dismissed.has(n.id)).sort((a, b) => b.weight - a.weight);
}
