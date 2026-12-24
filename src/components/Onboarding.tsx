"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useReducedMotion } from "motion/react";
import { CITIES, CITY_LIST, REGIONS, tripTitle } from "@/data/cities";
import { diffDays, formatRange, isISODate, rangesOverlap } from "@/lib/dates";
import type { DatedEvent, Semester } from "@/lib/model";
import { benchText } from "@/lib/optimizer/optimize";
import { DEFAULT_WEIGHTS, type Weights } from "@/lib/optimizer/score";
import { replan, todayISO } from "@/lib/plan";
import { nextStep } from "@/lib/nextStep";
import { RATES } from "@/data/rates";
import { useSemester, type WeekendLength } from "@/lib/store";
import { useTheme } from "@/lib/theme";
import { sortWindows, suggestWindows, windowDays } from "@/lib/windows";
import { Globe } from "./Globe";
import { buildGlobe } from "./globeData";
import { SemesterCalendar } from "./SemesterCalendar";
import { TopBar } from "./TopBar";
import { useAppReady } from "./useAppReady";
import { useInsets } from "./useInsets";
import { WindowEditor } from "./WindowEditor";
import { AddFriends, FriendCard } from "./FriendsEditor";
import { ClassList, DateList } from "./ScheduleEditor";
import { Tabs } from "./Tabs";
import { WishlistEditor } from "./WishlistEditor";
import "./app.css";
import "./ui.css";
import "./onboarding.css";

type StepId = "home" | "wishlist" | "timetable" | "weekends" | "friends" | "budget" | "draft";
const STEPS: { id: StepId; name: string }[] = [
  { id: "home", name: "Home base" },
  { id: "wishlist", name: "Wishlist" },
  { id: "timetable", name: "Classes, exams and breaks" },
  { id: "weekends", name: "Free time" },
  { id: "friends", name: "Friends" },
  { id: "budget", name: "Budget and travel style" },
  { id: "draft", name: "First draft" },
];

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

const CURRENCIES = Object.keys(RATES).sort((a, b) => (a === "USD" ? -1 : b === "USD" ? 1 : a.localeCompare(b)));

/** What matters more when two weekends compete for a city. */
const PRIORITIES: { label: string; hint: string; weights: Weights }[] = [
  { label: "Cheaper fares", hint: "Goes when flights are cheapest", weights: { price: 80, weather: 20 } },
  { label: "A bit of both", hint: "Balances fares and weather", weights: DEFAULT_WEIGHTS },
  { label: "Better weather", hint: "Goes when it is warm and dry", weights: { price: 20, weather: 80 } },
];

