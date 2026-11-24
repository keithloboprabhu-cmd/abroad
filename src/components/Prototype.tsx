"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { motion as motionTokens, type ThemeName } from "@/design/tokens";
import {
  boardDate,
  cities,
  faresFetchedAt,
  home,
  homeTimeZone,
  initialPlan,
  sampleFare,
  sampleHigh,
  spokenDate,
  windowDays,
  windows,
  type PlanRow,
  type TripStatus,
} from "@/data/seed";
import { midpoint } from "@/globe/geo";
import type { ArcSpec } from "@/globe/Arcs";
import type { GlobeLabel, Insets, Overview } from "@/globe/GlobeCanvas";
import type { PinSpec } from "@/globe/Pins";
import { DepartureBoard, type BoardRow } from "./DepartureBoard";
import { Logo } from "./Logo";
import { STATUS_LABEL } from "./StatusGlyph";
import "./app.css";

const GlobeCanvas = dynamic(() => import("@/globe/GlobeCanvas"), { ssr: false });

const windowById = Object.fromEntries(windows.map((w) => [w.id, w]));

/** Frames home plus every wishlist city. */
const OVERVIEW: Overview = { lat: 46.8, lon: 1.6, spanDeg: 31 };

const NEXT_STATUS: Record<TripStatus, TripStatus | null> = {
  idea: "planned",
  planned: "booked",
  booked: "done",
  done: null,
};

const ACTION_LABEL: Record<TripStatus, string | null> = {
  idea: "Plan it",
  planned: "Mark booked",
  booked: "Add sticker",
  done: null,
};

function nudgeText(row: PlanRow): string {
  const city = cities[row.cityId];
  const w = windowById[row.windowId];
  const when = spokenDate(w.start);
  switch (row.status) {
    case "idea":
      return `${city.name}'s €${sampleFare(city, w)} on ${when}. Plan it?`;
    case "planned":
      return `${city.name}'s planned for ${when}. Booked yet?`;
    case "booked":
      return `${city.name}'s booked for ${when}. Been and back?`;
    case "done":
      return `${city.name}'s in your sticker book.`;
  }
}

/** Reassigns idea-stage cities to different idea-stage windows. Far cities keep to 4–5 day windows. */
function shuffleIdeas(plan: PlanRow[]): PlanRow[] {
  const ideas = plan.filter((r) => r.status === "idea");
  if (ideas.length < 2) return plan;
  const current = ideas.map((r) => r.cityId);
  for (let attempt = 0; attempt < 60; attempt++) {
    const next = [...current];
    for (let i = next.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [next[i], next[j]] = [next[j], next[i]];
    }
    const changed = next.some((c, i) => c !== current[i]);
    const fits = next.every((c, i) => !cities[c].far || windowDays(windowById[ideas[i].windowId]) >= 4);
    if (changed && fits) {
      const byWindow = new Map(ideas.map((r, i) => [r.windowId, next[i]]));
      return plan.map((r) => (byWindow.has(r.windowId) ? { ...r, cityId: byWindow.get(r.windowId)! } : r));
    }
  }
  return plan;
}

