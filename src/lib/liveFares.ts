/**
 * Real fares from the app's own /api/fares, held in memory for the session.
 * Empty until Supabase is connected, and the plan falls back to sample fares.
 * Never persisted: a reload asks again, so prices are never older than the cache.
 */
import { create } from "zustand";
import { FareIndex } from "./fares";
import type { FareQuote } from "./model";

export interface LiveFares {
  /** The home city code the fares leave from. */
  origin: string;
  index: FareIndex;
  /** When the newest of these fares was seen, or null if there are none yet. */
  seen: string | null;
}

interface LiveFareState {
  /** The query the current fares answer; null when nothing has been asked. */
  key: string | null;
  live: LiveFares | null;
  /** Bumps on every change, so memoized plans know to rebuild. */
  version: number;
  set: (key: string, origin: string, quotes: FareQuote[] | null) => void;
  clear: () => void;
}

export const useLiveFares = create<LiveFareState>()((set) => ({
  key: null,
  live: null,
  version: 0,
  set: (key, origin, quotes) =>
    set((s) => ({
      key,
      live: quotes ? { origin, index: new FareIndex(quotes), seen: newest(quotes) } : null,
      version: s.version + 1,
    })),
  clear: () => set((s) => (s.key === null && s.live === null ? s : { key: null, live: null, version: s.version + 1 })),
}));

function newest(quotes: FareQuote[]): string | null {
  let out: string | null = null;
  for (const q of quotes) if (!out || q.fetchedAt > out) out = q.fetchedAt;
  return out;
}

/** The live fares leaving from this city, if the server has them. */
export function liveFaresFrom(origin: string): LiveFares | null {
  const live = useLiveFares.getState().live;
  return live && live.origin === origin ? live : null;
}
