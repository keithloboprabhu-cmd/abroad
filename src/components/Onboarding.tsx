"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useReducedMotion } from "motion/react";
import { CITIES, CITY_LIST, REGIONS } from "@/data/cities";
import { diffDays, formatRange, isISODate } from "@/lib/dates";
import type { Semester } from "@/lib/model";
import { benchText } from "@/lib/optimizer/optimize";
import { replan } from "@/lib/plan";
import { useSemester, type WeekendLength } from "@/lib/store";
import { useTheme } from "@/lib/theme";
import { sortWindows, windowDays } from "@/lib/windows";
import { Globe } from "./Globe";
import { buildGlobe } from "./globeData";
import { SemesterCalendar } from "./SemesterCalendar";
import { TopBar } from "./TopBar";
import { useAppReady } from "./useAppReady";
import { useInsets } from "./useInsets";
import { WindowEditor } from "./WindowEditor";
import { WishlistEditor } from "./WishlistEditor";
import "./app.css";
import "./ui.css";
import "./onboarding.css";

const STEPS = ["Home base", "Wishlist", "Free time", "First draft"];

const WEEKEND_OPTIONS: { n: WeekendLength; label: string }[] = [
  { n: 2, label: "Sat to Sun" },
  { n: 3, label: "Fri to Sun" },
  { n: 4, label: "Fri to Mon" },
  { n: 5, label: "Thu to Mon" },
];

/** Only what the planner uses: where you live and when the semester runs. */
interface Form {
  cityId: string;
  start: string;
  end: string;
}

/** A sensible first guess at term dates: the next spring or fall term. */
function guessDates(now: Date): { start: string; end: string } {
  const y = now.getFullYear();
  const m = now.getMonth();
  if (m >= 4 && m <= 8) return { start: `${y}-09-01`, end: `${y}-12-15` };
  const year = m >= 9 ? y + 1 : y;
  return { start: `${year}-01-11`, end: `${year}-04-23` };
}

function initialForm(semester: Semester | null): Form {
  if (semester) return { cityId: semester.cityId, start: semester.start, end: semester.end };
  return { cityId: "", ...guessDates(new Date()) };
}

function validate(f: Form): Partial<Record<keyof Form, string>> {
  const e: Partial<Record<keyof Form, string>> = {};
  if (!CITIES[f.cityId]) e.cityId = "Pick the city you'll live in. You can tap it on the globe.";
  if (!isISODate(f.start)) e.start = "Add the day your semester starts.";
  if (!isISODate(f.end)) e.end = "Add the day your semester ends.";
  if (!e.start && !e.end) {
    const days = diffDays(f.start, f.end);
    if (days <= 0) e.end = "Pick an end date after the start.";
    else if (days < 21) e.end = "That's under three weeks. Check the dates.";
    else if (days > 330) e.end = "That's most of a year. Plan one semester at a time.";
  }
  return e;
}

