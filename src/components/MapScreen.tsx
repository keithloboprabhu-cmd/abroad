"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { motion as motionTokens } from "@/design/tokens";
import { CITIES, tripTitle } from "@/data/cities";
import { midpoint } from "@/globe/geo";
import { addDays, boardDate, dayOfMonth, diffDays, formatLong, formatRange } from "@/lib/dates";
import { friendsOn, nameList } from "@/lib/friends";
import type { City } from "@/lib/model";
import { explain } from "@/lib/optimizer/score";
import type { PlanContext } from "@/lib/plan";
import { useSemester } from "@/lib/store";
import { useTheme } from "@/lib/theme";
import { sortWindows } from "@/lib/windows";
import { DepartureBoard, type BoardRow } from "./DepartureBoard";
import { Globe } from "./Globe";
import { buildGlobe } from "./globeData";
import { Scrubber, type ScrubStop } from "./Scrubber";
import { navFrom } from "./nav";
import { TopBar } from "./TopBar";
import { useAppReady } from "./useAppReady";
import { useInsets } from "./useInsets";
import { money } from "@/data/rates";
import { homeStats } from "@/lib/wrapped";
import { useNudges } from "./useNudges";
import { nextStep, type NextStep } from "@/lib/nextStep";
import type { Nudge } from "@/lib/nudges";

/** A card in the slot above the board: the guide's next step, or a suggestion. */
type Card = Nudge | { id: string; type: "next"; text: string; guide: NextStep };
import { usePlan } from "./usePlan";
import "./app.css";
import "./ui.css";
import { tripCityIds } from "@/lib/model";

const LINKS = navFrom("/");

