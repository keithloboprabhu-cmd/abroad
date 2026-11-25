"use client";

import { useId, useState } from "react";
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
  fare: number | null;
  high: number | null;
  status: TripStatus | "open";
  /** Fixed in place: locked by you, or already planned or booked. */
  locked: boolean;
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
  onReplan: () => void;
  onWeights: (w: Weights) => void;
}

const STATUSES: TripStatus[] = ["idea", "planned", "booked", "done"];

function rowLabel(r: BoardRow): string {
  if (!r.city) return `${r.dateSpoken}, open window`;
  const fare = r.fare === null ? "no fare cached" : `${r.fare} euros`;
  return `${r.dateSpoken}, ${r.city}, ${fare}, high of ${r.high} degrees, ${STATUS_LABEL[r.status as TripStatus]}${r.locked ? ", locked" : ""}`;
}

/** The optimizer's plan, shown like a station departure board. */
export function DepartureBoard({ rows, from, selectedId, live, fetchedLabel, weights, open, onToggle, onSelect, onReplan, onWeights }: Props) {
  const [tuning, setTuning] = useState(false);
  const tuneId = useId();
  const trips = rows.filter((r) => r.city).length;

  return (
    <section className="board" aria-labelledby="board-title" data-open={open}>
      <header className="board-head">
        <h2 id="board-title" className="board-title">
          Departures <span className="board-from">from {from}</span>
        </h2>
        <button
          type="button"
          className="board-toggle"
          aria-expanded={open}
          aria-controls="board-body"
          aria-label={open ? "Hide departures" : `Show ${trips} departures`}
          onClick={onToggle}
        >
          <span className="mono">{trips}</span>
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <path d="m3.5 10 4.5-4.5 4.5 4.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </header>

      <div id="board-body" className="board-body">
        <div className="board-tools">
          <button type="button" className="board-btn board-btn-main" onClick={onReplan}>
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
              <path d="M2 5h3l6 6h3M2 11h3l1.5-1.5M9.5 6.5 11 5h3M12 3l2 2-2 2M12 9l2 2-2 2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Re-plan
          </button>
          <button type="button" className="board-btn" aria-expanded={tuning} aria-controls={tuneId} onClick={() => setTuning((t) => !t)}>
            Priorities
          </button>
        </div>

        {tuning && (
          <div id={tuneId} className="board-tune">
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
            <p>Slide, then re-plan. Locked, planned and booked trips stay put. Events join these later.</p>
          </div>
        )}

        <ul className="board-legend" aria-label="What the symbols mean">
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

        <div className="board-cols" aria-hidden="true">
          <span className="board-col-glyph" />
          <span style={{ "--cells": 9 } as React.CSSProperties}>Dates</span>
          <span style={{ "--cells": 9 } as React.CSSProperties}>To</span>
          <span style={{ "--cells": 4 } as React.CSSProperties}>Fare</span>
          <span style={{ "--cells": 4 } as React.CSSProperties}>High</span>
        </div>

        <ul className="board-rows">
          {rows.map((r, i) => {
            const delay = Math.min(i, 8) * 70;
            return (
              <li key={r.windowId}>
                <button
                  type="button"
                  className="board-row"
                  data-status={r.status}
                  aria-pressed={selectedId === r.windowId}
                  aria-label={rowLabel(r)}
                  onClick={() => onSelect(r.windowId)}
                >
                  <StatusGlyph status={r.status} />
                  <SplitFlap text={live ? r.date : ""} length={9} delay={delay} />
                  <SplitFlap text={live ? (r.city ?? "OPEN").toUpperCase() : ""} length={9} delay={delay + 60} />
                  <SplitFlap text={live && r.fare !== null ? `€${r.fare}` : ""} length={4} align="right" delay={delay + 120} />
                  <SplitFlap text={live && r.high !== null ? `${r.high}°C` : ""} length={4} align="right" delay={delay + 160} />
                  <span className="board-lock">{r.locked && <LockMark />}</span>
                </button>
              </li>
            );
          })}
        </ul>

        {rows.length === 0 && <p className="board-empty">No free windows yet. Add some and your plan shows up here.</p>}

        <footer className="board-foot">
          <p className="board-note">Fares seen recently, fetched {fetchedLabel}. Sample data.</p>
        </footer>
      </div>
    </section>
  );
}

function LockMark() {
  return (
    <svg className="lock-mark" viewBox="0 0 12 14" width="12" height="14" aria-hidden="true">
      <path d="M3.4 6V4.2a2.6 2.6 0 0 1 5.2 0V6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <rect x="1.5" y="6" width="9" height="7" rx="2" fill="currentColor" />
    </svg>
  );
}
