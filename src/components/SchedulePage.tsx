"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CITIES } from "@/data/cities";
import { WEEKDAYS_SHORT, formatRange, formatWithWeekday, isISODate } from "@/lib/dates";
import type { EventKind, Semester } from "@/lib/model";
import { benchText } from "@/lib/optimizer/optimize";
import { currentBench } from "@/lib/plan";
import { useSemester } from "@/lib/store";
import { findConflicts, suggestWindows, windowDays } from "@/lib/windows";
import { SemesterCalendar } from "./SemesterCalendar";
import { navFrom } from "./nav";
import { TopBar } from "./TopBar";
import { useAppReady } from "./useAppReady";
import { WindowEditor } from "./WindowEditor";
import { WishlistEditor } from "./WishlistEditor";
import "./app.css";
import "./ui.css";
import "./onboarding.css";
import "./schedule.css";

const KINDS: { kind: EventKind; label: string }[] = [
  { kind: "exam", label: "Exam" },
  { kind: "excursion", label: "Excursion" },
  { kind: "break", label: "Break" },
];
const KIND_LABEL: Record<EventKind, string> = { exam: "Exam", excursion: "Excursion", break: "Break" };

function RemoveIcon() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <path d="m4 4 8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

function ClassForm() {
  const addClass = useSemester((s) => s.addClass);
  const [name, setName] = useState("");
  const [weekdays, setWeekdays] = useState<number[]>([]);
  const [startTime, setStartTime] = useState("10:00");
  const [endTime, setEndTime] = useState("11:30");
  const [error, setError] = useState("");

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError("Give the class a name.");
    if (weekdays.length === 0) return setError("Pick the days it meets.");
    if (endTime <= startTime) return setError("Pick an end time after the start.");
    addClass({ name: name.trim(), weekdays: [...weekdays].sort(), startTime, endTime });
    setName("");
    setWeekdays([]);
    setError("");
  };

  return (
    <form className="add-form" onSubmit={submit} noValidate>
      <label className="field">
        <span>Class name</span>
        <input type="text" value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <div className="field">
        <span id="days-label">Meets on</span>
        <div className="chips" role="group" aria-labelledby="days-label">
          {WEEKDAYS_SHORT.map((d, i) => (
            <button
              key={d}
              type="button"
              className="chip"
              aria-pressed={weekdays.includes(i)}
              onClick={() => setWeekdays((w) => (w.includes(i) ? w.filter((x) => x !== i) : [...w, i]))}
            >
              {d}
            </button>
          ))}
        </div>
      </div>
      <div className="field-row">
        <label className="field">
          <span>Starts</span>
          <input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
        </label>
        <label className="field">
          <span>Ends</span>
          <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
        </label>
      </div>
      {error && <p className="field-error">{error}</p>}
      <button type="submit" className="btn btn-quiet">
        Add class
      </button>
    </form>
  );
}

function EventForm({ semester }: { semester: Semester }) {
  const addEvent = useSemester((s) => s.addEvent);
  const [kind, setKind] = useState<EventKind>("exam");
  const [name, setName] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [error, setError] = useState("");

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const last = end || start;
    if (!isISODate(start)) return setError("Add the date.");
    if (!isISODate(last) || last < start) return setError("Pick an end date on or after the start.");
    if (last < semester.start || start > semester.end) return setError("That's outside your semester dates.");
    addEvent({ kind, name: name.trim() || KIND_LABEL[kind], start, end: last });
    setName("");
    setStart("");
    setEnd("");
    setError("");
  };

  return (
    <form className="add-form" onSubmit={submit} noValidate>
      <div className="field">
        <span id="kind-label">What is it?</span>
        <div className="chips" role="radiogroup" aria-labelledby="kind-label">
          {KINDS.map((k) => (
            <button key={k.kind} type="button" role="radio" className="chip" aria-checked={kind === k.kind} onClick={() => setKind(k.kind)}>
              {k.label}
            </button>
          ))}
        </div>
      </div>
      <label className="field">
        <span>Name (optional)</span>
        <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder={kind === "break" ? "Reading week" : kind === "exam" ? "Midterm" : "Day trip"} />
      </label>
      <div className="field-row">
        <label className="field">
          <span>From</span>
          <input type="date" value={start} min={semester.start} max={semester.end} onChange={(e) => setStart(e.target.value)} />
        </label>
        <label className="field">
          <span>To (if longer)</span>
          <input type="date" value={end} min={start || semester.start} max={semester.end} onChange={(e) => setEnd(e.target.value)} />
        </label>
      </div>
      {error && <p className="field-error">{error}</p>}
      <button type="submit" className="btn btn-quiet">
        Add date
      </button>
    </form>
  );
}

