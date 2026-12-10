"use client";

import { addDays, dayOfMonth, formatLong, month, weekStart, weekday, WEEKDAYS_LONG } from "@/lib/dates";
import type { ClassMeeting, DatedEvent, ISODate, TravelWindow } from "@/lib/model";
import "./calendar.css";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const INITIALS = ["M", "T", "W", "T", "F", "S", "S"];

interface Props {
  start: ISODate;
  end: ISODate;
  windows: TravelWindow[];
  events?: DatedEvent[];
  /** Weekly classes: the days they meet get a light tint, except in breaks. */
  classes?: ClassMeeting[];
  selectedId?: string | null;
  /** Window ids that clash with an exam. */
  conflictIds?: Set<string>;
  /** City name per window, for screen readers and tooltips. */
  tripNames?: Record<string, string>;
  /** Tap on a day that is not in a window. Omit for a read-only calendar. */
  onDay?: (day: ISODate) => void;
  /** Tap on a day inside a window. */
  onWindow?: (id: string) => void;
}

/**
 * The semester as week rows, Monday to Sunday. Free windows are bands across
 * the days. Class days are tinted blue, break days lilac, and exams get a diamond.
 */
export function SemesterCalendar({ start, end, windows, events = [], classes = [], selectedId, conflictIds, tripNames, onDay, onWindow }: Props) {
  const weeks: ISODate[] = [];
  for (let d = weekStart(start); d <= end; d = addDays(d, 7)) weeks.push(d);

  const windowAt = (day: ISODate) => windows.find((w) => w.start <= day && day <= w.end);
  const eventsAt = (day: ISODate) => events.filter((e) => e.start <= day && day <= e.end);
  const interactive = Boolean(onDay || onWindow);

  return (
    <div className="cal" role="group" aria-label="Semester calendar">
      <div className="cal-head" aria-hidden="true">
        <span />
        {INITIALS.map((d, i) => (
          <span key={i}>{d}</span>
        ))}
      </div>

      {weeks.map((monday, wi) => {
        const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
        // Label a row with the month when the month starts in it (or it is the first row).
        const first = days.find((d) => dayOfMonth(d) === 1 && d >= start && d <= end);
        const label = wi === 0 ? MONTHS[month(start)] : first ? MONTHS[month(first)] : "";
        return (
          <div className="cal-week" key={monday}>
            <span className="cal-month" aria-hidden="true">
              {label}
            </span>
            {days.map((day) => {
              const inSemester = day >= start && day <= end;
              const w = inSemester ? windowAt(day) : undefined;
              const evs = inSemester ? eventsAt(day) : [];
              const exam = evs.find((e) => e.kind === "exam");
              const brk = evs.find((e) => e.kind === "break");
              const todays = brk ? [] : classes.filter((c) => c.weekdays.includes(weekday(day)));
              const edge = w ? (w.start === day ? "start" : w.end === day ? "end" : "mid") : undefined;
              const selected = Boolean(w && w.id === selectedId);
              const conflict = Boolean(w && conflictIds?.has(w.id));

              const parts = [`${WEEKDAYS_LONG[weekday(day)]}, ${formatLong(day)}`];
              if (w) parts.push(tripNames?.[w.id] ? `free weekend, ${tripNames[w.id]}` : "free weekend");
              if (conflict) parts.push("clashes with your schedule");
              for (const e of evs) parts.push(e.name || e.kind);
              if (todays.length) parts.push(`class: ${todays.map((c) => c.name).join(", ")}`);

              const content = (
                <>
                  <span className="cal-num">{dayOfMonth(day)}</span>
                  {exam && <i className="cal-mark cal-exam" />}
                </>
              );
              const shared = {
                className: "cal-day",
                "data-out": inSemester ? undefined : true,
                "data-weekend": weekday(day) >= 5 || undefined,
                "data-window": edge,
                "data-selected": selected || undefined,
                "data-conflict": conflict || undefined,
                "data-class": (inSemester && todays.length > 0) || undefined,
                "data-break": (inSemester && Boolean(brk)) || undefined,
                title: inSemester && todays.length ? todays.map((c) => c.name).join(", ") : undefined,
              };

              if (!inSemester || !interactive) {
                return (
                  <span key={day} {...shared} aria-label={inSemester ? parts.join(", ") : undefined} aria-hidden={!inSemester || undefined}>
                    {content}
                  </span>
                );
              }
              return (
                <button
                  key={day}
                  type="button"
                  {...shared}
                  aria-label={parts.join(", ")}
                  aria-pressed={w ? selected : undefined}
                  onClick={() => (w ? onWindow?.(w.id) : onDay?.(day))}
                >
                  {content}
                </button>
              );
            })}
          </div>
        );
      })}

      <ul className="cal-key" aria-label="What the marks mean">
        <li>
          <i className="cal-key-window" /> Free weekend
        </li>
        {classes.length > 0 && (
          <li>
            <i className="cal-key-day" data-class /> Class day
          </li>
        )}
        {events.some((e) => e.kind === "exam") && (
          <li>
            <i className="cal-mark cal-exam" /> Exam
          </li>
        )}
        {events.some((e) => e.kind === "break") && (
          <li>
            <i className="cal-key-day" data-break /> Break
          </li>
        )}
      </ul>
    </div>
  );
}
