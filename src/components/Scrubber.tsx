"use client";

import { useMemo, useRef } from "react";
import { addDays, dayOfMonth, diffDays, formatRange, formatShort, month } from "@/lib/dates";
import type { ISODate, TravelWindow, TripStatus } from "@/lib/model";
import "./scrubber.css";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export interface ScrubStop {
  window: TravelWindow;
  /** Where you are that window, or null if it is still open. */
  city: string | null;
  /** The trip's state, which colors its block the same as its line on the globe. */
  status?: TripStatus;
}

interface Props {
  start: ISODate;
  end: ISODate;
  stops: ScrubStop[];
  home: string;
  /** The day the thumb is on. */
  value: ISODate;
  onChange: (day: ISODate) => void;
  /** Friends in the same city as you that day, e.g. "Noor is here too". */
  company?: string | null;
}

/**
 * Semester scrubber: drag along the term to see where you are each weekend.
 * Free windows are blocks on the track; the readout names the place.
 */
export function Scrubber({ start, end, stops, home, value, onChange, company }: Props) {
  const track = useRef<HTMLDivElement>(null);
  const total = Math.max(1, diffDays(start, end));
  const pct = (day: ISODate) => (Math.min(total, Math.max(0, diffDays(start, day))) / total) * 100;

  const months = useMemo(() => {
    const out: { day: ISODate; label: string }[] = [];
    for (let d = start; d <= end; d = addDays(d, 1)) {
      if (dayOfMonth(d) === 1 || d === start) out.push({ day: d, label: MONTHS[month(d)] });
    }
    // Drop a first label that would collide with the next one.
    if (out.length > 1 && diffDays(out[0].day, out[1].day) < total * 0.07) out.shift();
    return out;
  }, [start, end, total]);

  const current = stops.find((s) => s.window.start <= value && value <= s.window.end) ?? null;
  const readout = current
    ? `${formatRange(current.window.start, current.window.end)}  ${current.city ?? "Free"}`
    : `${formatShort(value)}  In ${home}`;

  const dayAt = (clientX: number): ISODate => {
    const r = track.current!.getBoundingClientRect();
    const t = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    return addDays(start, Math.round(t * total));
  };

  /** Arrow keys hop between windows, which is what you want to compare. */
  const hop = (direction: 1 | -1) => {
    const ordered = stops.map((s) => s.window);
    const target =
      direction === 1 ? ordered.find((w) => w.start > value) : [...ordered].reverse().find((w) => w.end < value);
    if (target) onChange(addDays(target.start, Math.floor(diffDays(target.start, target.end) / 2)));
    else onChange(direction === 1 ? end : start);
  };

  return (
    <div className="scrub">
      <p className="scrub-readout" aria-hidden="true">
        <span className="mono">{readout.split("  ")[0]}</span>
        <strong>{readout.split("  ")[1]}</strong>
        {company && <span className="scrub-company">{company}</span>}
      </p>
      <div
        ref={track}
        className="scrub-track"
        role="slider"
        tabIndex={0}
        aria-label="Semester timeline"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={diffDays(start, value)}
        aria-valuetext={`${readout.replace("  ", ", ")}${company ? `. ${company}` : ""}`}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          onChange(dayAt(e.clientX));
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) onChange(dayAt(e.clientX));
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight" || e.key === "ArrowUp") hop(1);
          else if (e.key === "ArrowLeft" || e.key === "ArrowDown") hop(-1);
          else if (e.key === "Home") onChange(start);
          else if (e.key === "End") onChange(end);
          else return;
          e.preventDefault();
        }}
      >
        <div className="scrub-rail" />
        {stops.map((s) => (
          <i
            key={s.window.id}
            className="scrub-window"
            data-filled={s.city ? true : undefined}
            data-status={s.city ? s.status : undefined}
            data-current={current?.window.id === s.window.id || undefined}
            style={{
              left: `${pct(s.window.start)}%`,
              width: `${Math.max(1.2, pct(addDays(s.window.end, 1)) - pct(s.window.start))}%`,
            }}
          />
        ))}
        <div className="scrub-thumb" style={{ left: `${pct(value)}%` }} />
        <div className="scrub-months" aria-hidden="true">
          {months.map((m) => (
            <span key={m.day} style={{ left: `${pct(m.day)}%` }}>
              {m.label}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
