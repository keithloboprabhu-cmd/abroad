"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { motion as motionTokens } from "@/design/tokens";
import { CITIES } from "@/data/cities";
import { faresFetchedAt, sampleFare, sampleHigh } from "@/data/sample";
import { midpoint } from "@/globe/geo";
import { addDays, boardDate, dayOfMonth, diffDays, formatLong } from "@/lib/dates";
import type { City, Trip, TripStatus } from "@/lib/model";
import { useSemester } from "@/lib/store";
import { useTheme } from "@/lib/theme";
import { sortWindows } from "@/lib/windows";
import { DepartureBoard, type BoardRow } from "./DepartureBoard";
import { Globe } from "./Globe";
import { buildGlobe } from "./globeData";
import { Scrubber, type ScrubStop } from "./Scrubber";
import { TopBar } from "./TopBar";
import { useAppReady } from "./useAppReady";
import { useInsets } from "./useInsets";
import "./app.css";
import "./ui.css";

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

function nudgeText(trip: Trip, city: City, fare: number, start: string): string {
  const when = formatLong(start);
  switch (trip.status) {
    case "idea":
      return `${city.name}'s €${fare} on ${when}. Plan it?`;
    case "planned":
      return `${city.name}'s planned for ${when}. Booked yet?`;
    case "booked":
      return `${city.name}'s booked for ${when}. Been and back?`;
    case "done":
      return `${city.name}'s in your sticker book.`;
  }
}