function SemesterMap({ home, ctx }: { home: City; ctx: PlanContext }) {
  const reducedMotion = useReducedMotion() ?? false;
  const theme = useTheme((s) => s.theme);
  const { state, parts } = usePlan();
  const { windows, trips, wishlist, skipped, weights } = state;
  const semester = state.semester!;
  const store = useSemester();
  const router = useRouter();
  const friends = useSemester((s) => s.friends);
  const presences = useSemester((s) => s.presences);
  const suggestions = useNudges(ctx, state);
  // The guide leads: the one next step for the semester, then the suggestions behind it.
  const guide = useMemo(
    () => nextStep({ today: ctx.today, windows: state.windows, trips: state.trips, wishlist: state.wishlist, hasBudget: ctx.hasBudget, cities: CITIES }),
    [ctx.today, ctx.hasBudget, state.windows, state.trips, state.wishlist],
  );
  const nudges: Card[] = useMemo(() => (guide ? [{ id: `next-${guide.id}`, type: "next" as const, text: guide.title, guide }, ...suggestions] : suggestions), [guide, suggestions]);
  const [nudgeAt, setNudgeAt] = useState(0);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [focus, setFocus] = useState<{ lat: number; lon: number; key: number } | null>(null);
  const [live, setLive] = useState(false);
  const [boardOpen, setBoardOpen] = useState(false);
  const [scrubDay, setScrubDay] = useState(semester.start);
  /** Set while choosing where to move a trip: the window it is leaving. */
  const [movingFrom, setMovingFrom] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const bar = useRef<HTMLElement>(null);
  const dock = useRef<HTMLDivElement>(null);
  const scrub = useRef<HTMLDivElement>(null);
  const insets = useInsets(bar, dock, scrub);

  const sorted = useMemo(() => sortWindows(windows), [windows]);
  const tripByWindow = useMemo(() => new Map(trips.map((t) => [t.windowId, t])), [trips]);

  const rows: BoardRow[] = useMemo(
    () =>
      sorted.map((w) => {
        const t = tripByWindow.get(w.id);
        const city = t ? CITIES[t.cityId] : null;
        return {
          windowId: w.id,
          date: boardDate(w.start, w.end),
          dateSpoken: `${formatLong(w.start)} to ${dayOfMonth(w.end)}`,
          city: t && city ? tripTitle(t) : null,
          flap: t?.also?.length && city ? `${city.name.slice(0, 6)} +${t.also.length}` : undefined,
          fare: city ? ctx.fareFor(city, w) : null,
          deal: city ? Boolean(ctx.dealFor(city, w)?.good) : false,
          high: city ? ctx.highFor(city, w) : null,
          status: t && city ? t.status : "open",
          locked: Boolean(t && (t.locked || t.status === "planned" || t.status === "booked")),
          saved: Boolean(t && (t.flight || t.stay)),
        };
      }),
    [sorted, tripByWindow, ctx],
  );

  const stops: ScrubStop[] = useMemo(
    () => sorted.map((w) => {
        const t = tripByWindow.get(w.id);
        return { window: w, city: t && CITIES[t.cityId] ? tripTitle(t) : null, status: t?.status };
      }),
    [sorted, tripByWindow],
  );

  const selectedWindow = sorted.find((w) => w.id === selectedId) ?? null;
  const selected = selectedId ? (tripByWindow.get(selectedId) ?? null) : null;
  const selectedCity = selected ? CITIES[selected.cityId] : null;
  const openSelected = Boolean(selectedWindow && !selected);

  // Where friends are on the day the timeline is on.
  const friendSpots = useMemo(() => friendsOn(scrubDay, friends, presences), [scrubDay, friends, presences]);
  const friendsByCity = useMemo(() => {
    const out = new Map<string, string[]>();
    for (const [cityId, spots] of friendSpots) out.set(cityId, spots.map((x) => x.friend.name));
    return out;
  }, [friendSpots]);

  // An open window lights up the wishlist by price, so the cheap picks stand out.
  const globe = useMemo(
    () =>
      buildGlobe({
        home,
        trips,
        showDots: true,
        wishlist: openSelected ? wishlist : [],
        selectedWindowId: selectedId,
        // Only cities that could still go there glow: not ones already planned, booked or done.
        fareOf:
          openSelected && selectedWindow
            ? (c) => (trips.some((t) => tripCityIds(t).includes(c.id) && t.status !== "idea") ? null : ctx.fareFor(c, selectedWindow))
            : undefined,
        friendsByCity,
      }),
    [home, trips, wishlist, selectedId, openSelected, selectedWindow, ctx, friendsByCity],
  );
  // Frame on the trips, not on which one is selected, so selecting never re-zooms.
  const overview = useMemo(() => buildGlobe({ home, trips }).overview, [home, trips]);

  /** Point the globe at a window's trip (or back at everything) without touching the scrubber. */
  const show = useCallback(
    (windowId: string | null) => {
      setSelectedId(windowId);
      setNotice(null);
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

  // Move a trip to another weekend, by the Move button or by dragging its row.
  const moveTo = (from: string, to: string) => {
    const moving = tripByWindow.get(from);
    const ok = store.moveTrip(from, to);
    setMovingFrom(null);
    if (ok) {
      select(to);
      navigator.vibrate?.(8);
    } else setNotice(`That swap does not fit. ${moving ? tripTitle(moving) : "This trip"} or the trip it would swap with needs a longer weekend.`);
  };

  const onRow = (windowId: string) => {
    if (movingFrom) {
      if (windowId !== movingFrom) {
        moveTo(movingFrom, windowId);
      } else {
        setMovingFrom(null);
      }
      return;
    }
    select(windowId === selectedId ? null : windowId);
  };

  const onScrub = (day: string) => {
    setScrubDay(day);
    const w = sorted.find((x) => x.start <= day && day <= x.end);
    const target = w?.id ?? null;
    if (target !== selectedId) {
      show(target);
      navigator.vibrate?.(6);
    }
  };

  const selectCity = (cityId: string) => {
    if (cityId === home.id) return select(null);
    // With an open window selected, tapping a city puts it there.
    const trip = trips.find((t) => tripCityIds(t).includes(cityId));
    if (openSelected && selectedWindow && (!trip || trip.status === "idea")) {
      store.setDestination(selectedWindow.id, cityId);
      navigator.vibrate?.(10);
      return;
    }
    if (trip) select(trip.windowId === selectedId ? null : trip.windowId);
  };

  // Friends in the same city as you on the timeline's day.
  const scrubWindow = sorted.find((x) => x.start <= scrubDay && scrubDay <= x.end);
  const myCityId = (scrubWindow && tripByWindow.get(scrubWindow.id)?.cityId) || home.id;
  const withMe = (friendSpots.get(myCityId) ?? []).map((x) => x.friend.name);

  const nudge = nudges.length ? nudges[Math.min(nudgeAt, nudges.length - 1)] : null;
  const runNudge = () => {
    if (nudge && "guide" in nudge) {
      const a = nudge.guide.action;
      if ("href" in a) router.push(a.href);
      else if (a.run === "replan") store.replan();
      else store.setTripStatus(a.windowId, "done");
      return;
    }
    const a = nudge?.action;
    if (!a) return;
    if (a.kind === "place") {
      store.setDestination(a.windowId, a.cityId);
      select(a.windowId);
    } else if (a.kind === "move") {
      if (store.moveTrip(a.from, a.to)) select(a.to);
    } else if (a.kind === "open") {
      router.push(`/trip?w=${a.windowId}`);
    } else {
      router.push("/budget");
    }
    navigator.vibrate?.(10);
  };

  const stats = useMemo(() => homeStats(home, windows, trips, CITIES, ctx.today), [home, windows, trips, ctx.today]);

  // Let the globe arrive first, then flip the board in.
  const onReady = useCallback(() => {
    window.setTimeout(() => setLive(true), reducedMotion ? 0 : 900);
  }, [reducedMotion]);

  const fareNote = ctx.faresSeen
    ? `Round-trip fares seen on Aviasales, ${new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(ctx.faresSeen))}. Green is a good deal for that weekday.${ctx.fareSource === "sample" ? " Sample data." : ""}`
    : "Fares for your cities arrive after tonight's update from Aviasales.";
  const spring = reducedMotion ? motionTokens.fade : motionTokens.spring.bouncy;

  // What the card above the board says about the current selection.
  let text: string;
  let detail: string | null = null;
  if (movingFrom) {
    text = `Tap the weekend on the board to move ${CITIES[tripByWindow.get(movingFrom)?.cityId ?? ""]?.name ?? "this trip"} to.`;
  } else if (notice) {
    text = notice;
  } else if (selected && selectedCity && selectedWindow) {
    const deal = ctx.dealFor(selectedCity, selectedWindow);
    text = `${selectedCity.name}, ${formatRange(selectedWindow.start, selectedWindow.end)}${deal ? `, €${deal.quote.price}${deal.good ? `, a good deal` : ""}` : ""}`;
    detail = parts[selectedWindow.id] ? `${explain(parts[selectedWindow.id])}.` : null;
  } else if (selectedWindow) {
    text = `${formatRange(selectedWindow.start, selectedWindow.end)} is free.`;
    detail = skipped.includes(selectedWindow.id)
      ? "You kept it free. Tap a city on the map to go there."
      : "Tap a glowing city on the map to go there. Brighter is cheaper.";
  } else if (windows.length === 0) {
    text = "No free weekends yet. Mark the ones you have free.";
  } else if (trips.length === 0) {
    text = wishlist.length === 0 ? "Add cities you want to see, and Abroad! fits them into your weekends." : "Nothing planned yet. Press Re-plan to fill your free weekends.";
  } else {
    text = "Tap a trip on the board to see it, then Open trip to plan the days.";
  }
  const tripStarted = selected?.status === "idea";
  const showNudge = Boolean(nudge && !selectedWindow && !movingFrom && !notice);
  if (showNudge && nudge) {
    text = nudge.text;
    detail = "guide" in nudge ? nudge.guide.detail : null;
  }
  const NUDGE_KIND = { next: "Next step", price: "Price", friend: "Friends", budget: "Budget" } as const;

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

      <TopBar ref={bar} clock={{ city: home.name, timeZone: home.tz }} links={LINKS}>
        <ul className="home-stats" aria-label="Your semester at a glance">
          {stats.next && (
            <li>
              <Link className="home-stat" href={`/trip?w=${stats.next.window.id}`}>
                <strong>{stats.next.city.name}</strong>
                {stats.next.days === 0 ? "now" : stats.next.days === 1 ? "tomorrow" : `in ${stats.next.days} days`}
                {stats.next.trip.status === "idea" ? ", if you go" : ""}
              </Link>
            </li>
          )}
          <li>
            <Link className="home-stat" href="/budget">
              {ctx.hasBudget ? (
                <>
                  <strong>{money(ctx.summary.left, state.budget.currency)}</strong> left
                </>
              ) : (
                "Set a budget"
              )}
            </Link>
          </li>
          <li>
            <Link className="home-stat" href="/schedule">
              <strong>{stats.windowsLeft}</strong> free {stats.windowsLeft === 1 ? "weekend" : "weekends"} left
            </Link>
          </li>
          {stats.countries.length > 0 && (
            <li>
              <Link className="home-stat" href="/stamps">
                <strong>{stats.countries.length}</strong> {stats.countries.length === 1 ? "country" : "countries"} visited
              </Link>
            </li>
          )}
        </ul>
      </TopBar>

      {/* --bar-bottom: where the top bar ends, so the open board can stop there on phones. */}
      <div ref={dock} className="dock" data-board={boardOpen || movingFrom ? "open" : undefined} style={{ "--bar-bottom": `${insets.top}px` } as CSSProperties}>
        <div className="nudge-slot" aria-live="polite">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div
              key={`${movingFrom ?? ""}|${notice ?? ""}|${selectedId ?? "hint"}|${selected?.cityId ?? ""}|${selected?.locked ? "l" : ""}|${showNudge ? nudge?.id : ""}`}
              className="nudge"
              data-tall={Boolean((selectedWindow && !movingFrom) || showNudge) || undefined}
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, transition: { duration: 0.1 } }}
              transition={spring}
            >
              <div className="nudge-main">
                {showNudge && nudge && (
                  <p className="nudge-kind" data-type={nudge.type}>
                    <i aria-hidden="true" />
                    {NUDGE_KIND[nudge.type]}
                    {nudges.length > 1 && (
                      <span className="mono">
                        {Math.min(nudgeAt, nudges.length - 1) + 1} of {nudges.length}
                      </span>
                    )}
                  </p>
                )}
                <p className="nudge-text">{text}</p>
                {detail && <p className="nudge-detail">{detail}</p>}
              </div>

              {showNudge && nudge && (
                <div className="nudge-actions">
                  {!("guide" in nudge) && (
                    <button type="button" className="btn btn-quiet btn-small" onClick={() => store.dismissNudge(nudge.id)}>
                      Not now
                    </button>
                  )}
                  {nudges.length > 1 && (
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label="Next suggestion"
                      onClick={() => setNudgeAt((i) => (Math.min(i, nudges.length - 1) + 1) % nudges.length)}
                    >
                      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                        <path d="m6 3 5 5-5 5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </button>
                  )}
                  {"guide" in nudge ? (
                    <button type="button" className="nudge-action" onClick={runNudge}>
                      {nudge.guide.action.label}
                    </button>
                  ) : (
                    nudge.action && (
                      <button type="button" className="nudge-action" onClick={runNudge}>
                        {nudge.action.label}
                      </button>
                    )
                  )}
                </div>
              )}

              {movingFrom && (
                <button type="button" className="btn btn-quiet btn-small" onClick={() => setMovingFrom(null)}>
                  Cancel
                </button>
              )}

              {!movingFrom && selectedWindow && (
                <div className="nudge-actions">
                  {selected && (
                    <>
                      {tripStarted && (
                        <button
                          type="button"
                          className="icon-btn"
                          aria-pressed={Boolean(selected.locked)}
                          aria-label={selected.locked ? "Unlock this pick" : "Lock this pick"}
                          title={selected.locked ? "Unlock: let the planner move it" : "Lock: keep it here when re-planning"}
                          onClick={() => store.toggleLock(selectedWindow.id)}
                        >
                          <svg viewBox="0 0 12 14" width="14" height="16" aria-hidden="true">
                            <path
                              d={selected.locked ? "M3.4 6V4.2a2.6 2.6 0 0 1 5.2 0V6" : "M3.4 6V4.2a2.6 2.6 0 0 1 5-1"}
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="1.8"
                              strokeLinecap="round"
                            />
                            <rect x="1.5" y="6" width="9" height="7" rx="2" fill="currentColor" />
                          </svg>
                        </button>
                      )}
                      {/* Moving a trip drops its saved flight and bed, which were for these dates. */}
                      {!selected.flight && !selected.stay && (
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label="Move to another weekend"
                          title="Move to another weekend"
                          onClick={() => setMovingFrom(selectedWindow.id)}
                        >
                          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                            <path
                              d="M8 2v12M4.5 5.5 8 2l3.5 3.5M4.5 10.5 8 14l3.5-3.5"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                        </button>
                      )}
                      {selected.status === "idea" && (
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={`Remove ${selectedCity?.name} from this weekend`}
                          title="Remove it and keep the weekend free"
                          onClick={() => store.removeTrip(selectedWindow.id)}
                        >
                          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                            <path d="m4 4 8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
                          </svg>
                        </button>
                      )}
                    </>
                  )}
                  {!selected && skipped.includes(selectedWindow.id) && (
                    <button type="button" className="btn btn-quiet btn-small" onClick={() => store.reopenWindow(selectedWindow.id)}>
                      Let the planner fill it
                    </button>
                  )}
                  <Link href={`/trip?w=${selectedWindow.id}`} className="nudge-action">
                    {selected ? "Open trip" : "Pick a city"}
                  </Link>
                </div>
              )}

              {!selectedWindow && !movingFrom && !(showNudge && nudge) && windows.length === 0 && (
                <Link href="/schedule" className="nudge-action">
                  Mark free weekends
                </Link>
              )}
              {!selectedWindow && !movingFrom && !(showNudge && nudge) && windows.length > 0 && wishlist.length === 0 && (
                <Link href="/city" className="nudge-action">
                  Add cities
                </Link>
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        <div ref={scrub} className="scrub-slot">
          <Scrubber
            start={semester.start}
            end={semester.end}
            stops={stops}
            home={home.name}
            value={scrubDay}
            onChange={onScrub}
            company={withMe.length ? `${nameList(withMe)} ${withMe.length === 1 ? "is" : "are"} here too` : null}
          />
        </div>

        <DepartureBoard
          rows={rows}
          from={home.name}
          selectedId={movingFrom ?? selectedId}
          live={live}
          fareNote={fareNote}
          weights={weights}
          open={boardOpen || Boolean(movingFrom)}
          onToggle={() => setBoardOpen((o) => !o)}
          onSelect={onRow}
          onMove={moveTo}
          onWeights={store.setWeights}
          onReplan={() => {
            store.replan();
            setMovingFrom(null);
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
  const { ctx } = usePlan();

  useEffect(() => {
    if (ready && !ctx) router.replace("/onboarding");
  }, [ready, ctx, router]);

  return ready && ctx ? <SemesterMap home={ctx.home} ctx={ctx} /> : <main className="app" aria-busy="true" />;
}
