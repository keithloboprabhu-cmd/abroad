"use client";

import { formatRange, formatWithWeekday, rangesOverlap } from "@/lib/dates";
import type { DatedEvent, Semester, TravelWindow } from "@/lib/model";
import { findConflicts, resizeWindow, windowDays } from "@/lib/windows";

const TYPE_LABEL = { weekend: "Weekend", "long-weekend": "Long weekend", break: "Break" } as const;

interface Props {
  window: TravelWindow;
  semester: Semester;
  windows: TravelWindow[];
  events: DatedEvent[];
  onResize: (edge: "start" | "end", delta: number) => void;
  onRemove: () => void;
}

function Stepper({
  label,
  value,
  canEarlier,
  canLater,
  onEarlier,
  onLater,
}: {
  label: string;
  value: string;
  canEarlier: boolean;
  canLater: boolean;
  onEarlier: () => void;
  onLater: () => void;
}) {
  return (
    <div className="stepper">
      <button type="button" className="icon-btn" disabled={!canEarlier} onClick={onEarlier} aria-label={`${label} one day earlier`}>
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
          <path d="M10 3 5 8l5 5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <div className="stepper-value">
        <span className="field-label">{label}</span>
        <span className="mono">{value}</span>
      </div>
      <button type="button" className="icon-btn" disabled={!canLater} onClick={onLater} aria-label={`${label} one day later`}>
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
          <path d="m6 3 5 5-5 5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
    </div>
  );
}

/** Stretch, shorten or remove the selected window. Every window stays 2 to 5 days. */
export function WindowEditor({ window: w, semester, windows, events, onResize, onRemove }: Props) {
  const others = windows.filter((x) => x.id !== w.id);
  const can = (edge: "start" | "end", delta: number) => resizeWindow(w, edge, delta, semester, others) !== null;
  const conflicts = findConflicts(w, events);
  const days = windowDays(w);

  return (
    <div className="window-editor" aria-live="polite">
      <div className="window-editor-head">
        <div>
          <div className="row-title">
            {formatRange(w.start, w.end)}, {days} days
          </div>
          {/* Without a named break, a 5-day window is still just a long weekend. */}
          <div className="row-sub">
            {TYPE_LABEL[w.type === "break" && !events.some((e) => e.kind === "break" && rangesOverlap(w.start, w.end, e.start, e.end)) ? "long-weekend" : w.type]}
          </div>
        </div>
        <button type="button" className="btn btn-quiet btn-small" onClick={onRemove}>
          Remove
        </button>
      </div>
      <div className="window-editor-steps">
        <Stepper
          label="Starts"
          value={formatWithWeekday(w.start)}
          canEarlier={can("start", -1)}
          canLater={can("start", 1)}
          onEarlier={() => onResize("start", -1)}
          onLater={() => onResize("start", 1)}
        />
        <Stepper
          label="Ends"
          value={formatWithWeekday(w.end)}
          canEarlier={can("end", -1)}
          canLater={can("end", 1)}
          onEarlier={() => onResize("end", -1)}
          onLater={() => onResize("end", 1)}
        />
      </div>
      {conflicts.map((e) => (
        <p className="flag" key={e.id}>
          Clashes with {e.name || e.kind} ({formatRange(e.start, e.end)}). Shorten the window or move it.
        </p>
      ))}
    </div>
  );
}
