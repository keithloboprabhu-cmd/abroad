"use client";

import { useEffect } from "react";
import { hydrateSemester, useSemester } from "@/lib/store";
import { useTheme } from "@/lib/theme";

/**
 * Loads saved data and applies the theme. Call once at the top of each
 * screen; returns true when saved data is ready to read.
 */
export function useAppReady(): boolean {
  const hydrated = useSemester((s) => s.hydrated);
  const theme = useTheme((s) => s.theme);

  useEffect(() => {
    hydrateSemester();
    void useTheme.persist.rehydrate();
  }, []);

  // Only once the saved theme is read: before that the store still holds the day default,
  // and applying it would undo the theme the page opened with.
  useEffect(() => {
    if (!useTheme.persist.hasHydrated()) return;
    document.documentElement.dataset.theme = useTheme.getState().theme;
  }, [theme]);

  return hydrated;
}