function Flow() {
  const router = useRouter();
  const reducedMotion = useReducedMotion() ?? false;
  const theme = useTheme((s) => s.theme);
  const store = useSemester();
  const { semester, wishlist, windows, events, trips, weekendLength } = store;

  const [step, setStep] = useState(0);
  const [form, setForm] = useState<Form>(() => initialForm(useSemester.getState().semester));
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});
  const [selectedWindowId, setSelectedWindowId] = useState<string | null>(null);
  const [focusCityId, setFocusCityId] = useState<string | null>(null);

  const bar = useRef<HTMLElement>(null);
  const dock = useRef<HTMLDivElement>(null);
  const insets = useInsets(bar, dock);

  const home = step === 0 ? (CITIES[form.cityId] ?? null) : semester ? CITIES[semester.cityId] : null;
  const sorted = useMemo(() => sortWindows(windows), [windows]);
  const selectedWindow = windows.find((w) => w.id === selectedWindowId) ?? null;
  const tripByWindow = useMemo(() => new Map(trips.map((t) => [t.windowId, t])), [trips]);

  const globe = useMemo(
    () =>
      buildGlobe({
        home,
        wishlist: step >= 1 ? wishlist : [],
        trips: step === 3 ? trips : [],
        selectedCityId: focusCityId,
        showCandidates: step <= 1,
        showRanks: step === 1 || step === 2,
      }),
    [home, wishlist, trips, step, focusCityId],
  );

  const set = <K extends keyof Form>(key: K, value: Form[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };

  const onGlobeSelect = (id: string) => {
    if (step === 0) set("cityId", id);
    else if (step === 1 && id !== semester?.cityId) store.toggleWish(id);
    else setFocusCityId((c) => (c === id ? null : id));
    navigator.vibrate?.(8);
  };

  const next = () => {
    if (step === 0) {
      const e = validate(form);
      setErrors(e);
      if (Object.keys(e).length > 0) return;
      const before = useSemester.getState().semester;
      store.setSemester({
        cityId: form.cityId,
        // Kept for a later sign-in; nothing asks for them up front.
        university: before?.university ?? "",
        housingAddress: before?.housingAddress ?? "",
        start: form.start,
        end: form.end,
        homeAirports: before?.homeAirports ?? [],
      });
    }
    // Most students are free most weekends: start with all of them marked, and take off the busy ones.
    if (step === 1 && useSemester.getState().windows.length === 0) store.markAllWeekends();
    if (step === 2) store.replan();
    if (step === 3) {
      router.push("/");
      return;
    }
    setFocusCityId(null);
    setStep((s) => s + 1);
  };

  const canNext = step === 1 ? wishlist.length > 0 : step === 2 ? windows.length > 0 : true;
  // The draft is the optimizer's own output, so running it again gives the same plan plus the bench.
  const bench = useMemo(
    () => (step === 3 ? (replan({ ...useSemester.getState(), trips, wishlist, windows })?.bench ?? []) : []),
    [step, trips, wishlist, windows],
  );

  return (
    <main className="app">
      <Globe
        theme={theme}
        arcs={globe.arcs}
        pins={globe.pins}
        labels={globe.labels}
        insets={insets}
        overview={globe.overview}
        focus={null}
        reducedMotion={reducedMotion}
        onSelect={onGlobeSelect}
      />

      <TopBar ref={bar} />

      <div ref={dock} className="dock dock-tall">
        <section className="sheet" aria-labelledby="step-title">
          <div className="sheet-head">
            <p className="steps" aria-label={`Step ${step + 1} of ${STEPS.length}: ${STEPS[step]}`}>
              {STEPS.map((name, i) => (
                <i key={name} data-state={i < step ? "done" : i === step ? "now" : "todo"} />
              ))}
              <span>
                Step {step + 1} of {STEPS.length}
              </span>
            </p>

            {step === 0 && (
              <>
                <h1 id="step-title" className="sheet-title">
                  Where&rsquo;s home this semester?
                </h1>
                <p className="sheet-lede">Abroad! fits your weekend trips around your semester. Three quick questions: where you live, where you want to go, and when you&rsquo;re free.</p>
              </>
            )}
            {step === 1 && (
              <>
                <h1 id="step-title" className="sheet-title">
                  Where do you want to go?
                </h1>
                <p className="sheet-lede">Add every city you&rsquo;d like to see. Mark the ones you can&rsquo;t miss as Must; you can change this any time.</p>
              </>
            )}
            {step === 2 && (
              <>
                <h1 id="step-title" className="sheet-title">
                  When are you free?
                </h1>
                <p className="sheet-lede">Every weekend starts out free. Tap any weekend you&rsquo;re busy to take it off. You can change this any time.</p>
              </>
            )}
            {step === 3 && (
              <>
                <h1 id="step-title" className="sheet-title">
                  Your first draft
                </h1>
                <p className="sheet-lede">
                  {trips.length} of your {windows.length} free weekends have a city. Nothing is booked; these are ideas you can change on the map.
                  {trips.length < windows.length ? " Open weekends stay free until you add more cities." : ""}
                </p>
              </>
            )}
          </div>

          <div className="sheet-body">
            {step === 0 && (
              <form
                id="home-form"
                noValidate
                onSubmit={(e) => {
                  e.preventDefault();
                  next();
                }}
              >
                <label className="field">
                  <span>City</span>
                  <select value={form.cityId} onChange={(e) => set("cityId", e.target.value)} aria-invalid={Boolean(errors.cityId)}>
                    <option value="">Pick a city</option>
                    {REGIONS.map((region) => (
                      <optgroup key={region} label={region}>
                        {CITY_LIST.filter((c) => c.region === region).map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}, {c.country}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </label>
                {errors.cityId && <p className="field-error">{errors.cityId}</p>}

                <div className="field-row">
                  <label className="field">
                    <span>Semester starts</span>
                    <input type="date" value={form.start} onChange={(e) => set("start", e.target.value)} aria-invalid={Boolean(errors.start)} />
                  </label>
                  <label className="field">
                    <span>Semester ends</span>
                    <input type="date" value={form.end} onChange={(e) => set("end", e.target.value)} aria-invalid={Boolean(errors.end)} />
                  </label>
                </div>
                {errors.start && <p className="field-error">{errors.start}</p>}
                {errors.end && <p className="field-error">{errors.end}</p>}

              </form>
            )}

            {step === 1 && <WishlistEditor home={home} guideLinks={false} />}

            {step === 2 && semester && (
              <>
                <div className="field">
                  <span id="weekend-label">A usual weekend for you</span>
                  <div className="chips" role="radiogroup" aria-labelledby="weekend-label">
                    {WEEKEND_OPTIONS.map((o) => (
                      <button
                        key={o.n}
                        type="button"
                        role="radio"
                        className="chip"
                        aria-checked={weekendLength === o.n}
                        onClick={() => store.setWeekendLength(o.n)}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="tools">
                  <button type="button" className="btn btn-quiet btn-small" onClick={store.markAllWeekends}>
                    Mark every weekend
                  </button>
                  <button
                    type="button"
                    className="btn btn-quiet btn-small"
                    disabled={windows.length === 0}
                    onClick={() => {
                      store.clearWindows();
                      setSelectedWindowId(null);
                    }}
                  >
                    Clear all
                  </button>
                  <span className="tools-count mono">{windows.length} free</span>
                </div>
                {selectedWindow && (
                  <WindowEditor
                    window={selectedWindow}
                    semester={semester}
                    windows={windows}
                    events={events}
                    onResize={(edge, delta) => store.resizeWindow(selectedWindow.id, edge, delta)}
                    onRemove={() => {
                      store.removeWindow(selectedWindow.id);
                      setSelectedWindowId(null);
                    }}
                  />
                )}
                <SemesterCalendar
                  start={semester.start}
                  end={semester.end}
                  windows={windows}
                  events={events}
                  selectedId={selectedWindowId}
                  onDay={(day) => {
                    store.toggleWeekend(day);
                    const added = useSemester.getState().windows.find((w) => w.start <= day && day <= w.end);
                    setSelectedWindowId(added?.id ?? null);
                  }}
                  onWindow={(id) => setSelectedWindowId((cur) => (cur === id ? null : id))}
                />
              </>
            )}

            {step === 3 && semester && (
              <>
                <ol className="rows" aria-label="Draft plan by weekend">
                  {sorted.map((w) => {
                    const t = tripByWindow.get(w.id);
                    const c = t ? CITIES[t.cityId] : null;
                    return (
                      <li className="row" key={w.id} data-open={!c || undefined}>
                        <span className="row-date mono">{formatRange(w.start, w.end)}</span>
                        <div className="row-main">
                          <div className="row-title">{c ? c.name : "Open"}</div>
                          <div className="row-sub">{windowDays(w)} days</div>
                        </div>
                      </li>
                    );
                  })}
                </ol>
                {bench.length > 0 && (
                  <section className="bench" aria-labelledby="bench-title">
                    <h2 id="bench-title" className="bench-title">
                      On the bench <span className="mono">{bench.length}</span>
                    </h2>
                    <p className="row-sub">These have no weekend yet. Free up a weekend or move them up your list.</p>
                    <ul className="bench-rows">
                      {bench.slice(0, 6).map((b) => (
                        <li key={b.cityId}>
                          <strong>{CITIES[b.cityId].name}</strong> <span>{benchText(b)}</span>
                        </li>
                      ))}
                    </ul>
                    {bench.length > 6 && <p className="row-sub">And {bench.length - 6} more.</p>}
                  </section>
                )}
                <p className="sheet-lede draft-next">
                  Next, <Link href="/schedule">add your class schedule</Link> to find long weekends you might be missing.
                </p>
              </>
            )}
          </div>

          <div className="sheet-foot">
            {step === 0 ? (
              <button
                type="button"
                className="btn btn-quiet"
                onClick={() => {
                  store.loadDemo();
                  router.push("/");
                }}
              >
                Try the demo
              </button>
            ) : (
              <button type="button" className="btn btn-quiet" onClick={() => setStep((s) => s - 1)}>
                Back
              </button>
            )}
            {!canNext && <p className="sheet-hint">{step === 1 ? "Add a city to go on." : "Mark a free weekend to go on."}</p>}
            <button type="button" className="btn btn-primary" onClick={next} disabled={!canNext}>
              {step === 3 ? "Open my map" : step === 2 ? "Draft my semester" : "Next"}
            </button>
          </div>
        </section>
      </div>
    </main>
  );
}

/** First-run setup: home base, wishlist, free windows, then a first draft plan. */
export function Onboarding() {
  const ready = useAppReady();
  // Wait for saved data so someone editing their setup sees it filled in.
  return ready ? <Flow /> : <main className="app" aria-busy="true" />;
}
