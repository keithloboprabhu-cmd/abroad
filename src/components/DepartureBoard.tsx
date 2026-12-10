"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { TripStatus } from "@/lib/model";
import type { Weights } from "@/lib/optimizer/score";
import { SplitFlap } from "./SplitFlap";
import { STATUS_LABEL, StatusGlyph } from "./StatusGlyph";
import "./board.css";

export interface BoardRow {
  windowId: string;
  /** "MAR 12–15" */
  date: string;
  /** Spoken version for screen readers: "March 12 to 15" */
  dateSpoken: string;
  /** Null for a window with no trip. */
  city: string | null;
  /** Short name for the flaps when the trip takes in more than one city: "BRUGES +1". */
  flap?: string;
  /** Cheapest round trip seen for the weekend, in euros. */
  fare: number | null;
  /** Well under the route's usual price for that day of the week. */
  deal?: boolean;
  high: number | null;
  status: TripStatus | "open";
  /** Fixed in place: locked by you, or already planned or booked. */
  locked: boolean;
  /** A flight or a bed is saved, so moving the trip would throw them away. */
  saved?: boolean;
}

interface Props {
  rows: BoardRow[];
  from: string;
  selectedId: string | null;
  /** False until the intro is ready; rows show blank flaps, then flip in. */
  live: boolean;
  fetchedLabel: string;
  weights: Weights;
  /** On phones the board folds down to its title bar. Wide screens always show it. */
  open: boolean;
  onToggle: () => void;
  onSelect: (windowId: string) => void;
  /** Drop a trip on another weekend: moves it there, swapping with whatever was there. */
  onMove?: (fromWindowId: string, toWindowId: string) => void;
  onReplan: () => void;
  onWeights: (w: Weights) => void;
}

const STATUSES: TripStatus[] = ["idea", "planned", "booked", "done"];

function rowLabel(r: BoardRow): string {
  if (!r.city) return `${r.dateSpoken}, free`;
  const fare = r.fare === null ? "no fare seen yet" : `${r.fare} euros${r.deal ? ", a good deal" : ""}`;
  return `${r.dateSpoken}, ${r.city}, ${fare}, high of ${r.high} degrees, ${STATUS_LABEL[r.status as TripStatus]}${r.locked ? ", locked" : ""}`;
}

/** The optimizer's plan, shown like a station departure board. */
/** Ideas and planned trips can be dragged. Anything with a flight or a bed saved has real dates behind it. */
const canDrag = (r: BoardRow) => Boolean(r.city) && !r.saved && (r.status === "idea" || r.status === "planned");

export function DepartureBoard({ rows, from, selectedId, live, fetchedLabel, weights, open, onToggle, onSelect, onMove, onReplan, onWeights }: Props) {
  const [tuning, setTuning] = useState(false);
  const tuneId = useId();
  const trips = rows.filter((r) => r.city).length;
  const list = useRef<HTMLUListElement>(null);
  const drag = useDrag(list, onMove);

  return (
    <section className="departures" aria-labelledby="dep-title" data-open={open}>
      <header className="dep-head">
        <h2 id="dep-title" className="dep-title">
          Departures <span className="dep-from">from {from}</span>
        </h2>
        <button
          type="button"
          className="dep-toggle"
          aria-expanded={open}
          aria-controls="dep-body"
          aria-label={open ? "Hide departures" : `Show ${trips} departures`}
          onClick={onToggle}
        >
          <span className="mono">{trips}</span>
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <path d="m3.5 10 4.5-4.5 4.5 4.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </header>

      <div id="dep-body" className="dep-body">
        <div className="dep-tools">
          <button type="button" className="dep-btn dep-btn-main" onClick={onReplan}>
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
              <path d="M2 5h3l6 6h3M2 11h3l1.5-1.5M9.5 6.5 11 5h3M12 3l2 2-2 2M12 9l2 2-2 2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Re-plan
          </button>
          <button type="button" className="dep-btn" aria-expanded={tuning} aria-controls={tuneId} onClick={() => setTuning((t) => !t)}>
            Priorities
          </button>
        </div>

        {tuning && (
          <div id={tuneId} className="dep-tune">
            <label>
              <span>Price</span>
              <input
                type="range"
                min={0}
                max={100}
                step={10}
                value={weights.price}
                aria-valuetext={`Price matters ${weights.price} out of 100`}
                onChange={(e) => onWeights({ ...weights, price: Number(e.target.value) })}
              />
              <output className="mono">{weights.price}</output>
            </label>
            <label>
              <span>Weather</span>
              <input
                type="range"
                min={0}
                max={100}
                step={10}
                value={weights.weather}
                aria-valuetext={`Weather matters ${weights.weather} out of 100`}
                onChange={(e) => onWeights({ ...weights, weather: Number(e.target.value) })}
              />
              <output className="mono">{weights.weather}</output>
            </label>
            <p>Slide, then press Re-plan. Planned, booked and locked trips stay where they are.</p>
          </div>
        )}

        <ul className="dep-legend" aria-label="What the symbols mean">
          {STATUSES.map((s) => (
            <li key={s}>
              <StatusGlyph status={s} />
              {STATUS_LABEL[s]}
            </li>
          ))}
          <li>
            <LockMark />
            Locked
          </li>
        </ul>

        <div className="dep-cols" aria-hidden="true">
          <span className="dep-col-glyph" />
          <span style={{ "--cells": 9 } as React.CSSProperties}>Dates</span>
          <span style={{ "--cells": 9 } as React.CSSProperties}>To</span>
          <span style={{ "--cells": 4 } as React.CSSProperties}>Fare</span>
          <span style={{ "--cells": 4 } as React.CSSProperties}>High</span>
        </div>

        <ul className="dep-rows" ref={list} data-dragging={drag.from ? "true" : undefined}>
          {rows.map((r, i) => {
            const delay = Math.min(i, 8) * 70;
            return (
              <li key={r.windowId} data-window={r.windowId}>
                <button
                  type="button"
                  className="dep-row"
                  data-status={r.status}
                  data-draggable={(onMove && canDrag(r)) || undefined}
                  data-lifted={drag.from === r.windowId || undefined}
                  data-drop={(drag.from && drag.over === r.windowId && drag.over !== drag.from) || undefined}
                  aria-pressed={selectedId === r.windowId}
                  aria-label={rowLabel(r)}
                  onPointerDown={onMove && canDrag(r) ? (e) => drag.down(e, r.windowId) : undefined}
                  onClick={() => {
                    if (drag.justDropped()) return;
                    onSelect(r.windowId);
                  }}
                >
                  <StatusGlyph status={r.status} />
                  <SplitFlap text={live ? r.date : ""} length={9} delay={delay} />
                  <SplitFlap text={live ? (r.flap ?? r.city ?? "OPEN").toUpperCase() : ""} length={9} delay={delay + 60} />
                  <span className="dep-fare" data-deal={r.deal || undefined}>
                    <SplitFlap text={live && r.fare !== null ? `€${r.fare}` : ""} length={4} align="right" delay={delay + 120} />
                  </span>
                  <SplitFlap text={live && r.high !== null ? `${r.high}°C` : ""} length={4} align="right" delay={delay + 160} />
                  <span className="dep-lock">{r.locked && <LockMark />}</span>
                </button>
              </li>
            );
          })}
        </ul>

        {rows.length === 0 && <p className="dep-empty">No free weekends yet. Mark some and your plan shows up here.</p>}

        <footer className="dep-foot">
          <p className="dep-note">
            {onMove && rows.some(canDrag) ? "Drag a trip onto another weekend to move it. " : ""}
            {`Cheapest round trip seen on Aviasales, ${fetchedLabel}. Green is a good deal for that day of the week. Sample data.`}
          </p>
        </footer>
      </div>
    </section>
  );
}