function SemesterMap({ home }: { home: City }) {
  const reducedMotion = useReducedMotion() ?? false;
  const theme = useTheme((s) => s.theme);
  const semester = useSemester((s) => s.semester)!;
  const windows = useSemester((s) => s.windows);
  const trips = useSemester((s) => s.trips);
  const wishlist = useSemester((s) => s.wishlist);
  const setTripStatus = useSemester((s) => s.setTripStatus);
  const shuffleIdeas = useSemester((s) => s.shuffleIdeas);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [focus, setFocus] = useState<{ lat: number; lon: number; key: number } | null>(null);
  const [live, setLive] = useState(false);
  const [boardOpen, setBoardOpen] = useState(false);
  const [scrubDay, setScrubDay] = useState(semester.start);

  const bar = useRef<HTMLElement>(null);
  const dock = useRef<HTMLDivElement>(null);
  const scrub = useRef<HTMLDivElement>(null);
  const insets = useInsets(bar, dock, scrub);

  const sorted = useMemo(() => sortWindows(windows), [windows]);
  const tripByWindow = useMemo(() => new Map(trips.map((t) => [t.windowId, t])), [trips]);

  const rows: BoardRow[] = useMemo(
    () =>
      sorted.flatMap((w) => {
        const t = tripByWindow.get(w.id);
        const city = t && CITIES[t.cityId];
        if (!t || !city) return [];
        return [
          {
            windowId: w.id,
            date: boardDate(w.start, w.end),
            dateSpoken: `${formatLong(w.start)} to ${dayOfMonth(w.end)}`,
            city: city.name,
            fare: sampleFare(home, city, w),
            high: sampleHigh(city, w),
            status: t.status,
          },
        ];
      }),
    [sorted, tripByWindow, home],
  );

  const stops: ScrubStop[] = useMemo(
    () => sorted.map((w) => ({ window: w, city: CITIES[tripByWindow.get(w.id)?.cityId ?? ""]?.name ?? null })),
    [sorted, tripByWindow],
  );

  const globe = useMemo(
    () => buildGlobe({ home, trips, selectedWindowId: selectedId }),
    [home, trips, selectedId],
  );
  // Frame on the trips, not on which one is selected, so selecting never re-zooms.
  const overview = useMemo(() => buildGlobe({ home, trips }).overview, [home, trips]);

  const selected = trips.find((t) => t.windowId === selectedId) ?? null;
  const selectedWindow = sorted.find((w) => w.id === selectedId) ?? null;
  const selectedCity = selected ? CITIES[selected.cityId] : null;

  /** Point the globe at a trip (or back at everything) without touching the scrubber. */
  const show = useCallback(
    (windowId: string | null) => {
      setSelectedId(windowId);
      const trip = trips.find((t) => t.windowId === windowId);
      const city = trip && CITIES[trip.cityId];
      const target = city ? midpoint(home.lat, home.lon, city.lat, city.lon) : { lat: overview.lat, lon: overview.lon };
      setFocus((f) => ({ ...target, key: (f?.key ?? 0) + 1 }));
    },
    [trips, home, overview.lat, overview.lon],
  );

  const select = useCallback(
    (windowId: string | null) => {
      show(windowId);
      const w = sorted.find((x) => x.id === windowId);
      if (w) setScrubDay(addDays(w.start, Math.floor(diffDays(w.start, w.end) / 2)));
      navigator.vibrate?.(8);
    },
    [show, sorted],
  );

  const onScrub = (day: string) => {
    setScrubDay(day);
    const w = sorted.find((x) => x.start <= day && day <= x.end);
    const target = w && tripByWindow.has(w.id) ? w.id : null;
    if (target !== selectedId) {
      show(target);
      navigator.vibrate?.(6);
    }
  };

  const selectCity = (cityId: string) => {
    if (cityId === home.id) return select(null);
    const trip = trips.find((t) => t.cityId === cityId);
    if (trip) select(trip.windowId === selectedId ? null : trip.windowId);
  };

  const advance = () => {
    const next = selected && NEXT_STATUS[selected.status];
    if (!selected || !next) return;
    setTripStatus(selected.windowId, next);
    navigator.vibrate?.(next === "done" ? [10, 40, 18] : 10);
  };

  // Let the globe arrive first, then flip the board in.
  const onReady = useCallback(() => {
    window.setTimeout(() => setLive(true), reducedMotion ? 0 : 900);
  }, [reducedMotion]);

  const fetched = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(
    new Date(`${faresFetchedAt}T00:00:00Z`),
  );
  const spring = reducedMotion ? motionTokens.fade : motionTokens.spring.bouncy;
  const action = selected ? ACTION_LABEL[selected.status] : null;

  let nudge: string;
  if (selected && selectedCity && selectedWindow) {
    nudge = nudgeText(selected, selectedCity, sampleFare(home, selectedCity, selectedWindow), selectedWindow.start);
  } else if (trips.length === 0) {
    nudge = windows.length === 0 ? "No free windows yet." : wishlist.length === 0 ? "No wishlist yet." : "No trips drafted yet.";
  } else {
    nudge = "Tap a departure, or drag the timeline.";
  }

  return (
    <main className="app">
      <h1 className="sr-only">Your semester in {home.name}</h1>

      <Globe
        theme={theme}
        arcs={globe.arcs}
        pins={globe.pins}
        labels={globe.labels}
        insets={insets}
        overview={overview}
        focus={focus}
        reducedMotion={reducedMotion}
        onSelect={selectCity}
        onReady={onReady}
      />

      <TopBar ref={bar} clock={{ city: home.name, timeZone: home.tz }} link={{ href: "/schedule", label: "Schedule" }} />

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
              <p className="nudge-text">{nudge}</p>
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
              {trips.length === 0 && (
                <Link href="/onboarding" className="nudge-action">
                  Set up
                </Link>
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        <div ref={scrub} className="scrub-slot">
          <Scrubber start={semester.start} end={semester.end} stops={stops} home={home.name} value={scrubDay} onChange={onScrub} />
        </div>

        <DepartureBoard
          rows={rows}
          from={home.name}
          selectedId={selectedId}
          live={live}
          fetchedLabel={fetched}
          canShuffle={trips.filter((t) => t.status === "idea").length > 1}
          open={boardOpen}
          onToggle={() => setBoardOpen((o) => !o)}
          onSelect={(id) => select(id === selectedId ? null : id)}
          onShuffle={() => {
            shuffleIdeas();
            show(null);
            navigator.vibrate?.(8);
          }}
        />
      </div>
    </main>
  );
}

/** The main screen: your semester on the globe, with the timeline and the departure board. */
export function MapScreen() {
  const ready = useAppReady();
  const router = useRouter();
  const semester = useSemester((s) => s.semester);
  const home = semester ? CITIES[semester.cityId] : null;

  useEffect(() => {
    if (ready && !home) router.replace("/onboarding");
  }, [ready, home, router]);

  return ready && home ? <SemesterMap home={home} /> : <main className="app" aria-busy="true" />;
}
