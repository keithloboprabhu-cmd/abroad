"use client";

/**
 * The trip as a timetable: every hour from landing to take-off. Visits can
 * be moved, given a booked time or dropped; meals, walks and free time fill
 * in around them. Free time offers places that fit it, a viewpoint is timed
 * for sunset, outdoor stops carry a rain swap, and a day can become a day
 * trip. All days at once doubles as the printable itinerary.
 */
import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { addDays, formatWithWeekday } from "@/lib/dates";
import { formatMinutes } from "@/lib/itinerary";
import type { City, DayTrip, Pace, Place, Trip, TripStop } from "@/lib/model";
import { hhmm } from "@/lib/openingHours";
import { PACES, problemsOf, type Block, type DaySchedule, type Suggestion } from "@/lib/schedule";
import { Glyph, dayAccent } from "./map/glyphs";

interface Props {
  schedule: DaySchedule[];
  problems: { day: number; text: string }[];
  trip: Trip;
  days: number;
  city: City;
  focusDay: number | null;
  onFocusDay: (day: number | null) => void;
  onSettings: (patch: Partial<Pick<Trip, "arrive" | "leave" | "pace" | "evenings">>) => void;
  onShift: (stop: TripStop, direction: -1 | 1) => void;
  onDay: (stop: TripStop, day: number) => void;
  onTime: (stop: TripStop, at: string | undefined) => void;
  onRemove: (stop: TripStop) => void;
  onSelect: (placeId: string) => void;
  hasTransfer: boolean;
  onAddAt: (place: Place, day: number, order: number) => void;
  onFill: () => void;
  onSwap: (stop: TripStop, place: Place) => void;
  onDayTrip: (day: number, choice: Omit<DayTrip, "day"> | null) => void;
  dayTripOptions: Omit<DayTrip, "day">[];
  onCalendar: () => void;
  /** Average rainy days in the trip's month. */
  rainDays?: number;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const away = (s: Suggestion) => `${formatMinutes(s.minutes)} ${s.mode === "walk" ? "walk" : "by transit"}`;
const fillable = (schedule: DaySchedule[]) => schedule.some((d) => d.blocks.some((b) => b.kind === "free" && b.suggestions?.length && b.end - b.start >= 75));

const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
    <path d={d} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

function VisitRow({ block, props, count }: { block: Extract<Block, { kind: "visit" }>; props: Props; count: number }) {
  const { place, stop } = block;
  const [booking, setBooking] = useState(false);
  return (
    <div className="hbh-visit" data-problem={block.problem}>
      <button type="button" className="plan-glyph hbh-num" data-accent={dayAccent(stop.day)} onClick={() => props.onSelect(place.id)} aria-label={`Show ${place.name} on the map`}>
        <b>{stop.order + 1}</b>
      </button>
      <div className="hbh-visit-main">
        <h4>
          {place.name}
          <span className="hbh-range mono">
            {hhmm(block.start)}–{hhmm(block.end)}
          </span>
        </h4>
        <p className="hbh-meta">
          <Glyph category={place.category} size={13} /> {formatMinutes(block.end - block.start)}
          {block.hoursToday && <> · Open {block.hoursToday}</>}
          {stop.at && <> · Booked for {stop.at}</>}
          {place.booking === "required" && !stop.at && <> · Book a slot</>}
        </p>
        {block.note && (
          <p className="hbh-note" role={block.problem && block.problem !== "wait" ? "note" : undefined}>
            {block.note}
          </p>
        )}
        {block.rainSwap && (
          <p className="hbh-rain">
            If it rains: {block.rainSwap.place.name}, {away(block.rainSwap)} away.{" "}
            <button
              type="button"
              className="text-link"
              onClick={() => props.onSwap(stop, block.rainSwap!.place)}
              aria-label={`Swap ${place.name} for ${block.rainSwap.place.name}`}
            >
              Swap
            </button>
          </p>
        )}
        <div className="hbh-tools">
          <button type="button" className="icon-btn" disabled={stop.order === 0} onClick={() => props.onShift(stop, -1)} aria-label={`Move ${place.name} earlier`}>
            <Icon d="M8 13V3M3.5 7.5 8 3l4.5 4.5" />
          </button>
          <button type="button" className="icon-btn" disabled={stop.order === count - 1} onClick={() => props.onShift(stop, 1)} aria-label={`Move ${place.name} later`}>
            <Icon d="M8 3v10M3.5 8.5 8 13l4.5-4.5" />
          </button>
          {props.days > 1 && (
            <label className="plan-day-select">
              <span className="sr-only">Day for {place.name}</span>
              <select value={stop.day} onChange={(e) => props.onDay(stop, Number(e.target.value))}>
                {Array.from({ length: props.days }, (_, i) => (
                  <option key={i} value={i + 1}>
                    Day {i + 1}
                  </option>
                ))}
              </select>
            </label>
          )}
          {stop.at ? (
            <button type="button" className="btn btn-quiet btn-small" onClick={() => props.onTime(stop, undefined)}>
              Clear booked time
            </button>
          ) : booking ? (
            <label className="hbh-book">
              <span className="sr-only">Booked time for {place.name}</span>
              <input
                type="time"
                autoFocus
                step={900}
                onBlur={() => setBooking(false)}
                onChange={(e) => {
                  if (e.target.value) {
                    props.onTime(stop, e.target.value);
                    setBooking(false);
                  }
                }}
              />
            </label>
          ) : (
            <button type="button" className="btn btn-quiet btn-small" onClick={() => setBooking(true)}>
              Set a booked time
            </button>
          )}
          <button type="button" className="icon-btn" onClick={() => props.onRemove(stop)} aria-label={`Remove ${place.name}`}>
            <Icon d="m4 4 8 8M12 4l-8 8" />
          </button>
        </div>
      </div>
    </div>
  );
}

function Row({ block, props, count, day }: { block: Block; props: Props; count: number; day: number }) {
  const time = <time className="hbh-time mono">{hhmm(block.start)}</time>;
  switch (block.kind) {
    case "visit":
      return (
        <li className="hbh-row" data-kind="visit">
          {time}
          <VisitRow block={block} props={props} count={count} />
        </li>
      );
    case "travel":
      return (
        <li className="hbh-row hbh-leg" data-kind="travel" data-mode={block.mode}>
          {time}
          <p>
            {block.mode === "transfer"
              ? `${block.label}, about ${formatMinutes(block.end - block.start)}`
              : `${formatMinutes(block.end - block.start)} ${block.mode === "walk" ? "walk" : "by transit"} to ${block.to}`}
          </p>
        </li>
      );
    case "meal":
      return (
        <li className="hbh-row" data-kind="meal">
          {time}
          <p>
            <Glyph category="food" size={14} /> {block.meal === "lunch" ? "Lunch" : "Dinner"} {block.place ? `at ${block.place.name}` : `near ${block.near}`}
            <span className="hbh-dur">{formatMinutes(block.end - block.start)}</span>
          </p>
        </li>
      );
    case "free":
      return (
        <li className="hbh-row" data-kind="free">
          {time}
          <div className="hbh-free">
            <p>
              {block.label}
              <span className="hbh-dur">{formatMinutes(block.end - block.start)}</span>
            </p>
            {block.suggestions && (
              <ul className="hbh-suggest" aria-label={`Places that fit this time`}>
                {block.suggestions.map((sg) => (
                  <li key={sg.place.id}>
                    <button type="button" className="hbh-fit" onClick={() => props.onAddAt(sg.place, day, block.order ?? 999)} aria-label={`Add ${sg.place.name} to day ${day}`}>
                      <span className="hbh-fit-plus" aria-hidden="true">
                        <Icon d="M8 3v10M3 8h10" />
                      </span>
                      <span className="hbh-fit-text">
                        <strong>{sg.place.name}</strong>
                        <span>
                          {away(sg)}, then {formatMinutes(sg.stay)}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </li>
      );
    case "wait":
      return (
        <li className="hbh-row" data-kind="free">
          {time}
          <p>
            {block.label}
            <span className="hbh-dur">{formatMinutes(block.end - block.start)}</span>
          </p>
        </li>
      );
    case "sunset":
      return (
        <li className="hbh-row" data-kind="sunset">
          {time}
          <p>
            <Glyph category="view" size={14} /> Sunset at {hhmm(block.at)} from{" "}
            <button type="button" className="text-link" onClick={() => props.onSelect(block.place.id)}>
              {block.place.name}
            </button>
          </p>
        </li>
      );
    case "daytrip":
      return (
        <li className="hbh-row" data-kind="daytrip">
          {time}
          <div className="hbh-daytrip">
            <h4>Day in {block.trip.name}</h4>
            <p>
              {block.trip.why ? `${block.trip.why}. ` : ""}About {formatMinutes(block.end - block.start)} there with lunch; head back at {hhmm(block.end)}.
            </p>
          </div>
        </li>
      );
    case "evening":
      return (
        <li className="hbh-row" data-kind="evening">
          {time}
          <p>
            <Glyph category="night" size={14} /> Evening out around {block.place.name}
          </p>
        </li>
      );
    case "arrive":
    case "depart":
      return (
        <li className="hbh-row" data-kind="edge">
          {time}
          <p>
            <strong>{block.kind === "arrive" ? "Arrive" : block.label}</strong>
            {block.assumed && <span className="hbh-assumed"> Assumed time. Set yours above.</span>}
          </p>
        </li>
      );
    case "settle":
    case "home":
      return (
        <li className="hbh-row" data-kind="home">
          {time}
          <p>{block.label}</p>
        </li>
      );
  }
}

function Day({ day, props }: { day: DaySchedule; props: Props }) {
  const count = day.blocks.filter((b) => b.kind === "visit").length;
  return (
    <section className="hbh-day" data-accent={dayAccent(day.day)} aria-labelledby={`hbh-d${day.day}`}>
      <h4 id={`hbh-d${day.day}`} className="hbh-day-title">
        <i aria-hidden="true" />
        Day {day.day} <span>{formatWithWeekday(day.date)}</span>
        {day.walkKm > 0 && <span className="hbh-walk mono">{day.walkKm.toFixed(1)} km on foot</span>}
        {day.sunset !== null && <span className="hbh-walk mono">Sunset {hhmm(day.sunset)}</span>}
      </h4>
      {props.dayTripOptions.length > 0 && day.day !== 1 && day.day !== props.days && (
        <label className="hbh-daytrip-pick">
          <span>Spend the day</span>
          <select value={day.dayTrip?.name ?? ""} onChange={(e) => props.onDayTrip(day.day, props.dayTripOptions.find((t) => t.name === e.target.value) ?? null)}>
            <option value="">In {props.city.name}</option>
            {props.dayTripOptions.map((t) => (
              <option key={t.name} value={t.name}>
                Day trip to {t.name}, {formatMinutes(t.minutes)} each way
              </option>
            ))}
          </select>
        </label>
      )}
      {day.warnings.map((wn) => (
        <p key={wn} className="flag">
          {wn}
        </p>
      ))}
      {count === 0 && !day.dayTrip && day.day !== 1 && day.day !== props.days && (
        <p className="day-free">Nothing planned yet. Add places from the map, take a suggestion below, or keep it free.</p>
      )}
      <ol className="hbh-list">
        {day.blocks.map((b, i) => (
          <Row key={`${b.kind}-${i}-${b.start}`} block={b} props={props} count={count} day={day.day} />
        ))}
      </ol>
    </section>
  );
}

/** One line per thing you do that day; walks, waits and free time stay in the full view. */
function glanceLine(b: Block): string | null {
  switch (b.kind) {
    case "arrive":
      return "Arrive";
    case "visit":
      return b.place.name;
    case "meal":
      return `${b.meal === "lunch" ? "Lunch" : "Dinner"} ${b.place ? `at ${b.place.name}` : `near ${b.near}`}`;
    case "sunset":
      return `Sunset from ${b.place.name}`;
    case "daytrip":
      return `Day trip to ${b.trip.name}`;
    case "evening":
      return `Evening around ${b.place.name}`;
    case "depart":
      return b.label;
    default:
      return null;
  }
}

/** A day folded to its outline, so the whole trip fits on a screen. */
function DayGlance({ day, onOpen }: { day: DaySchedule; onOpen: () => void }) {
  const lines = day.blocks.flatMap((b) => {
    const text = glanceLine(b);
    return text ? [{ at: hhmm(b.start), text, key: `${b.kind}-${b.start}` }] : [];
  });
  const issues = problemsOf([day]).length;
  return (
    <section className="hbh-glance" data-accent={dayAccent(day.day)} aria-labelledby={`hbh-g${day.day}`}>
      <h4 id={`hbh-g${day.day}`} className="hbh-day-title">
        <i aria-hidden="true" />
        Day {day.day} <span>{formatWithWeekday(day.date)}</span>
      </h4>
      {lines.length > 0 ? (
        <ol className="hbh-glance-list">
          {lines.map((l) => (
            <li key={l.key}>
              <span className="mono">{l.at}</span> {l.text}
            </li>
          ))}
        </ol>
      ) : (
        <p className="panel-note">Nothing planned yet.</p>
      )}
      {issues > 0 && <p className="hbh-glance-flag">{issues === 1 ? "1 thing to fix" : `${issues} things to fix`}</p>}
      <button type="button" className="btn btn-quiet btn-small" onClick={onOpen} aria-label={`See the hours for day ${day.day}`}>
        See the hours
      </button>
    </section>
  );
}

export function HourByHour(props: Props) {
  const { schedule, problems, trip, focusDay, onFocusDay, onSettings, city } = props;
  const pace: Pace = trip.pace ?? "balanced";
  const shown = focusDay == null ? schedule : schedule.filter((d) => d.day === focusDay);
  const [editing, setEditing] = useState(false);
  // The whole trip shows each day as an outline; printing always shows every hour.
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    const before = () => flushSync(() => setPrinting(true));
    const after = () => setPrinting(false);
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
    };
  }, []);
  const month = MONTHS[Number(schedule[0]?.date.slice(5, 7)) - 1];

  return (
    <div className="hbh" aria-labelledby="hbh-title">
      <div className="hbh-head">
        <h3 id="hbh-title" className="guide-sub">
          Hour by hour
        </h3>
        <div className="hbh-actions">
          <button type="button" className="btn btn-primary btn-small" onClick={props.onFill} disabled={!fillable(schedule)} title="Adds the best-fitting place to each long gap">
            Fill free time
          </button>
          <button type="button" className="btn btn-quiet btn-small" onClick={props.onCalendar}>
            Add to calendar
          </button>
          <button type="button" className="btn btn-quiet btn-small hbh-print" onClick={() => {
              onFocusDay(null);
              setTimeout(() => window.print(), 50);
            }}>
            Print or save as PDF
          </button>
        </div>
      </div>

      <div className="hbh-summary">
        <p>
          {trip.arrive ? `Arriving ${trip.arrive}` : "Arriving 11:00 (a guess)"}, {trip.leave ? `flying home ${trip.leave}` : "flying home 17:00 (a guess)"},{" "}
          {PACES[pace].label.toLowerCase()} pace, {trip.evenings ? "going out at night" : "staying in at night"}.
        </p>
        <button type="button" className="btn btn-quiet btn-small" aria-expanded={editing} aria-controls="hbh-settings" onClick={() => setEditing((e) => !e)}>
          {editing ? "Done" : "Change"}
        </button>
      </div>

      {editing && (
        <div id="hbh-settings">
          <div className="hbh-settings">
            <label className="field">
              <span>Arrive, day 1</span>
              <input type="time" step={900} value={trip.arrive ?? ""} onChange={(e) => onSettings({ arrive: e.target.value || undefined })} />
            </label>
            <label className="field">
              <span>Flight home, day {props.days}</span>
              <input type="time" step={900} value={trip.leave ?? ""} onChange={(e) => onSettings({ leave: e.target.value || undefined })} />
            </label>
            <div className="field">
              <span id="pace-label">Pace</span>
              <div className="chips" role="radiogroup" aria-labelledby="pace-label">
                {(Object.keys(PACES) as Pace[]).map((p) => (
                  <button key={p} type="button" role="radio" className="chip" aria-checked={pace === p} onClick={() => onSettings({ pace: p })} title={PACES[p].note}>
                    {PACES[p].label}
                  </button>
                ))}
              </div>
            </div>
            <div className="field">
              <span id="eve-label">Evenings</span>
              <button type="button" className="chip" aria-pressed={Boolean(trip.evenings)} aria-labelledby="eve-label" onClick={() => onSettings({ evenings: !trip.evenings })}>
                {trip.evenings ? "Going out" : "Staying in"}
              </button>
            </div>
          </div>
          <p className="panel-note">
            {PACES[pace].note}. {props.hasTransfer ? `Airport times use the usual way into ${city.name}; ` : ""}
            walks and rides are estimates from distance, not live directions. Opening hours come from OpenStreetMap where it has them.
          </p>
        </div>
      )}
      {props.rainDays != null && (
        <p className="panel-note">
          In {month} it rains on about {Math.round(props.rainDays)} days in {city.name}. Parks and viewpoints show a nearby museum to swap in.
        </p>
      )}

      {problems.length > 0 && (
        <div className="hbh-problems" role="status">
          <strong>
            {problems.length} {problems.length === 1 ? "thing" : "things"} to fix
          </strong>
          <ul>
            {problems.map((p) => (
              <li key={`${p.day}-${p.text}`}>
                <button type="button" className="text-link" onClick={() => onFocusDay(p.day)}>
                  Day {p.day}
                </button>
                : {p.text}
              </li>
            ))}
          </ul>
        </div>
      )}

      {schedule.length > 1 && (
        <div className="chips hbh-days" role="radiogroup" aria-label="Day to show">
          <button type="button" role="radio" className="chip" aria-checked={focusDay === null} onClick={() => onFocusDay(null)}>
            Whole trip
          </button>
          {schedule.map((d) => (
            <button
              key={d.day}
              type="button"
              role="radio"
              className="chip plan-daychip"
              data-accent={dayAccent(d.day)}
              aria-checked={focusDay === d.day}
              onClick={() => onFocusDay(d.day)}
            >
              <i aria-hidden="true" />
              Day {d.day} <span className="hbh-chipdate">{formatWithWeekday(addDays(schedule[0].date, d.day - 1)).split(" ")[0]}</span>
            </button>
          ))}
        </div>
      )}

      {focusDay == null && !printing ? (
        <div className="hbh-glances">
          {schedule.map((d) => (
            <DayGlance key={d.day} day={d} onOpen={() => onFocusDay(d.day)} />
          ))}
        </div>
      ) : (
        shown.map((d) => <Day key={d.day} day={d} props={props} />)
      )}
    </div>
  );
}