/**
 * Drag a row onto another row. A mouse starts dragging once it moves a few
 * pixels; a finger holds still for a moment first, so the list still scrolls.
 * The Move button on the map card does the same thing without dragging.
 */
function useDrag(list: React.RefObject<HTMLUListElement | null>, onMove?: (from: string, to: string) => void) {
  const [state, setState] = useState<{ from: string; over: string | null } | null>(null);
  const live = useRef<{ from: string; over: string | null } | null>(null);
  const pending = useRef<{ id: string; x: number; y: number; timer: number | null } | null>(null);
  const dropped = useRef(0);

  // While a finger drags, the page must not scroll under it.
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const block = (e: TouchEvent) => {
      if (live.current) e.preventDefault();
    };
    el.addEventListener("touchmove", block, { passive: false });
    return () => el.removeEventListener("touchmove", block);
  }, [list]);

  const set = (v: { from: string; over: string | null } | null) => {
    live.current = v;
    setState(v);
  };

  const overAt = (x: number, y: number) => (document.elementFromPoint(x, y)?.closest("[data-window]") as HTMLElement | null)?.dataset.window ?? null;

  const down = (e: React.PointerEvent<HTMLButtonElement>, id: string) => {
    if (e.button !== 0) return;
    const target = e.currentTarget;
    const pointer = e.pointerId;
    const begin = () => {
      try {
        target.setPointerCapture(pointer);
      } catch {
        // The pointer may already be gone.
      }
      set({ from: id, over: id });
      navigator.vibrate?.(10);
    };
    pending.current = { id, x: e.clientX, y: e.clientY, timer: e.pointerType === "mouse" ? null : window.setTimeout(begin, 320) };

    const move = (ev: PointerEvent) => {
      const p = pending.current;
      if (!live.current && p) {
        const far = Math.hypot(ev.clientX - p.x, ev.clientY - p.y) > 6;
        if (far && ev.pointerType === "mouse") begin();
        else if (far && p.timer) {
          // A finger that moves before the hold is scrolling, not dragging.
          window.clearTimeout(p.timer);
          finish();
        }
        return;
      }
      if (!live.current) return;
      const over = overAt(ev.clientX, ev.clientY);
      if (over !== live.current.over) set({ from: live.current.from, over });
      // Scroll the list when dragging near its top or bottom.
      const box = list.current?.getBoundingClientRect();
      if (box && list.current) {
        if (ev.clientY < box.top + 24) list.current.scrollTop -= 10;
        else if (ev.clientY > box.bottom - 24) list.current.scrollTop += 10;
      }
    };
    const up = () => {
      const d = live.current;
      if (d) {
        dropped.current = Date.now();
        if (d.over && d.over !== d.from) onMove?.(d.from, d.over);
      }
      finish();
    };
    const finish = () => {
      if (pending.current?.timer) window.clearTimeout(pending.current.timer);
      pending.current = null;
      set(null);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", finish);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", finish);
  };

  return {
    from: state?.from ?? null,
    over: state?.over ?? null,
    down,
    /** True right after a drop, so the click that follows does not also select the row. */
    justDropped: () => Date.now() - dropped.current < 250,
  };
}

function LockMark() {
  return (
    <svg className="lock-mark" viewBox="0 0 12 14" width="12" height="14" aria-hidden="true">
      <path d="M3.4 6V4.2a2.6 2.6 0 0 1 5.2 0V6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <rect x="1.5" y="6" width="9" height="7" rx="2" fill="currentColor" />
    </svg>
  );
}
