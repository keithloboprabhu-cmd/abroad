"use client";

import { useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { CITIES } from "@/data/cities";
import { money } from "@/data/rates";
import { minDaysFor } from "@/lib/draftPlan";
import { buildNudges, type Nudge } from "@/lib/nudges";
import { fitScore } from "@/lib/optimizer/score";
import type { PlanContext, PlanState } from "@/lib/plan";
import { useSemester } from "@/lib/store";
import { windowDays } from "@/lib/windows";

/** The nudges that are true right now, most useful first, minus any you dismissed. */
export function useNudges(ctx: PlanContext | null, state: PlanState): Nudge[] {
  const { friends, presences, dismissed } = useSemester(
    useShallow((s) => ({ friends: s.friends, presences: s.presences, dismissed: s.dismissed })),
  );
  return useMemo(() => {
    if (!ctx) return [];
    return buildNudges({
      home: ctx.home,
      today: ctx.today,
      cities: CITIES,
      windows: state.windows,
      trips: state.trips,
      wishlist: state.wishlist,
      friends,
      presences,
      fareFor: ctx.fareFor,
      fits: (city, w) => fitScore(windowDays(w), minDaysFor(ctx.home, city)) !== null,
      estimateFor: ctx.estimateFor,
      safeSpend: ctx.hasBudget ? ctx.summary.safeSpend : null,
      left: ctx.hasBudget ? ctx.summary.left : null,
      formatMoney: (n) => money(n, state.budget.currency),
      dismissed,
    });
  }, [ctx, state, friends, presences, dismissed]);
}