/** Trip budget and priorities, both optional: the optimizer uses them to choose between weekends. */
function BudgetStep() {
  const budget = useSemester((s) => s.budget);
  const weights = useSemester((s) => s.weights);
  const setBudgetTotal = useSemester((s) => s.setBudgetTotal);
  const setBudgetCurrency = useSemester((s) => s.setBudgetCurrency);
  const setWeights = useSemester((s) => s.setWeights);
  const [total, setTotal] = useState(budget.total > 0 ? String(budget.total) : "");

  return (
    <div className="budget-step">
      <div className="field-row">
        <label className="field">
          <span>Trip budget for the semester</span>
          <input
            type="number"
            inputMode="decimal"
            min={0}
            step={50}
            value={total}
            onChange={(e) => {
              setTotal(e.target.value);
              const n = Number(e.target.value);
              setBudgetTotal(Number.isFinite(n) && n > 0 ? n : 0);
            }}
          />
        </label>
        <label className="field">
          <span>Currency</span>
          <select value={budget.currency} onChange={(e) => setBudgetCurrency(e.target.value)}>
            {CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="field-hint">For flights, beds and days out. A rough number is fine; Abroad! splits it across your free weekends.</p>

      <div className="field">
        <span id="priority-label" className="field-heading">
          What matters more?
        </span>
        <div className="chips" role="radiogroup" aria-labelledby="priority-label">
          {PRIORITIES.map((p) => (
            <button
              key={p.label}
              type="button"
              role="radio"
              className="chip"
              aria-checked={weights.price === p.weights.price && weights.weather === p.weights.weather}
              onClick={() => setWeights(p.weights)}
            >
              {p.label}
            </button>
          ))}
        </div>
        <p className="field-hint">
          {PRIORITIES.find((p) => p.weights.price === weights.price && p.weights.weather === weights.weather)?.hint ?? "Set on the map with Priorities."}
        </p>
      </div>
      <TravelStyle />
    </div>
  );
}

/** How you like to travel: the kind of stay prices every trip, the rest shapes searches and days. */
function TravelStyle() {
  const prefs = useSemester((s) => s.prefs);
  const setPrefs = useSemester((s) => s.setPrefs);
  return (
    <>
      <ChipRadio
        id="stay"
        label="Where you usually sleep"
        value={prefs.stay}
        onChange={(stay) => setPrefs({ stay })}
        options={[
          { value: "hostel", label: "Hostel dorm", hint: "Trip costs use a dorm bed's typical price." },
          { value: "private", label: "Private room or flat", hint: "Trip costs use a private room's typical price." },
        ]}
      />
      <div className="field">
        <button type="button" className="chip" aria-pressed={prefs.stayWithFriends} onClick={() => setPrefs({ stayWithFriends: !prefs.stayWithFriends })}>
          Stay with friends when they can host
        </button>
        <p className="field-hint">{prefs.stayWithFriends ? "Nights with a friend who can host count as free." : "Every night is priced as a paid stay."}</p>
      </div>
      <ChipRadio
        id="bags"
        label="What you fly with"
        value={prefs.bags}
        onChange={(bags) => setPrefs({ bags })}
        options={[
          { value: "personal", label: "Backpack only", hint: "A small under-seat bag, which the cheapest fares usually include." },
          { value: "carry-on", label: "Cabin bag", hint: "Many budget fares charge for one, so each trip reminds you to check." },
          { value: "checked", label: "Checked bag", hint: "Budget fares rarely include one, so each trip reminds you to add the fee." },
        ]}
      />
      <ChipRadio
        id="pace"
        label="How full you like your days"
        value={prefs.pace}
        onChange={(pace) => setPrefs({ pace })}
        options={[
          { value: "relaxed", label: "Relaxed", hint: "Later starts and fewer stops each day." },
          { value: "balanced", label: "Balanced", hint: "A steady day with time to wander." },
          { value: "packed", label: "Packed", hint: "Early starts and as much as fits." },
        ]}
      />
      <div className="field">
        <span id="travelers-label" className="field-heading">
          Usually traveling as
        </span>
        <div className="stepper people-stepper" role="group" aria-labelledby="travelers-label">
          <button type="button" className="icon-btn" aria-label="One fewer person" disabled={prefs.travelers <= 1} onClick={() => setPrefs({ travelers: prefs.travelers - 1 })}>
            &minus;
          </button>
          <span className="stepper-value mono" aria-live="polite">
            {prefs.travelers === 1 ? "Just me" : `${prefs.travelers} people`}
          </span>
          <button type="button" className="icon-btn" aria-label="One more person" disabled={prefs.travelers >= 8} onClick={() => setPrefs({ travelers: prefs.travelers + 1 })}>
            +
          </button>
        </div>
        <p className="field-hint">Flight and stay searches open for this many people. Costs stay per person.</p>
      </div>
    </>
  );
}

/** A labeled row of chips where one is picked, with a hint for the picked one. */
function ChipRadio<T extends string>({
  id,
  label,
  value,
  onChange,
  options,
}: {
  id: string;
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; hint: string }[];
}) {
  return (
    <div className="field">
      <span id={`${id}-label`} className="field-heading">
        {label}
      </span>
      <div className="chips" role="radiogroup" aria-labelledby={`${id}-label`} aria-describedby={`${id}-hint`}>
        {options.map((o) => (
          <button key={o.value} type="button" role="radio" className="chip" aria-checked={value === o.value} onClick={() => onChange(o.value)}>
            {o.label}
          </button>
        ))}
      </div>
      <p id={`${id}-hint`} className="field-hint">
        {options.find((o) => o.value === value)?.hint}
      </p>
    </div>
  );
}

