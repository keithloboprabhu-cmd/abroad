"use client";

import { useEffect } from "react";
import { useTheme } from "@/lib/theme";

/** Applies the saved day or night theme on screens that don't load the semester (not found, error). */
export function ThemeSync() {
  const theme = useTheme((s) => s.theme);
  useEffect(() => {
    void useTheme.persist.rehydrate();
  }, []);
  // Only once the saved theme is read: before that the store still holds the day default,
  // and applying it would undo the theme the page opened with.
  useEffect(() => {
    if (!useTheme.persist.hasHydrated()) return;
    document.documentElement.dataset.theme = useTheme.getState().theme;
  }, [theme]);
  return null;
}
