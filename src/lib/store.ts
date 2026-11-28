"use client";

/**
 * The semester store. For now it saves to this device (localStorage); the
 * shapes match the Postgres tables so swapping in Supabase later only changes
 * where it loads from and saves to.
 */
import { addWish, moveWithinTier, orderWishlist, removeWish, reorderTier, setTier } from "./wishlist";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { CITIES } from "@/data/cities";
import { demoSemester, type SemesterData } from "@/data/demo";
import { rangesOverlap, weekStart, addDays } from "./dates";
import { isFar, minDaysFor } from "./draftPlan";
import type {
  Budget,
  ClassMeeting,
  DatedEvent,
  Expense,
  FixedCost,
  Friend,
  FriendPresence,
  ISODate,
  Semester,
  TravelWindow,
  Trip,
  TripStatus,
  WishlistItem,
  WishTier,
} from "./model";
import { fitScore, DEFAULT_WEIGHTS, type Weights } from "./optimizer/score";
import { replan } from "./plan";
import { WEEKEND_SHAPES, classifyWindow, isValidWindow, resizeWindow, sortWindows, weekendWindow, windowDays, type Suggestion } from "./windows";

export type WeekendLength = 2 | 3 | 4 | 5;

interface State {
  /** False until saved data has been read from the device. */
  hydrated: boolean;
  semester: Semester | null;
  classes: ClassMeeting[];
  events: DatedEvent[];
  windows: TravelWindow[];
  wishlist: WishlistItem[];
  trips: Trip[];
  /** How long a usual weekend is in this program. */
  weekendLength: WeekendLength;
  /** Windows you chose to keep open; the optimizer leaves them alone. */
  skipped: string[];
  /** Optimizer priorities, 0 to 100 each. */
  weights: Weights;
  budget: Budget;
  expenses: Expense[];
  /** The demo runs on a fixed "today" so its past trips make sense. Null means the real date. */
  clock: ISODate | null;
  friends: Friend[];
  /** Friends' trips away from their program cities. */
  presences: FriendPresence[];
  /** Ids of nudges you waved away. */
  dismissed: string[];
  /** Setting: show cannabis laws in city guides. */
  showCannabisLaws: boolean;
}

interface Actions {
  setSemester: (s: Semester) => void;
  setWeekendLength: (n: WeekendLength) => void;

  addClass: (c: Omit<ClassMeeting, "id">) => void;
  removeClass: (id: string) => void;
  addEvent: (e: Omit<DatedEvent, "id">) => void;
  removeEvent: (id: string) => void;

  /** Adds this week's weekend as a window, or removes it if it is already there. */
  toggleWeekend: (anyDay: ISODate) => void;
  markAllWeekends: () => void;
  clearWindows: () => void;
  resizeWindow: (id: string, edge: "start" | "end", delta: number) => boolean;
  removeWindow: (id: string) => void;
  acceptSuggestion: (s: Suggestion) => void;

  /** Adds the city as a Want, or removes it if it is already listed. */
  toggleWish: (cityId: string) => void;
  addWish: (cityId: string, tier?: WishTier) => void;
  removeWish: (cityId: string) => void;
  /** Moves a city one place within its tier. */
  moveWish: (cityId: string, direction: -1 | 1) => void;
  setWishTier: (cityId: string, tier: WishTier) => void;
  /** Sets a tier's order after a drag. */
  reorderWishTier: (tier: WishTier, cityIds: string[]) => void;
  setShowCannabisLaws: (show: boolean) => void;

  /** Runs the optimizer: re-plans every unlocked idea around what is locked, planned or booked. */
  replan: () => void;
  setWeights: (w: Weights) => void;
  toggleLock: (windowId: string) => void;
  /** Moves a trip to another window, swapping if that window has a trip. Returns false if a city would not fit. */
  moveTrip: (fromWindowId: string, toWindowId: string) => boolean;
  /** Takes the trip off a window and keeps the window open. */
  removeTrip: (windowId: string) => void;
  /** Lets the optimizer use a window you had kept open. */
  reopenWindow: (windowId: string) => void;
  /** Puts a city you picked into a window, locked. */
  setDestination: (windowId: string, cityId: string) => void;
  setTripStatus: (windowId: string, status: TripStatus) => void;
  updateTrip: (
    windowId: string,
    patch: Partial<
      Pick<Trip, "estimatedCost" | "lodgingId" | "stops" | "customPlaces" | "arrive" | "leave" | "pace" | "evenings" | "baseId" | "dayTrips" | "picks" | "flight" | "stay">
    >,
  ) => void;