function HomeClock() {
  const [time, setTime] = useState<string | null>(null);
  useEffect(() => {
    const fmt = new Intl.DateTimeFormat("en-GB", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
      timeZone: homeTimeZone,
    });
    const update = () => setTime(fmt.format(new Date()).replace(" ", " "));
    const first = window.setTimeout(update, 0);
    const id = window.setInterval(update, 15_000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, []);
  return (
    <p className="clock" aria-label={time ? `${home.name} time, ${time}` : undefined}>
      <span className="clock-city">{home.name}</span>
      <span className="clock-time">{time ?? "  :  "}</span>
    </p>
  );
}

function ThemeToggle({ theme, onToggle }: { theme: ThemeName; onToggle: () => void }) {
  const night = theme === "night";
  return (
    <button
      type="button"
      className="theme-toggle"
      aria-pressed={night}
      aria-label="Night mode"
      title={night ? "Switch to day" : "Switch to night"}
      onClick={onToggle}
    >
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
        {night ? (
          <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" fill="currentColor" />
        ) : (
          <>
            <circle cx="12" cy="12" r="4.6" fill="currentColor" />
            <path
              d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5.3 5.3 7 7M17 17l1.7 1.7M18.7 5.3 17 7M7 17l-1.7 1.7"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          </>
        )}
      </svg>
    </button>
  );
}

export function Prototype() {
  const reducedMotion = useReducedMotion() ?? false;
  const [theme, setTheme] = useState<ThemeName>("day");
  const [plan, setPlan] = useState<PlanRow[]>(initialPlan);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [focus, setFocus] = useState<{ lat: number; lon: number; key: number } | null>(null);
  const [live, setLive] = useState(false);
  const [insets, setInsets] = useState<Insets>({ top: 64, right: 0, bottom: 420, left: 0 });

  const bar = useRef<HTMLElement>(null);
  const dock = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  // Tell the globe how much of the screen the UI covers.
  useEffect(() => {
    const measure = () => {
      const b = bar.current?.getBoundingClientRect();
      const d = dock.current?.getBoundingClientRect();
      if (!b || !d) return;
      const wide = window.matchMedia("(min-width: 900px)").matches;
      const next: Insets = wide
        ? { top: b.height, right: window.innerWidth - d.left, bottom: 0, left: 0 }
        : { top: b.height, right: 0, bottom: window.innerHeight - d.top, left: 0 };
      setInsets((prev) =>
        prev.top === next.top && prev.right === next.right && prev.bottom === next.bottom ? prev : next,
      );
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (bar.current) ro.observe(bar.current);
    if (dock.current) ro.observe(dock.current);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  // Let the globe arrive first, then flip the board in.
  const onReady = useCallback(() => {
    window.setTimeout(() => setLive(true), reducedMotion ? 0 : 900);
  }, [reducedMotion]);

  const rows: BoardRow[] = useMemo(
    () =>
      plan.map((r) => {
        const w = windowById[r.windowId];
        const city = cities[r.cityId];
        return {
          windowId: r.windowId,
          date: boardDate(w),
          dateSpoken: `${spokenDate(w.start)} to ${Number(w.end.slice(8))}`,
          city: city.name,
          fare: sampleFare(city, w),
          high: sampleHigh(city, w),
          status: r.status,
        };
      }),
    [plan],
  );

  const selected = plan.find((r) => r.windowId === selectedId) ?? null;

  const arcs: ArcSpec[] = useMemo(
    () =>
      plan.map((r) => ({
        id: `${r.windowId}-${r.cityId}`,
        from: home,
        to: cities[r.cityId],
        status: r.status,
        selected: r.windowId === selectedId,
      })),
    [plan, selectedId],
  );

  const pins: PinSpec[] = useMemo(
    () => [
      { id: home.id, lat: home.lat, lon: home.lon, accent: home.accent, kind: "home", sticker: false, selected: false },
      ...plan.map((r): PinSpec => {
        const c = cities[r.cityId];
        return {
          id: c.id,
          lat: c.lat,
          lon: c.lon,
          accent: c.accent,
          kind: "city",
          sticker: r.status === "done",
          selected: r.windowId === selectedId,
        };
      }),
    ],
    [plan, selectedId],
  );

  const labels: GlobeLabel[] = useMemo(
    () => [
      { id: home.id, name: home.name, lat: home.lat, lon: home.lon, kind: "home", side: home.labelSide, selected: false, sticker: false },
      ...plan.map((r): GlobeLabel => {
        const c = cities[r.cityId];
        return {
          id: c.id,
          name: c.name,
          lat: c.lat,
          lon: c.lon,
          kind: "city",
          side: c.labelSide,
          selected: r.windowId === selectedId,
          sticker: r.status === "done",
          statusLabel: STATUS_LABEL[r.status],
        };
      }),
    ],
    [plan, selectedId],
  );

  const select = useCallback(
    (windowId: string | null) => {
      setSelectedId(windowId);
      const row = plan.find((r) => r.windowId === windowId);
      if (row) {
        const c = cities[row.cityId];
        const mid = midpoint(home.lat, home.lon, c.lat, c.lon);
        setFocus((f) => ({ ...mid, key: (f?.key ?? 0) + 1 }));
      } else {
        setFocus((f) => ({ lat: OVERVIEW.lat, lon: OVERVIEW.lon, key: (f?.key ?? 0) + 1 }));
      }
      navigator.vibrate?.(8);
    },
    [plan],
  );

  const selectCity = useCallback(
    (cityId: string) => {
      if (cityId === home.id) return select(null);
      const row = plan.find((r) => r.cityId === cityId);
      if (row) select(row.windowId === selectedId ? null : row.windowId);
    },
    [plan, select, selectedId],
  );

  const advance = () => {
    if (!selected) return;
    const next = NEXT_STATUS[selected.status];
    if (!next) return;
    setPlan((p) => p.map((r) => (r.windowId === selected.windowId ? { ...r, status: next } : r)));
    navigator.vibrate?.(next === "done" ? [10, 40, 18] : 10);
  };

  const shuffle = () => {
    setPlan((p) => shuffleIdeas(p));
    setSelectedId(null);
    navigator.vibrate?.(8);
  };

  const fetched = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(
    new Date(`${faresFetchedAt}T00:00:00Z`),
  );
  const spring = reducedMotion ? motionTokens.fade : motionTokens.spring.bouncy;
  const action = selected ? ACTION_LABEL[selected.status] : null;

  return (
    <main className="app">
      <h1 className="sr-only">Abroad! Your semester on one map</h1>

      <GlobeCanvas
        theme={theme}
        arcs={arcs}
        pins={pins}
        labels={labels}
        insets={insets}
        overview={OVERVIEW}
        focus={focus}
        reducedMotion={reducedMotion}
        onSelect={selectCity}
        onReady={onReady}
      />

      <header ref={bar} className="topbar">
        <Logo />
        <div className="topbar-side">
          <HomeClock />
          <ThemeToggle theme={theme} onToggle={() => setTheme((t) => (t === "day" ? "night" : "day"))} />
        </div>
      </header>

      <div ref={dock} className="dock">
        <div className="nudge-slot" aria-live="polite">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div
              key={selected ? `${selected.windowId}-${selected.cityId}-${selected.status}` : "hint"}
              className="nudge"
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, transition: { duration: 0.1 } }}
              transition={spring}
            >
              <p className="nudge-text">{selected ? nudgeText(selected) : "Tap a departure to see it on the globe."}</p>
              {action && (
                <motion.button
                  type="button"
                  className="nudge-action"
                  whileTap={reducedMotion ? undefined : { scale: 0.94 }}
                  transition={motionTokens.spring.snappy}
                  onClick={advance}
                >
                  {action}
                </motion.button>
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        <DepartureBoard
          rows={rows}
          from={home.name}
          selectedId={selectedId}
          live={live}
          fetchedLabel={fetched}
          canShuffle={plan.filter((r) => r.status === "idea").length > 1}
          onSelect={(id) => select(id === selectedId ? null : id)}
          onShuffle={shuffle}
        />
      </div>
    </main>
  );
}