function Schedule({ semester }: { semester: Semester }) {
  const classes = useSemester((s) => s.classes);
  const events = useSemester((s) => s.events);
  const windows = useSemester((s) => s.windows);
  const trips = useSemester((s) => s.trips);
  const store = useSemester();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const bench = useMemo(() => currentBench(store), [store]);

  const suggestions = useMemo(() => suggestWindows(semester, classes, events, windows), [semester, classes, events, windows]);
  const conflictIds = useMemo(
    () => new Set(windows.filter((w) => findConflicts(w, events).length > 0).map((w) => w.id)),
    [windows, events],
  );
  const tripNames = useMemo(
    () => Object.fromEntries(trips.map((t) => [t.windowId, CITIES[t.cityId]?.name ?? ""])),
    [trips],
  );
  const selected = windows.find((w) => w.id === selectedId) ?? null;
  const home = CITIES[semester.cityId];

  return (
    <main className="page">
      <TopBar clock={home ? { city: home.name, timeZone: home.tz } : undefined} links={navFrom("/schedule")} />

      <div className="page-body">
        <header className="page-head">
          <h1 className="sheet-title">Class schedule</h1>
          <p className="sheet-lede">Add your classes and fixed dates. We&rsquo;ll find the long weekends hiding in your timetable.</p>
        </header>

        <div className="schedule-grid">
          <div className="schedule-col">
            <section className="sheet panel" aria-labelledby="classes-title">
              <h2 id="classes-title" className="panel-title">
                Classes
              </h2>
              {classes.length === 0 ? (
                <p className="empty">No classes yet. Add one below.</p>
              ) : (
                <ul className="rows">
                  {classes.map((c) => (
                    <li className="row" key={c.id}>
                      <div className="row-main">
                        <div className="row-title">{c.name}</div>
                        <div className="row-sub mono">
                          {c.weekdays.map((d) => WEEKDAYS_SHORT[d]).join(" ")} {c.startTime}–{c.endTime}
                        </div>
                      </div>
                      <button type="button" className="icon-btn" onClick={() => store.removeClass(c.id)} aria-label={`Remove ${c.name}`}>
                        <RemoveIcon />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <ClassForm />
            </section>

            <section className="sheet panel" aria-labelledby="dates-title">
              <h2 id="dates-title" className="panel-title">
                Exams, excursions and breaks
              </h2>
              {events.length === 0 ? (
                <p className="empty">No fixed dates yet. Add exams so trips never land on them.</p>
              ) : (
                <ul className="rows">
                  {events.map((e) => (
                    <li className="row" key={e.id}>
                      <div className="row-main">
                        <div className="row-title">{e.name}</div>
                        <div className="row-sub">
                          {KIND_LABEL[e.kind]}, <span className="mono">{formatRange(e.start, e.end)}</span>
                        </div>
                      </div>
                      <button type="button" className="icon-btn" onClick={() => store.removeEvent(e.id)} aria-label={`Remove ${e.name}`}>
                        <RemoveIcon />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <EventForm semester={semester} />
            </section>
          </div>

          <div className="schedule-col">
            <section className="sheet panel" aria-labelledby="suggest-title">
              <div className="panel-head">
                <h2 id="suggest-title" className="panel-title">
                  Windows you could add
                </h2>
                {suggestions.length > 1 && (
                  <button type="button" className="btn btn-quiet btn-small" onClick={() => suggestions.forEach(store.acceptSuggestion)}>
                    Add all {suggestions.length}
                  </button>
                )}
              </div>
              {classes.length === 0 ? (
                <p className="empty">Add your classes and suggestions show up here.</p>
              ) : suggestions.length === 0 ? (
                <p className="empty">You&rsquo;ve got every window your timetable allows.</p>
              ) : (
                <ul className="rows suggestions">
                  {suggestions.map((s) => (
                    <li className="row" key={s.start}>
                      <div className="row-main">
                        <div className="row-title mono">
                          {formatWithWeekday(s.start)} – {formatWithWeekday(s.end)}
                        </div>
                        <div className="row-sub">
                          {windowDays(s)} days. {s.reason}
                        </div>
                      </div>
                      <button type="button" className="btn btn-quiet btn-small" onClick={() => store.acceptSuggestion(s)}>
                        {s.stretches ? "Stretch" : "Add"}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="sheet panel" aria-labelledby="windows-title">
              <div className="panel-head">
                <h2 id="windows-title" className="panel-title">
                  Your free windows
                </h2>
                <span className="mono tools-count">{windows.length} free</span>
              </div>
              {conflictIds.size > 0 && (
                <p className="flag">
                  {conflictIds.size === 1 ? "One window clashes" : `${conflictIds.size} windows clash`} with an exam or excursion. Tap a striped window to fix it.
                </p>
              )}
              {selected && (
                <WindowEditor
                  window={selected}
                  semester={semester}
                  windows={windows}
                  events={events}
                  onResize={(edge, delta) => store.resizeWindow(selected.id, edge, delta)}
                  onRemove={() => {
                    store.removeWindow(selected.id);
                    setSelectedId(null);
                  }}
                />
              )}
              <SemesterCalendar
                start={semester.start}
                end={semester.end}
                windows={windows}
                events={events}
                selectedId={selectedId}
                conflictIds={conflictIds}
                tripNames={tripNames}
                onDay={(day) => {
                  store.toggleWeekend(day);
                  const added = useSemester.getState().windows.find((w) => w.start <= day && day <= w.end);
                  setSelectedId(added?.id ?? null);
                }}
                onWindow={(id) => setSelectedId((cur) => (cur === id ? null : id))}
              />
              {windows.length > 0 && (
                <button type="button" className="btn btn-quiet btn-small redraft" onClick={store.replan}>
                  Fill open windows from my wishlist
                </button>
              )}
            </section>

            <section className="sheet panel" aria-labelledby="wishlist-title">
              <h2 id="wishlist-title" className="panel-title">
                Wishlist
              </h2>
              <p className="panel-note">Rank as many cities as you like. Must comes first, then Want, then Maybe.</p>
              <WishlistEditor home={CITIES[semester.cityId] ?? null} />
              {bench.length > 0 && (
                <section className="bench" aria-labelledby="bench-title">
                  <h3 id="bench-title" className="bench-title">
                    On the bench <span className="mono">{bench.length}</span>
                  </h3>
                  <ul className="bench-rows">
                    {bench.map((b) => (
                      <li key={b.cityId}>
                        <strong>{CITIES[b.cityId].name}</strong> <span>{benchText(b)}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </section>
          </div>
        </div>
      </div>
    </main>
  );
}

/** Classes, exams and breaks, and the free windows they leave. */
export function SchedulePage() {
  const ready = useAppReady();
  const router = useRouter();
  const semester = useSemester((s) => s.semester);

  useEffect(() => {
    if (ready && !semester) router.replace("/onboarding");
  }, [ready, semester, router]);

  return ready && semester ? <Schedule semester={semester} /> : <main className="page" aria-busy="true" />;
}
