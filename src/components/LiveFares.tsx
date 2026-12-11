"use client";

import { useEffect } from "react";
import { fareQueryFor, fareQueryString } from "@/lib/fareQuery";
import { useLiveFares } from "@/lib/liveFares";
import type { FareQuote } from "@/lib/model";
import { todayISO } from "@/lib/plan";
import { useSemester } from "@/lib/store";

/**
 * Keeps real fares in step with the semester: whenever the home city, the
 * dates or the wishlist change, asks the app's own /api/fares again. Renders
 * nothing. If the server has no fare cache yet, the plan keeps its sample fares.
 */
export function LiveFares() {
  // Today is read in the effect, not during render, so prerendering stays deterministic.
  const query = useSemester((s) => {
    const q = fareQueryFor(s, "");
    return q ? `${q.origin}|${q.end}|${fareQueryString(q)}` : null;
  });

  useEffect(() => {
    if (!query || query.split("|")[1] < todayISO()) {
      useLiveFares.getState().clear();
      return;
    }
    if (useLiveFares.getState().key === query) return;
    const [origin, , search] = query.split("|");
    const abort = new AbortController();
    // Wait out a burst of wishlist edits before asking.
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/fares?${search}`, { signal: abort.signal });
        if (!res.ok) return;
        const body = (await res.json()) as { live: boolean; quotes?: FareQuote[] };
        useLiveFares.getState().set(query, origin, body.live ? (body.quotes ?? []) : null);
      } catch {
        // Offline or cancelled: keep whatever fares the plan already has.
      }
    }, 400);
    return () => {
      window.clearTimeout(timer);
      abort.abort();
    };
  }, [query]);

  return null;
}
