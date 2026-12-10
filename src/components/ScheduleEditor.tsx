"use client";

import { useState } from "react";
import { WEEKDAYS_SHORT, formatRange, isISODate } from "@/lib/dates";
import type { EventKind, Semester } from "@/lib/model";
import { clockOf } from "@/lib/openingHours";
import { useSemester } from "@/lib/store";
import "./ui.css";
import "./schedule.css";

export const KIND_LABEL: Record<EventKind, string> = { exam: "Exam", break: "Break" };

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

/** What each kind of date is for, and how its form reads. */
const KIND_COPY: Record<EventKind, { placeholder: string; add: string; empty: string; to: string }> = {
  exam: { placeholder: "Midterm", add: "Add exam", empty: "No exams yet. Add them so trips never land on one.", to: "To (if it runs longer)" },
  break: { placeholder: "Spring break", add: "Add break", empty: "No breaks yet. Add one and Abroad! turns it into a longer trip.", to: "To" },
};

function EventForm({ semester, kind }: { semester: Semester; kind: EventKind }) {
  const addEvent = useSemester((s) => s.addEvent);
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
      <label className="field">
        <span>Name (optional)</span>
        <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder={KIND_COPY[kind].placeholder} />
      </label>
      <div className="field-row">
        <label className="field">
          <span>From</span>
          <input type="date" value={start} min={semester.start} max={semester.end} onChange={(e) => setStart(e.target.value)} />
        </label>
        <label className="field">
          <span>{KIND_COPY[kind].to}</span>
          <input type="date" value={end} min={start || semester.start} max={semester.end} onChange={(e) => setEnd(e.target.value)} />
        </label>
      </div>
      {error && <p className="field-error">{error}</p>}
      <button type="submit" className="btn btn-quiet">
        {KIND_COPY[kind].add}
      </button>
    </form>
  );
}

/** Your classes and a form to add one. Class days decide which long weekends Abroad! can find. */
export function ClassList() {
  const classes = useSemester((s) => s.classes);
  const removeClass = useSemester((s) => s.removeClass);
  return (
    <>
      {classes.length === 0 ? (
        <p className="empty">No classes yet. Add one below and we&rsquo;ll spot long weekends you could take.</p>
      ) : (
        <ul className="rows" aria-label="Your classes">
          {classes.map((c) => (
            <li className="row" key={c.id}>
              <div className="row-main">
                <div className="row-title">{c.name}</div>
                <div className="row-sub mono">
                  {c.weekdays.map((d) => WEEKDAYS_SHORT[d]).join(" ")} {clockOf(c.startTime)}–{clockOf(c.endTime)}
                </div>
              </div>
              <button type="button" className="icon-btn" onClick={() => removeClass(c.id)} aria-label={`Remove ${c.name}`}>
                <RemoveIcon />
              </button>
            </li>
          ))}
        </ul>
      )}
      <ClassForm />
    </>
  );
}

/** Exams or breaks on fixed dates, and a form to add one. Trips stay off exams; breaks become long trips. */
export function DateList({ semester, kind }: { semester: Semester; kind: EventKind }) {
  const events = useSemester((s) => s.events).filter((e) => e.kind === kind);
  const removeEvent = useSemester((s) => s.removeEvent);
  return (
    <>
      {events.length === 0 ? (
        <p className="empty">{KIND_COPY[kind].empty}</p>
      ) : (
        <ul className="rows" aria-label={kind === "exam" ? "Your exams" : "Your breaks"}>
          {events.map((e) => (
            <li className="row" key={e.id}>
              <div className="row-main">
                <div className="row-title">{e.name}</div>
                <div className="row-sub mono">{formatRange(e.start, e.end)}</div>
              </div>
              <button type="button" className="icon-btn" onClick={() => removeEvent(e.id)} aria-label={`Remove ${e.name}`}>
                <RemoveIcon />
              </button>
            </li>
          ))}
        </ul>
      )}
      <EventForm key={kind} semester={semester} kind={kind} />
    </>
  );
}
