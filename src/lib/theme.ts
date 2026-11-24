"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { ThemeName } from "@/design/tokens";

interface ThemeState {
  theme: ThemeName;
  toggle: () => void;
}

/** Day or night, remembered on this device. */
export const useTheme = create<ThemeState>()(
  persist(
    (set) => ({
      theme: "day",
      toggle: () => set((s) => ({ theme: s.theme === "day" ? "night" : "day" })),
    }),
    { name: "abroad-theme-v1", skipHydration: true },
  ),
);