/** Classes, exams and breaks, one list at a time so the step stays short. */
function TimetableStep({ semester }: { semester: Semester }) {
  const classes = useSemester((s) => s.classes);
  const events = useSemester((s) => s.events);
  const [tab, setTab] = useState<"classes" | "exam" | "break">("classes");
  const count = (n: number) => (n ? String(n) : undefined);
  return (
    <Tabs
      label="Timetable"
      value={tab}
      onChange={setTab}
      tabs={[
        { id: "classes", label: "Classes", meta: count(classes.length) },
        { id: "exam", label: "Exams", meta: count(events.filter((e) => e.kind === "exam").length) },
        { id: "break", label: "Breaks", meta: count(events.filter((e) => e.kind === "break").length) },
      ]}
    >
      {tab === "classes" ? <ClassList /> : <DateList semester={semester} kind={tab} />}
    </Tabs>
  );
}

/** Friends' cities you haven't wishlisted yet, one tap to add them so the draft plans a visit. */
function VisitFriends() {
  const friends = useSemester((s) => s.friends);
  const wishlist = useSemester((s) => s.wishlist);
  const homeId = useSemester((s) => s.semester?.cityId);
  const addWish = useSemester((s) => s.addWish);
  const listed = new Set(wishlist.map((w) => w.cityId));
  const byCity = new Map<string, string[]>();
  for (const f of friends) {
    if (f.programCityId === homeId || !CITIES[f.programCityId]) continue;
    byCity.set(f.programCityId, [...(byCity.get(f.programCityId) ?? []), f.name.split(" ")[0]]);
  }
  if (byCity.size === 0) return null;
  const open = [...byCity].filter(([id]) => !listed.has(id));

  return (
    <div className="field visit-friends">
      <span id="visit-label" className="field-heading">
        Visit them
      </span>
      {open.length === 0 ? (
        <p className="field-hint">Every friend&rsquo;s city is on your wishlist, so the draft plans a weekend there.</p>
      ) : (
        <>
          <p className="field-hint">Add their cities to your wishlist and the draft finds a weekend for each.</p>
          <div className="chips" role="group" aria-labelledby="visit-label">
            {open.map(([id, names]) => (
              <button
                key={id}
                type="button"
                className="chip"
                onClick={() => addWish(id, "must")}
                aria-label={`Add ${CITIES[id].name} to your wishlist, to see ${names.join(" and ")}`}
              >
                + {CITIES[id].name} ({names.join(", ")})
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function Flow() {
  const router = useRouter();
  const reducedMotion = useReducedMotion() ?? false;
  const theme = useTheme((s) => s.theme);
  const store = useSemester();
  const { semester, wishlist, windows, trips, weekendLength, friends, classes, events } = store;

  const [step, setStep] = useState(0);
  const at = STEPS[step].id;
  const [form, setForm] = useState<Form>(() => initialForm(useSemester.getState().semester));
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});
  const [selectedWindowId, setSelectedWindowId] = useState<string | null>(null);
  const [focusCityId, setFocusCityId] = useState<string | null>(null);

  const bar = useRef<HTMLElement>(null);
  const dock = useRef<HTMLDivElement>(null);
  const insets = useInsets(bar, dock);

  const home = at === "home" ? (CITIES[form.cityId] ?? null) : semester ? CITIES[semester.cityId] : null;
  const sorted = useMemo(() => sortWindows(windows), [windows]);
  const selectedWindow = windows.find((w) => w.id === selectedWindowId) ?? null;
  const tripByWindow = useMemo(() => new Map(trips.map((t) => [t.windowId, t])), [trips]);
  const openWindows = sorted.filter((w) => !tripByWindow.get(w.id) || !CITIES[tripByWindow.get(w.id)!.cityId]);

  const friendNames = useMemo(() => {
    const out = new Map<string, string[]>();
    for (const f of friends) out.set(f.programCityId, [...(out.get(f.programCityId) ?? []), f.name.split(" ")[0]]);
    return out;
  }, [friends]);

  const globe = useMemo(
    () =>
      buildGlobe({
        home,
        wishlist: at === "home" ? [] : wishlist,
        trips: at === "draft" ? trips : [],
        selectedCityId: focusCityId,
        showCandidates: at === "home" || at === "wishlist",
        showRanks: at === "wishlist" || at === "weekends",
        // On the friends step, each friend's name sits under their program city.
        friendsByCity: at === "friends" ? friendNames : undefined,
      }),
    [home, wishlist, trips, at, focusCityId, friendNames],
  );

  const set = <K extends keyof Form>(key: K, value: Form[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };

  const onGlobeSelect = (id: string) => {
    if (at === "home") set("cityId", id);
    else if (at === "wishlist" && id !== semester?.cityId) store.toggleWish(id);
    else setFocusCityId((c) => (c === id ? null : id));
    navigator.vibrate?.(8);
  };

  const next = () => {
    if (at === "home") {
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
    if (at === "timetable" && useSemester.getState().windows.length === 0) {
      store.markAllWeekends();
      // Stretch weekends around class-free days and add breaks, from the timetable you just gave.
      const st = useSemester.getState();
      // With no classes every weekday looks free, so only breaks are worth adding then.
      if (st.semester)
        for (const sug of suggestWindows(st.semester, st.classes, st.events, st.windows))
          if (st.classes.length > 0 || st.events.some((e) => e.kind === "break" && rangesOverlap(e.start, e.end, sug.start, sug.end))) store.acceptSuggestion(sug);
    }
    if (at === "budget") store.replan();
    if (at === "draft") {
      // Straight into the first trip, so the plan turns into something real.
      router.push(first && "href" in first.action ? first.action.href : "/");
      return;
    }
    setFocusCityId(null);
    setStep((s) => s + 1);
  };

  const canNext = at === "wishlist" ? wishlist.length > 0 : at === "weekends" ? windows.length > 0 : true;
  // The trip the draft hands you to first: the soonest one, ready to plan.
  const hasBudget = useSemester((s) => s.budget.total > 0);
  const first = at === "draft" && trips.length ? nextStep({ today: todayISO(), windows, trips, wishlist, hasBudget, cities: CITIES }) : null;
  // The draft is the optimizer's own output, so running it again gives the same plan plus the bench.
  const bench = useMemo(() => (at === "draft" ? (replan({ ...useSemester.getState(), trips, wishlist, windows })?.bench ?? []) : []), [at, trips, wishlist, windows]);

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
            <p className="steps" aria-label={`Step ${step + 1} of ${STEPS.length}: ${STEPS[step].name}`}>
              {STEPS.map(({ name }, i) => (
                <i key={name} data-state={i < step ? "done" : i === step ? "now" : "todo"} />
              ))}
              <span>
                Step {step + 1} of {STEPS.length}
              </span>
            </p>

            {at === "home" && (
              <>
                <h1 id="step-title" className="sheet-title">
                  Where&rsquo;s home this semester?
                </h1>
                <p className="sheet-lede">Abroad! plans your weekend trips around your semester. Setup takes a few minutes; skip anything you don&rsquo;t know yet.</p>
              </>
            )}
            {at === "wishlist" && (
              <>
                <h1 id="step-title" className="sheet-title">
                  Where do you want to go?
                </h1>
                <p className="sheet-lede">Add every city you&rsquo;d like to see, and mark the ones you can&rsquo;t miss as Must.</p>
              </>
            )}
            {at === "timetable" && (
              <>
                <h1 id="step-title" className="sheet-title">
                  Classes, exams and breaks
                </h1>
                <p className="sheet-lede">Add what you know so far. Trips stay clear of exams, and breaks become longer trips.</p>
              </>
            )}
            {at === "weekends" && (
              <>
                <h1 id="step-title" className="sheet-title">
                  When are you free?
                </h1>
                <p className="sheet-lede">Every weekend starts out free. Tap any you&rsquo;re busy to take it off.</p>
              </>
            )}
            {at === "friends" && (
              <>
                <h1 id="step-title" className="sheet-title">
                  Who else is abroad?
                </h1>
                <p className="sheet-lede">Add friends at other programs to see when you&rsquo;re in the same city. Abroad! only ever knows the city, never a live location.</p>
              </>
            )}
            {at === "budget" && (
              <>
                <h1 id="step-title" className="sheet-title">
                  Budget and travel style
                </h1>
                <p className="sheet-lede">How you travel shapes what each trip costs. You can change any of it later.</p>
              </>
            )}
            {at === "draft" && (
              <>
                <h1 id="step-title" className="sheet-title">
                  Your first draft
                </h1>
                <p className="sheet-lede">
                  {trips.length} of your {windows.length} free weekends {trips.length === 1 ? "has" : "have"} a city. Nothing is booked; you can change any of it on the map.
                </p>
              </>
            )}
          </div>

          {/* Keyed by step, so each one opens scrolled to its top. */}
          <div className="sheet-body" key={at}>
            {at === "home" && (
              <form
                id="home-form"
                noValidate
                onSubmit={(e) => {
                  e.preventDefault();
                  next();
                }}
              >
                <label className="field">
                  <span>Home city</span>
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

            {at === "wishlist" && <WishlistEditor home={home} guideLinks={false} />}

            {at === "timetable" && semester && <TimetableStep semester={semester} />}

            {at === "weekends" && semester && (
              <>
                <div className="field">
                  <span id="weekend-label" className="field-heading">
                    Weekend preset
                  </span>
                  <p id="weekend-hint" className="field-hint">
                    Sets every free weekend at once. Tap one in the calendar to change just that one.
                  </p>
                  <div className="chips" role="radiogroup" aria-labelledby="weekend-label" aria-describedby="weekend-hint">
                    {WEEKEND_OPTIONS.map((o) => (
                      <button
                        key={o.n}
                        type="button"
                        role="radio"
                        className="chip"
                        aria-checked={weekendLength === o.n}
                        onClick={() => {
                          store.setWeekendLength(o.n);
                          // After Clear all, picking a preset marks every weekend again.
                          if (useSemester.getState().windows.length === 0) store.markAllWeekends();
                        }}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="tools">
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
                  classes={classes}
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

            {at === "friends" && semester && (
              <>
                {friends.length > 0 && (
                  <ul className="friends" aria-label="Friends you added">
                    {friends.map((f) => (
                      <FriendCard key={f.id} friend={f} semester={semester} />
                    ))}
                  </ul>
                )}
                <VisitFriends />
                <AddFriends />
              </>
            )}

            {at === "budget" && <BudgetStep />}

            {at === "draft" && semester && (
              <>
                {/* Weekends with a plan lead; the open ones fold into one line. */}
                {trips.length > 0 && (
                  <ol className="rows" aria-label="Draft plan by weekend">
                    {sorted
                      .filter((w) => tripByWindow.get(w.id) && CITIES[tripByWindow.get(w.id)!.cityId])
                      .map((w) => {
                        const t = tripByWindow.get(w.id)!;
                        return (
                          <li className="row" key={w.id}>
                            <span className="row-date mono">{formatRange(w.start, w.end)}</span>
                            <div className="row-main">
                              <div className="row-title">{tripTitle(t)}</div>
                              <div className="row-sub">
                                {windowDays(w)} days{t.also?.length ? ", close enough to do in one weekend" : ""}
                              </div>
                            </div>
                          </li>
                        );
                      })}
                  </ol>
                )}
                {openWindows.length > 0 && (
                  <details className="fold draft-open">
                    <summary>
                      {openWindows.length} {openWindows.length === 1 ? "weekend" : "weekends"} still open
                      <span className="fold-meta">free until you add more cities</span>
                    </summary>
                    <ul className="draft-open-list mono">
                      {openWindows.map((w) => (
                        <li key={w.id}>{formatRange(w.start, w.end)}</li>
                      ))}
                    </ul>
                  </details>
                )}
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
                {first ? (
                  <div className="draft-first">
                    <p className="draft-first-title">First up: {first.title.replace(/^Let's plan your trip to /, "")}</p>
                    <p className="row-sub">{first.detail}</p>
                    <Link className="text-link" href="/">
                      Or look around the map first
                    </Link>
                  </div>
                ) : (
                  <p className="sheet-lede draft-next">Your map has the whole semester. Tap any trip to plan it.</p>
                )}
              </>
            )}
          </div>

          <div className="sheet-foot">
            {at === "home" ? (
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
            {!canNext && <p className="sheet-hint">{at === "wishlist" ? "Add a city to go on." : "Mark a free weekend to go on."}</p>}
            <button type="button" className="btn btn-primary" onClick={next} disabled={!canNext}>
              {at === "draft"
                ? first && "href" in first.action
                  ? `Plan my trip to ${CITIES[tripByWindow.get(first.windowId ?? "")?.cityId ?? ""]?.name ?? "it"}`
                  : "Open my map"
                : at === "budget"
                  ? "Draft my semester"
                  : (at === "friends" && friends.length === 0) || (at === "timetable" && classes.length === 0 && events.length === 0)
                    ? "Skip for now"
                    : "Next"}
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
