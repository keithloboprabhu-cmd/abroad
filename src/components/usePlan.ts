"use client";

import { useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { planContext, scorePlan, type PlanContext, type PlanState } from "@/lib/plan";
import type { ScoreParts } from "@/lib/optimizer/score";
import { useLiveFares } from "@/lib/liveFares";
import { useSemester } from "@/lib/store";

/** The saved semester joined with fares, costs and the budget. Null before a home base exists. */
export function usePlan(): { state: PlanState; ctx: PlanContext | null; parts: Record<string, ScoreParts> } {
  const state: PlanState = useSemester(
    useShallow((s) => ({
      semester: s.semester,
      windows: s.windows,
      wishlist: s.wishlist,
      trips: s.trips,
      skipped: s.skipped,
      weights: s.weights,
      budget: s.budget,
      expenses: s.expenses,
      clock: s.clock,
      prefs: s.prefs,
      friends: s.friends,
      presences: s.presences,
    })),
  );
  // Plans read live fares from their own store; rebuild when those arrive.
  const fareVersion = useLiveFares((s) => s.version);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const ctx = useMemo(() => planContext(state), [state, fareVersion]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const parts = useMemo(() => scorePlan(state), [state, fareVersion]);
  return { state, ctx, parts };
}
