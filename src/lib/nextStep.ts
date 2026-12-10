/**
 * The one thing to do next. Abroad! walks you through the semester a trip at a
 * time: plan the soonest one, book it, fill its days, then move on to the next.
 * Every screen that guides you asks this function, so the advice is the same
 * on the map, on a trip and at the end of onboarding.
 */
import { formatRange, diffDays } from "./dates";
import type { City, ISODate, TravelWindow, Trip, WishlistItem } from "./model";

export interface NextStep {
  /** Stable for as long as the advice means the same thing. */
  id: string;
  /** Says what to do, in a few words. */
  title: string;
  /** One line of why or how. */
  detail: string;
  /** The button: a page to open, or something the app does for you. */
  action: { label: string; href: string } | { label: string; run: "replan" } | { label: string; run: "done"; windowId: string };
  /** The trip this is about, so the map can show it. */
  windowId?: string;
}

export interface NextStepInput {
  today: ISODate;
  windows: TravelWindow[];
  trips: Trip[];
  wishlist: WishlistItem[];
  hasBudget: boolean;
  cities: Record<string, City>;
}

const when = (today: ISODate, w: TravelWindow) => {
  const days = diffDays(today, w.start);
  const range = formatRange(w.start, w.end);
  return days <= 0 ? `${range}, happening now` : days === 1 ? `${range}, tomorrow` : `${range}, in ${days} days`;
};

export function nextStep(s: NextStepInput): NextStep | null {
  if (s.windows.length === 0) {
    return {
      id: "windows",
      title: "Mark your free weekends",
      detail: "Abroad! plans trips around the weekends you can get away.",
      action: { label: "Open my schedule", href: "/schedule" },
    };
  }
  if (s.trips.length === 0) {
    return s.wishlist.length === 0
      ? {
          id: "wishlist",
          title: "Pick cities you want to see",
          detail: "Browse the city guides and add the ones you'd love to visit.",
          action: { label: "Browse cities", href: "/city" },
        }
      : {
          id: "fill",
          title: "Fill your free weekends",
          detail: "Abroad! fits your wishlist into your weekends, close cities together.",
          action: { label: "Plan my weekends", run: "replan" },
        };
  }

  const windowById = new Map(s.windows.map((w) => [w.id, w]));
  const dated = s.trips
    .map((t) => ({ t, w: windowById.get(t.windowId), city: s.cities[t.cityId] }))
    .filter((x): x is { t: Trip; w: TravelWindow; city: City } => Boolean(x.w && x.city))
    .sort((a, b) => (a.w.start < b.w.start ? -1 : 1));

  // A trip you're back from comes first: it's quick, and it earns a stamp.
  const back = dated.filter((x) => x.w.end < s.today && x.t.status !== "done" && x.t.status !== "idea").pop();
  if (back) {
    return {
      id: `done-${back.w.id}`,
      title: `How was ${back.city.name}?`,
      detail: "Mark the trip done to stamp your book.",
      action: { label: "Mark it done", run: "done", windowId: back.w.id },
      windowId: back.w.id,
    };
  }

  for (const { t, w, city } of dated) {
    if (w.end < s.today || t.status === "done") continue;
    const href = (step: string) => `/trip?w=${w.id}&step=${step}`;
    if (!t.flight || !t.stay) {
      const started = Boolean(t.flight || t.stay);
      return {
        id: `book-${w.id}`,
        title: started ? `Finish booking ${city.name}` : `Let's plan your trip to ${city.name}`,
        detail: `${when(s.today, w)}. ${started ? (t.flight ? "Your flight is saved; next, a place to stay." : "Your bed is saved; next, a flight.") : "First a flight, then a place to stay."}`,
        action: { label: started ? "Carry on" : `Plan ${city.name}`, href: href(t.flight ? "stay" : "flight") },
        windowId: w.id,
      };
    }
    if ((t.picks?.length ?? 0) === 0 && (t.stops?.length ?? 0) === 0) {
      return {
        id: `pick-${w.id}`,
        title: `Pick what to do in ${city.name}`,
        detail: `${when(s.today, w)}. Flights and a bed are sorted; now the fun part.`,
        action: { label: "Pick places", href: href("pick") },
        windowId: w.id,
      };
    }
    if ((t.stops?.length ?? 0) === 0) {
      return {
        id: `days-${w.id}`,
        title: `Build your days in ${city.name}`,
        detail: `${when(s.today, w)}. Put your picks on the days and Abroad! times them.`,
        action: { label: "Build the days", href: href("days") },
        windowId: w.id,
      };
    }
  }

  if (!s.hasBudget) {
    return {
      id: "budget",
      title: "Set a trip budget",
      detail: "Every trip is planned. A budget shows what you can spend on each weekend.",
      action: { label: "Set a budget", href: "/budget" },
    };
  }
  return null;
}