  setBudgetTotal: (total: number) => void;
  addFixedCost: (f: Omit<FixedCost, "id">) => void;
  removeFixedCost: (id: string) => void;
  addExpense: (e: Omit<Expense, "id">) => void;
  removeExpense: (id: string) => void;

  addFriend: (f: Omit<Friend, "id">) => void;
  removeFriend: (id: string) => void;
  addPresence: (p: Omit<FriendPresence, "id">) => void;
  removePresence: (id: string) => void;
  dismissNudge: (id: string) => void;

  loadDemo: () => void;
  reset: () => void;
}

const EMPTY: Omit<State, "hydrated"> = {
  semester: null,
  classes: [],
  events: [],
  windows: [],
  wishlist: [],
  trips: [],
  weekendLength: 3,
  skipped: [],
  weights: DEFAULT_WEIGHTS,
  budget: { total: 0, currency: "USD", fixed: [] },
  expenses: [],
  clock: null,
  friends: [],
  presences: [],
  dismissed: [],
  showCannabisLaws: true,
};

const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);

const retype = (windows: TravelWindow[], events: DatedEvent[]) => sortWindows(windows).map((w) => ({ ...w, type: classifyWindow(w, events) }));

const dropOrphans = (trips: Trip[], windows: TravelWindow[]) => {
  const ids = new Set(windows.map((w) => w.id));
  return trips.filter((t) => ids.has(t.windowId));
};

const rerank = orderWishlist;

