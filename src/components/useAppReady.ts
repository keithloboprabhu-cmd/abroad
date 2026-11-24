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

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  return hydrated;
}
