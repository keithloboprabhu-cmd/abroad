"use client";

import type { TripStatus } from "@/lib/model";
import { SplitFlap } from "./SplitFlap";
import { STATUS_LABEL, StatusGlyph } from "./StatusGlyph";
import "./board.css";

export interface BoardRow {
  windowId: string;
  /** "MAR 12–15" */
  date: string;
  /** Spoken version for screen readers: "March 12 to 15" */
  dateSpoken: string;
  city: string;
  fare: number;
  high: number;
  status: TripStatus;
}

interface Props {
  rows: BoardRow[];
  from: string;
  selectedId: string | null;
  /** False until the intro is ready; rows show blank flaps, then flip in. */
  live: boolean;
  fetchedLabel: string;
  canShuffle: boolean;
  /** On phones the board folds down to its title bar. Wide screens always show it. */
  open: boolean;
  onToggle: () => void;
  onSelect: (windowId: string) => void;
  onShuffle: () => void;
}

const STATUSES: TripStatus[] = ["idea", "planned", "booked", "done"];

/** The optimizer's plan, shown like a station departure board. */
export function DepartureBoard({ rows, from, selectedId, live, fetchedLabel, canShuffle, open, onToggle, onSelect, onShuffle }: Props) {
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
          aria-label={open ? "Hide departures" : `Show ${rows.length} departures`}
          onClick={onToggle}
        >
          <span className="mono">{rows.length}</span>
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <path d="m3.5 10 4.5-4.5 4.5 4.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <button type="button" className="board-shuffle" onClick={onShuffle} disabled={!canShuffle}>
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <path
              d="M2 5h3l6 6h3M2 11h3l1.5-1.5M9.5 6.5 11 5h3M12 3l2 2-2 2M12 9l2 2-2 2"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          Shuffle<span className="board-shuffle-more"> ideas</span>
        </button>
      </header>

      <div id="board-body" className="board-body">
      <ul className="board-legend" aria-label="What the symbols mean">
        {STATUSES.map((s) => (
          <li key={s}>
            <StatusGlyph status={s} />
            {STATUS_LABEL[s]}
          </li>
        ))}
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
          const delay = i * 70;
          return (
            <li key={r.windowId}>
              <button
                type="button"
                className="board-row"
                data-status={r.status}
                aria-pressed={selectedId === r.windowId}
                aria-label={`${r.dateSpoken}, ${r.city}, ${r.fare} euros, high of ${r.high} degrees, ${STATUS_LABEL[r.status]}`}
                onClick={() => onSelect(r.windowId)}
              >
                <StatusGlyph status={r.status} />
                <SplitFlap text={live ? r.date : ""} length={9} delay={delay} />
                <SplitFlap text={live ? r.city.toUpperCase() : ""} length={9} delay={delay + 60} />
                <SplitFlap text={live ? `€${r.fare}` : ""} length={4} align="right" delay={delay + 120} />
                <SplitFlap text={live ? `${r.high}°C` : ""} length={4} align="right" delay={delay + 160} />
              </button>
            </li>
          );
        })}
      </ul>

      {rows.length === 0 && <p className="board-empty">Nothing on the board yet. Trips show up here once your wishlist has windows to land in.</p>}

      <footer className="board-foot">
        <p className="board-note">Fares seen recently, fetched {fetchedLabel}. Sample data.</p>
      </footer>
      </div>
    </section>
  );
}