export const useSemester = create<State & Actions>()(
  persist(
    (set, get) => ({
      hydrated: false,
      ...EMPTY,

      setSemester: (semester) =>
        set((s) => {
          const windows = s.windows.filter((w) => w.start >= semester.start && w.end <= semester.end);
          const wishlist = rerank(s.wishlist.filter((w) => w.cityId !== semester.cityId));
          return { semester, windows, wishlist, trips: dropOrphans(s.trips, windows).filter((t) => t.cityId !== semester.cityId) };
        }),
      // Changing your usual weekend reshapes the weekends you marked that still have the old shape.
      setWeekendLength: (weekendLength) =>
        set((s) => {
          if (!s.semester || weekendLength === s.weekendLength) return { weekendLength };
          const semester = s.semester;
          const was = WEEKEND_SHAPES[s.weekendLength];
          const now = WEEKEND_SHAPES[weekendLength];
          const out: TravelWindow[] = [];
          for (const w of sortWindows(s.windows)) {
            const old = weekendWindow(w.start, was, semester);
            const fresh = old && old.start === w.start && old.end === w.end ? weekendWindow(w.start, now, semester) : null;
            const others = [...out, ...s.windows.filter((x) => x.id !== w.id && !out.some((o) => o.id === x.id))];
            out.push(fresh && isValidWindow(fresh, semester, others) ? { ...w, ...fresh } : w);
          }
          return { weekendLength, windows: retype(out, s.events) };
        }),

      addClass: (c) => set((s) => ({ classes: [...s.classes, { ...c, id: newId() }] })),
      removeClass: (id) => set((s) => ({ classes: s.classes.filter((c) => c.id !== id) })),
      addEvent: (e) =>
        set((s) => {
          const events = [...s.events, { ...e, id: newId() }].sort((a, b) => (a.start < b.start ? -1 : 1));
          return { events, windows: retype(s.windows, events) };
        }),
      removeEvent: (id) =>
        set((s) => {
          const events = s.events.filter((e) => e.id !== id);
          return { events, windows: retype(s.windows, events) };
        }),

      toggleWeekend: (anyDay) =>
        set((s) => {
          if (!s.semester) return s;
          const sat = addDays(weekStart(anyDay), 5);
          const sun = addDays(sat, 1);
          const hit = s.windows.find((w) => rangesOverlap(w.start, w.end, sat, sun));
          if (hit) {
            const windows = s.windows.filter((w) => w.id !== hit.id);
            return { windows, trips: dropOrphans(s.trips, windows) };
          }
          // Try the usual shape first, then shorter ones if a neighbour is in the way.
          for (let n = s.weekendLength; n >= 2; n--) {
            const range = weekendWindow(anyDay, WEEKEND_SHAPES[n as WeekendLength], s.semester);
            if (range && isValidWindow(range, s.semester, s.windows)) {
              const w: TravelWindow = { id: newId(), ...range, type: "weekend", source: "user" };
              return { windows: retype([...s.windows, w], s.events) };
            }
          }
          return s;
        }),

      markAllWeekends: () =>
        set((s) => {
          if (!s.semester) return s;
          const windows = [...s.windows];
          for (let d = weekStart(s.semester.start); d <= s.semester.end; d = addDays(d, 7)) {
            const sat = addDays(d, 5);
            if (windows.some((w) => rangesOverlap(w.start, w.end, sat, addDays(sat, 1)))) continue;
            const range = weekendWindow(d, WEEKEND_SHAPES[s.weekendLength], s.semester);
            if (range && isValidWindow(range, s.semester, windows)) {
              windows.push({ id: newId(), ...range, type: "weekend", source: "user" });
            }
          }
          return { windows: retype(windows, s.events) };
        }),

      clearWindows: () => set({ windows: [], trips: [], skipped: [] }),

      resizeWindow: (id, edge, delta) => {
        const s = get();
        const w = s.windows.find((x) => x.id === id);
        if (!w || !s.semester) return false;
        const next = resizeWindow(
          w,
          edge,
          delta,
          s.semester,
          s.windows.filter((x) => x.id !== id),
        );
        if (!next) return false;
        const windows = retype(
          s.windows.map((x) => (x.id === id ? { ...x, ...next } : x)),
          s.events,
        );
        // A trip that no longer fits its shortened window goes back to the wishlist.
        const home = CITIES[s.semester.cityId];
        const trips = s.trips.filter((t) => {
          if (t.windowId !== id || t.status !== "idea") return true;
          const city = CITIES[t.cityId];
          return !city || !home || windowDays(next) >= minDaysFor(home, city);
        });
        set({ windows, trips });
        return true;
      },

      removeWindow: (id) =>
        set((s) => {
          const windows = s.windows.filter((w) => w.id !== id);
          return { windows, trips: dropOrphans(s.trips, windows), skipped: s.skipped.filter((x) => x !== id) };
        }),

      acceptSuggestion: (sug) =>
        set((s) => {
          if (!s.semester) return s;
          const others = s.windows.filter((w) => w.id !== sug.stretches);
          if (!isValidWindow(sug, s.semester, others)) return s;
          const windows = sug.stretches
            ? s.windows.map((w) => (w.id === sug.stretches ? { ...w, start: sug.start, end: sug.end } : w))
            : [...s.windows, { id: newId(), start: sug.start, end: sug.end, type: sug.type, source: "suggested" as const }];
          return { windows: retype(windows, s.events) };
        }),

      toggleWish: (cityId) => (get().wishlist.some((w) => w.cityId === cityId) ? get().removeWish(cityId) : get().addWish(cityId)),

      addWish: (cityId, tier = "want") => set((s) => (!CITIES[cityId] || cityId === s.semester?.cityId ? s : { wishlist: addWish(s.wishlist, cityId, tier) })),

      removeWish: (cityId) =>
        set((s) => ({
          wishlist: removeWish(s.wishlist, cityId),
          trips: s.trips.filter((t) => t.cityId !== cityId || t.status !== "idea"),
        })),

      moveWish: (cityId, direction) => set((s) => ({ wishlist: moveWithinTier(s.wishlist, cityId, direction) })),
      setWishTier: (cityId, tier) => set((s) => ({ wishlist: setTier(s.wishlist, cityId, tier) })),
      reorderWishTier: (tier, cityIds) => set((s) => ({ wishlist: reorderTier(s.wishlist, tier, cityIds) })),

      replan: () =>
        set((s) => {
          const result = replan(s);
          return result ? { trips: result.trips } : s;
        }),

      setWeights: (weights) => set({ weights }),

      toggleLock: (windowId) => set((s) => ({ trips: s.trips.map((t) => (t.windowId === windowId ? { ...t, locked: !t.locked } : t)) })),

      moveTrip: (fromId, toId) => {
        const s = get();
        const home = s.semester && CITIES[s.semester.cityId];
        const from = s.trips.find((t) => t.windowId === fromId);
        const fromWindow = s.windows.find((w) => w.id === fromId);
        const toWindow = s.windows.find((w) => w.id === toId);
        if (!home || !from || !fromWindow || !toWindow || fromId === toId) return false;
        const other = s.trips.find((t) => t.windowId === toId);
        const fits = (cityId: string, w: TravelWindow) => fitScore(windowDays(w), isFar(home, CITIES[cityId])) !== null;
        if (!fits(from.cityId, toWindow)) return false;
        if (other && !fits(other.cityId, fromWindow)) return false;
        // Days change with the window, so planned stops go back to your picks. Bookings were for the old dates.
        const moved = (t: Trip, windowId: string): Trip => ({
          ...t,
          id: `${windowId}:${t.cityId}`,
          windowId,
          locked: true,
          stops: undefined,
          picks: [...new Set([...(t.picks ?? []), ...(t.stops ?? []).map((x) => x.placeId)])],
          flight: undefined,
          stay: undefined,
        });
        set({
          trips: s.trips.map((t) => (t === from ? moved(t, toId) : t === other ? moved(t, fromId) : t)),
          skipped: s.skipped.filter((id) => id !== toId),
        });
        return true;
      },

      removeTrip: (windowId) =>
        set((s) => ({
          trips: s.trips.filter((t) => t.windowId !== windowId),
          skipped: s.skipped.includes(windowId) ? s.skipped : [...s.skipped, windowId],
        })),

      reopenWindow: (windowId) => set((s) => ({ skipped: s.skipped.filter((id) => id !== windowId) })),

      setDestination: (windowId, cityId) =>
        set((s) => {
          if (!CITIES[cityId] || cityId === s.semester?.cityId || !s.windows.some((w) => w.id === windowId)) return s;
          const current = s.trips.find((t) => t.windowId === windowId);
          if (current?.cityId === cityId) return s;
          // A city you have already planned, booked or been to keeps its own window.
          if (s.trips.some((t) => t.cityId === cityId && t.status !== "idea" && t.windowId !== windowId)) return s;
          // The city can only be in one place: drop any other draft of it.
          const trips = s.trips.filter((t) => t.windowId !== windowId && !(t.cityId === cityId && t.status === "idea"));
          trips.push({ id: `${windowId}:${cityId}`, windowId, cityId, status: current?.status ?? "idea", locked: true });
          const wishlist = s.wishlist.some((w) => w.cityId === cityId) ? s.wishlist : addWish(s.wishlist, cityId, "want");
          return { trips, wishlist, skipped: s.skipped.filter((id) => id !== windowId) };
        }),

      setTripStatus: (windowId, status) => set((s) => ({ trips: s.trips.map((t) => (t.windowId === windowId ? { ...t, status } : t)) })),

      updateTrip: (windowId, patch) => set((s) => ({ trips: s.trips.map((t) => (t.windowId === windowId ? { ...t, ...patch } : t)) })),

      setBudgetTotal: (total) => set((s) => ({ budget: { ...s.budget, total: Math.max(0, total) } })),
      addFixedCost: (f) => set((s) => ({ budget: { ...s.budget, fixed: [...s.budget.fixed, { ...f, id: newId() }] } })),
      removeFixedCost: (id) => set((s) => ({ budget: { ...s.budget, fixed: s.budget.fixed.filter((f) => f.id !== id) } })),
      addExpense: (e) => set((s) => ({ expenses: [...s.expenses, { ...e, id: newId() }].sort((a, b) => (a.date < b.date ? 1 : -1)) })),
      removeExpense: (id) => set((s) => ({ expenses: s.expenses.filter((e) => e.id !== id) })),

      addFriend: (f) => set((s) => ({ friends: [...s.friends, { ...f, id: newId() }] })),
      removeFriend: (id) => set((s) => ({ friends: s.friends.filter((f) => f.id !== id), presences: s.presences.filter((p) => p.friendId !== id) })),
      addPresence: (p) => set((s) => ({ presences: [...s.presences, { ...p, id: newId() }].sort((a, b) => (a.start < b.start ? -1 : 1)) })),
      removePresence: (id) => set((s) => ({ presences: s.presences.filter((p) => p.id !== id) })),
      setShowCannabisLaws: (show) => set({ showCannabisLaws: show }),
      dismissNudge: (id) => set((s) => ({ dismissed: s.dismissed.includes(id) ? s.dismissed : [...s.dismissed, id] })),

      loadDemo: () => set({ ...EMPTY, ...(demoSemester() satisfies SemesterData) }),
      reset: () => set({ ...EMPTY }),
    }),
    {
      name: "abroad-semester-v1",
      version: 3,
      // Older saves lack newer fields (budget and weights in v2, friends in v3); fill those in.
      migrate: (saved) => ({ ...EMPTY, ...(saved as Partial<State>) }),
      skipHydration: true,
      partialize: ({
        semester,
        classes,
        events,
        windows,
        wishlist,
        trips,
        weekendLength,
        skipped,
        weights,
        budget,
        expenses,
        clock,
        friends,
        presences,
        dismissed,
        showCannabisLaws,
      }) => ({
        semester,
        classes,
        events,
        windows,
        wishlist,
        trips,
        weekendLength,
        skipped,
        weights,
        budget,
        expenses,
        clock,
        friends,
        presences,
        dismissed,
        showCannabisLaws,
      }),
      onRehydrateStorage: () => () => {
        useSemester.setState({ hydrated: true });
      },
    },
  ),
);

/** Reads saved data once on the client. Call from the top of each screen. */
export function hydrateSemester() {
  if (!useSemester.getState().hydrated) void useSemester.persist.rehydrate();
}
