"use client";

import { useEffect, useState, type RefObject } from "react";
import type { Insets } from "@/globe/GlobeCanvas";

const WIDE = "(min-width: 900px)";

/**
 * Measures how much of the screen the top bar and the dock cover, so the
 * globe can center itself in what is left. On wide screens the dock is a
 * right-hand column; on phones it sits along the bottom.
 */
export function useInsets(
  bar: RefObject<HTMLElement | null>,
  dock: RefObject<HTMLElement | null>,
  footer?: RefObject<HTMLElement | null>,
): Insets {
  const [insets, setInsets] = useState<Insets>({ top: 64, right: 0, bottom: 360, left: 0 });

  useEffect(() => {
    const measure = () => {
      const b = bar.current?.getBoundingClientRect();
      const d = dock.current?.getBoundingClientRect();
      if (!b || !d) return;
      const f = footer?.current?.getBoundingClientRect();
      const wide = window.matchMedia(WIDE).matches;
      const next: Insets = wide
        ? { top: b.height, right: window.innerWidth - d.left, bottom: f ? window.innerHeight - f.top : 0, left: 0 }
        : { top: b.height, right: 0, bottom: window.innerHeight - Math.min(d.top, f?.top ?? d.top), left: 0 };
      setInsets((p) =>
        p.top === next.top && p.right === next.right && p.bottom === next.bottom && p.left === next.left ? p : next,
      );
    };
    measure();
    const ro = new ResizeObserver(measure);
    for (const r of [bar, dock, footer]) if (r?.current) ro.observe(r.current);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [bar, dock, footer]);

  return insets;
}
