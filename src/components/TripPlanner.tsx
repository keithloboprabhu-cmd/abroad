"use client";

/**
 * Plan a trip's days on a real map: pick places from the guide (or drop
 * your own pin), and the route is planned for you: each place goes to the
 * day it fits best, each day is ordered into a short loop from where you
 * sleep, and the hour-by-hour schedule below follows from it.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useGuide } from "@/kb/useGuide";
import { byPriority, isVisit, useCityPlaces } from "@/kb/usePlaces";
import { addDays, formatWithWeekday } from "@/lib/dates";
import { formatMinutes, legBetween, normalizeStops } from "@/lib/itinerary";
import { itineraryToIcs } from "@/lib/ics";
import type { City, DayTrip, Place, PlaceCategory, TravelWindow, Trip, TripStop } from "@/lib/model";
import { describeDay, parseHours } from "@/lib/openingHours";
import { insertStop, planDays, tidyDay, type Point } from "@/lib/route";
import { buildSchedule, fillGaps, problemsOf, type Base, type ScheduleInput } from "@/lib/schedule";
import { useSemester } from "@/lib/store";
import { windowDays } from "@/lib/windows";
import { HourByHour, fillable } from "./HourByHour";
import { CityMap, type MapLeg, type MapPin } from "./map/CityMap";
import { CATEGORY_LABEL, Glyph, dayAccent } from "./map/glyphs";
import { Menu } from "./Menu";
import { Sheet } from "./Sheet";
import "./plan.css";

const FILTERS: { id: string; label: string; cats: PlaceCategory[] }[] = [
  { id: "all", label: "All", cats: [] },
  { id: "see", label: "Sights", cats: ["sight", "museum"] },
  { id: "out", label: "Parks & views", cats: ["park", "view"] },
  { id: "eat", label: "Food & coffee", cats: ["food", "market", "cafe"] },
  { id: "night", label: "Nights out", cats: ["night"] },
];

/** First passes skip cafés, bars and restaurants; meals are planned around the sights. */
const AUTO_CATEGORIES: PlaceCategory[] = ["sight", "museum", "park", "view", "market"];

const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Date.now()));

function PlaceCard({
  place,
  stop,
  days,
  start,
  onAdd,
  onRemove,
  onDay,
  onClose,
}: {
  place: Place;
  stop: TripStop | undefined;
  days: number;
  start: string;
  onAdd: () => void;
  onRemove: () => void;
  onDay: (day: number) => void;
  onClose: () => void;
}) {
  const hours = parseHours(place.hours);
  return (
    <div className="plan-card" role="dialog" aria-label={place.name}>
      <div className="plan-card-head">
        <span className="plan-glyph" data-cat={place.category}>
          <Glyph category={place.category} />
        </span>
        <div>
          <h3>{place.name}</h3>
          <p className="plan-card-kind">
            {CATEGORY_LABEL[place.category]}
            {place.category !== "area" && `, about ${formatMinutes(place.minutes)}`}
          </p>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <path d="m4 4 8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      {place.why && <p className="plan-card-why">{place.why}</p>}
      {(place.priceNote || place.booking === "required") && (
        <p className="plan-card-meta">
          {place.priceNote}
          {place.booking === "required" && <strong> Book a time slot ahead.</strong>}
        </p>
      )}
      {hours && (
        <p className="plan-card-meta">
          Open {describeDay(hours, start).toLowerCase()} on day 1. <span className="plan-raw">{place.hours}</span>
        </p>
      )}
      {place.category !== "area" && (
        <div className="plan-card-actions">
          {stop ? (
            <>
              <label className="plan-day-select">
                <span>On day</span>
                <select value={stop.day} onChange={(e) => onDay(Number(e.target.value))}>
                  {Array.from({ length: days }, (_, i) => (
                    <option key={i} value={i + 1}>
                      {i + 1}
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" className="btn btn-quiet btn-small" onClick={onRemove}>
                Remove
              </button>
            </>
          ) : (
            <button type="button" className="btn btn-primary btn-small" onClick={onAdd}>
              Add to trip
            </button>
          )}
          <a className="text-link" href={place.link} target="_blank" rel="noopener noreferrer">
            {place.custom ? "Open in OpenStreetMap" : `More on ${place.source}`}
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </div>
      )}
    </div>
  );
}

function DropForm({ onAdd, onCancel }: { onAdd: (name: string, minutes: number) => void; onCancel: () => void }) {
  const [name, setName] = useState("");
  const [minutes, setMinutes] = useState(60);
  return (
    <form
      className="plan-card plan-drop"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) onAdd(name.trim(), minutes);
      }}
    >
      <label className="field">
        <span>Name this place</span>
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Friend's flat, a bookshop…" maxLength={60} />
      </label>
      <label className="field">
        <span>Time there</span>
        <select value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
          {[30, 60, 90, 120, 180].map((m) => (
            <option key={m} value={m}>
              {formatMinutes(m)}
            </option>
          ))}
        </select>
      </label>
      <div className="plan-card-actions">
        <button type="submit" className="btn btn-primary btn-small" disabled={!name.trim()}>
          Add to trip
        </button>
        <button type="button" className="btn btn-quiet btn-small" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export function TripPlanner({ city, w, trip }: { city: City; w: TravelWindow; trip: Trip }) {
  const updateTrip = useSemester((s) => s.updateTrip);
  const guide = useGuide(city.id, city.kbStatus !== "stub");
  const placesState = useCityPlaces(city);
  const days = windowDays(w);

  const custom = useMemo(() => trip.customPlaces ?? [], [trip.customPlaces]);
  const places = useMemo(() => [...placesState.places, ...custom], [placesState.places, custom]);
  const byId = useMemo(() => new Map(places.map((p) => [p.id, p])), [places]);
  const areas = useMemo(() => places.filter((p) => p.category === "area"), [places]);
  const stops = useMemo(() => (trip.stops ?? []).filter((s) => byId.has(s.placeId)), [trip.stops, byId]);
  const stopOf = useMemo(() => new Map(stops.map((s) => [s.placeId, s])), [stops]);

  const baseArea = trip.baseId ? byId.get(trip.baseId) : undefined;
  const base: Base = baseArea ? { lat: baseArea.lat, lon: baseArea.lon, name: baseArea.name } : { lat: city.lat, lon: city.lon, name: `central ${city.name}` };
  const basePoint: Point = base;

  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [placesOpen, setPlacesOpen] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [dropping, setDropping] = useState(false);
  const [dropAt, setDropAt] = useState<{ lat: number; lon: number } | null>(null);
  const [focusDay, setFocusDay] = useState<number | null>(null);

  const record = guide.status === "ready" ? guide.data.record : null;
  const transferRow = record?.airport_to_center.find((t) => t.minutes !== null) ?? null;
  const transfer = transferRow
    ? { minutes: transferRow.minutes!, label: `${transferRow.mode[0].toUpperCase()}${transferRow.mode.slice(1)} from ${transferRow.from_iata}: ${transferRow.route}` }
    : null;
  const nightArea = places.find((p) => p.from === "nightlife_areas") ?? places.find((p) => p.category === "night") ?? null;

  const dayTrips = useMemo(() => (trip.dayTrips ?? []).filter((t) => t.day > 1 && t.day < days), [trip.dayTrips, days]);
  const skipDays = dayTrips.map((t) => t.day);
  const input: ScheduleInput = useMemo(
    () => ({
      start: w.start,
      days,
      stops,
      places,
      base,
      arrive: trip.arrive,
      leave: trip.leave,
      transfer,
      pace: trip.pace,
      evenings: trip.evenings,
      nightArea,
      tz: city.tz,
      dayTrips,
    }),
    // base and transfer are rebuilt each render from stable inputs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      w.start,
      days,
      stops,
      places,
      base.lat,
      base.lon,
      base.name,
      trip.arrive,
      trip.leave,
      transfer?.minutes,
      transfer?.label,
      trip.pace,
      trip.evenings,
      nightArea,
      city.tz,
      dayTrips,
    ],
  );
  const schedule = useMemo(() => buildSchedule(input), [input]);
  const problems = problemsOf(schedule);
  const dayTripOptions: Omit<DayTrip, "day">[] = (record?.day_trips ?? []).map((t) => ({ name: t.name, minutes: t.minutes, mode: t.mode, why: t.why }));
  const month = Number(w.start.slice(5, 7));
  const rainDays = city.rainDays?.[month - 1];

  const save = (patch: Parameters<typeof updateTrip>[1]) => updateTrip(w.id, patch);
  const saveStops = (next: TripStop[]) => save({ stops: normalizeStops(next) });

  const add = (place: Place) => saveStops(insertStop(stops, place, byId, days, basePoint, skipDays));
  const addAt = (place: Place, day: number, order: number) => saveStops([...stops.filter((s) => s.placeId !== place.id), { day, order, placeId: place.id }]);
  const fill = () => saveStops(fillGaps(input));
  const swap = (stop: TripStop, place: Place) => saveStops(stops.map((s) => (s.placeId === stop.placeId ? { day: s.day, order: s.order, placeId: place.id } : s)));
  const setDayTrip = (day: number, choice: Omit<DayTrip, "day"> | null) => {
    const rest = dayTrips.filter((t) => t.day !== day);
    const next = choice ? [...rest, { ...choice, day }].sort((a, b) => a.day - b.day) : rest;
    // Stops on the day you leave town move to the day that passes closest.
    let moved = stops;
    if (choice) {
      const skip = next.map((t) => t.day);
      for (const s of stops.filter((x) => x.day === day)) moved = insertStop(moved, byId.get(s.placeId)!, byId, days, basePoint, skip);
    }
    save({ dayTrips: next, stops: normalizeStops(moved) });
  };
  const downloadCalendar = () => {
    const blob = new Blob([itineraryToIcs(schedule, city, trip.id)], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `abroad-${city.id}-${w.start}.ics`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const remove = (placeId: string) => {
    saveStops(stops.filter((s) => s.placeId !== placeId));
    if (byId.get(placeId)?.custom) save({ customPlaces: custom.filter((c) => c.id !== placeId) });
  };
  const moveToDay = (placeId: string, day: number) => {
    const from = stopOf.get(placeId)?.day;
    let next = stops.map((s) => (s.placeId === placeId ? { ...s, day, order: 999 } : s));
    next = tidyDay(next, day, byId, basePoint);
    if (from && from !== day) next = tidyDay(next, from, byId, basePoint);
    saveStops(next);
  };
  const shift = (stop: TripStop, direction: -1 | 1) => {
    const sameDay = stops.filter((s) => s.day === stop.day).sort((a, b) => a.order - b.order);
    const i = sameDay.findIndex((s) => s.placeId === stop.placeId);
    const other = sameDay[i + direction];
    if (!other) return;
    saveStops(stops.map((s) => (s.placeId === stop.placeId ? { ...s, order: other.order } : s.placeId === other.placeId ? { ...s, order: stop.order } : s)));
  };
  const setTime = (stop: TripStop, at: string | undefined) => saveStops(stops.map((s) => (s.placeId === stop.placeId ? { ...s, at } : s)));

  /** Re-plans every day: picks you made stay; with none, takes the city's best for the days you have. */
  const planRoute = () => {
    const picked = stops.map((s) => byId.get(s.placeId)!).filter(Boolean);
    if (picked.length) {
      const fixed = new Map(stops.filter((s) => s.at).map((s) => [s.placeId, s]));
      let next: TripStop[] = planDays(picked, days, { base: basePoint, start: w.start, skipDays }).map((s): TripStop => {
        const f = fixed.get(s.placeId);
        return f ? { ...s, day: f.day, at: f.at, minutes: f.minutes } : { ...s, minutes: stopOf.get(s.placeId)?.minutes };
      });
      for (let d = 1; d <= days; d++) next = tidyDay(next, d, byId, basePoint);
      saveStops(next);
    } else {
      const pool = places.filter((p) => AUTO_CATEGORIES.includes(p.category)).sort(byPriority);
      saveStops(planDays(pool, days, { base: basePoint, start: w.start, fitOnly: true, skipDays }));
    }
    setFocusDay(null);
  };

  // A trip you open for the first time comes with a first plan, so there is something to change
  // rather than a blank page. Once you have planned or cleared it (stops set), it is yours.
  const noPlaces = placesState.status !== "loading" && places.length === 0;
  const drafted = useRef(false);
  const autoPlan = trip.stops === undefined && placesState.status === "ready" && places.some((p) => AUTO_CATEGORIES.includes(p.category));
  useEffect(() => {
    if (!autoPlan || drafted.current) return;
    drafted.current = true;
    const pool = places.filter((p) => AUTO_CATEGORIES.includes(p.category)).sort(byPriority);
    updateTrip(w.id, { stops: normalizeStops(planDays(pool, days, { base: basePoint, start: w.start, fitOnly: true, skipDays })) });
    // Runs once, when the places arrive.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPlan]);

  const clearPlan = () => {
    saveStops([]);
    setFocusDay(null);
  };

  const dropPin = (name: string, minutes: number) => {
    if (!dropAt) return;
    const lat = Number(dropAt.lat.toFixed(5));
    const lon = Number(dropAt.lon.toFixed(5));
    const place: Place = {
      id: `custom:${newId()}`,
      cityId: city.id,
      name,
      category: "sight",
      lat,
      lon,
      minutes,
      source: "You",
      link: `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=17/${lat}/${lon}`,
      custom: true,
    };
    const nextById = new Map(byId);
    nextById.set(place.id, place);
    save({ customPlaces: [...custom, place], stops: normalizeStops(insertStop(stops, place, nextById, days, basePoint, skipDays)) });
    setDropAt(null);
    setDropping(false);
    setSelected(place.id);
  };

  const cats = FILTERS.find((f) => f.id === filter)!.cats;
  const q = query.trim().toLowerCase();
  const listed = places
    .filter(isVisit)
    .filter((p) => cats.length === 0 || cats.includes(p.category))
    .filter((p) => !q || p.name.toLowerCase().includes(q) || p.why?.toLowerCase().includes(q))
    .sort((a, b) => Number(Boolean(stopOf.get(b.id))) - Number(Boolean(stopOf.get(a.id))) || byPriority(a, b));


  const pins: MapPin[] = places
    .filter((p) => isVisit(p) || p.id === trip.baseId)
    .filter((p) => stopOf.has(p.id) || cats.length === 0 || cats.includes(p.category))
    .filter((p) => p.id !== trip.baseId)
    .map((p) => {
      const s = stopOf.get(p.id);
      return {
        id: p.id,
        lat: p.lat,
        lon: p.lon,
        name: p.name,
        category: p.category,
        day: s?.day,
        order: s?.order,
        custom: p.custom,
        dim: focusDay != null && s ? s.day !== focusDay : false,
      };
    });

  const legs: MapLeg[] = [];
  for (let d = 1; d <= days; d++) {
    const run = stops
      .filter((s) => s.day === d)
      .sort((a, b) => a.order - b.order)
      .map((s) => byId.get(s.placeId)!);
    let prev: Point = basePoint;
    for (const p of run) {
      legs.push({ day: d, from: [prev.lon, prev.lat], to: [p.lon, p.lat], mode: legBetween(prev, p).mode });
      prev = p;
    }
  }

  const sel = selected ? byId.get(selected) : undefined;
  const walk = schedule.reduce((a, d) => a + d.walkKm, 0);

  return (
    <section className="plan sheet" aria-labelledby="plan-title">
      <header className="plan-head">
        <div>
          <h2 id="plan-title" className="panel-title">
            Plan your days
          </h2>
          <p className="panel-note">
            {noPlaces && stops.length === 0
              ? `${city.name}'s places are not on the map yet. Drop a pin anywhere you want to go and Abroad! plans the days around it.`
              : stops.length === 0
                ? `Tap + on any place to add it, or let Abroad! pick the best of ${city.name} for your ${days} days.`
                : `${stops.length} ${stops.length === 1 ? "stop" : "stops"} over ${days} days, about ${walk.toFixed(1)} km on foot. Tap + on a place to add it; it goes on the day that passes closest.`}
          </p>
        </div>
        <div className="plan-actions">
          <button type="button" className="btn btn-primary btn-small" aria-expanded={placesOpen} onClick={() => setPlacesOpen((o) => !o)}>
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
              <path d="M8 3v10M3 8h10" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
            </svg>
            Add places
          </button>
          <button type="button" className="btn btn-quiet btn-small" onClick={fill} disabled={!fillable(schedule)} title="Adds the best-fitting place to each long gap">
            Fill free time
          </button>
          <Menu
            label="More"
            items={[
              !noPlaces && { label: stops.length ? "Re-plan my route" : "Plan my days", hint: "Picks the best sights and orders them", onSelect: planRoute, disabled: placesState.status === "loading" },
              {
                label: dropping ? "Cancel pin" : "Drop a pin",
                hint: "For a place that is not on the map",
                onSelect: () => {
                  setDropping((d) => !d);
                  setDropAt(null);
                },
              },
              { label: "Add to calendar", hint: "An .ics file for Google, Apple or Outlook", onSelect: downloadCalendar },
              {
                label: "Print or save as PDF",
                onSelect: () => {
                  setFocusDay(null);
                  setTimeout(() => window.print(), 50);
                },
              },
              stops.length > 0 && { label: "Start over", hint: "Clears every stop", onSelect: clearPlan },
            ]}
          />
        </div>
      </header>

      {days > 1 && (
        <div className="day-strip" role="radiogroup" aria-label="Day to show">
          <button type="button" role="radio" className="day-strip-day" aria-checked={focusDay === null} onClick={() => setFocusDay(null)}>
            <strong>Whole trip</strong>
            <span>{days} days</span>
          </button>
          {schedule.map((d) => {
            const issues = problems.filter((p) => p.day === d.day).length;
            return (
              <button
                key={d.day}
                type="button"
                role="radio"
                className="day-strip-day"
                data-accent={dayAccent(d.day)}
                aria-checked={focusDay === d.day}
                onClick={() => setFocusDay(d.day)}
                aria-label={`Day ${d.day}, ${formatWithWeekday(d.date)}${issues ? `, ${issues === 1 ? "1 thing" : `${issues} things`} to fix` : ""}`}
              >
                <strong>Day {d.day}</strong>
                <span>{formatWithWeekday(d.date)}</span>
                {issues > 0 && <i className="day-strip-flag" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      )}

      <Sheet open={placesOpen} onClose={() => setPlacesOpen(false)} modal={false} label={`Places in ${city.name}`} head={<h2 className="sheet-drawer-h">Places in {city.name}</h2>}>
        <aside className="plan-list" aria-label={`Places in ${city.name}`}>
          {areas.length > 0 && (
            <label className="field plan-base">
              <span>Where you are staying</span>
              <select value={trip.baseId ?? ""} onChange={(e) => save({ baseId: e.target.value || undefined })}>
                <option value="">Central {city.name}</option>
                {areas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="field plan-search">
            <span className="sr-only">Find a place</span>
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a place" autoComplete="off" />
          </label>
          <div className="chips plan-filters" role="radiogroup" aria-label="Kind of place">
            {FILTERS.map((f) => (
              <button key={f.id} type="button" role="radio" className="chip" aria-checked={filter === f.id} onClick={() => setFilter(f.id)}>
                {f.label}
              </button>
            ))}
          </div>
          {placesState.status === "loading" ? (
            <p className="panel-note">Loading places…</p>
          ) : places.length === 0 ? (
            <p className="empty">
              No places on the map for {city.name} yet. Drop your own pins, or read the{" "}
              <Link className="text-link" href={`/city?id=${city.id}`}>
                guide
              </Link>
              .
            </p>
          ) : (
            <ul className="plan-places">
              {listed.map((p) => {
                const s = stopOf.get(p.id);
                return (
                  <li key={p.id} data-selected={p.id === selected || undefined}>
                    <button type="button" className="plan-place" onClick={() => setSelected(p.id)} aria-label={`${p.name}: show on the map`}>
                      <span className="plan-glyph" data-cat={p.category} data-accent={s ? dayAccent(s.day) : undefined}>
                        {s ? <b>{s.order + 1}</b> : <Glyph category={p.category} />}
                      </span>
                      <span className="plan-place-text">
                        <strong>{p.name}</strong>
                        <span>{s ? `Day ${s.day}, ${formatWithWeekday(addDays(w.start, s.day - 1))}` : (p.why ?? CATEGORY_LABEL[p.category])}</span>
                      </span>
                    </button>
                    {s ? (
                      <button type="button" className="icon-btn" onClick={() => remove(p.id)} aria-label={`Remove ${p.name} from the trip`}>
                        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                          <path d="M3 8h10" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
                        </svg>
                      </button>
                    ) : (
                      <button type="button" className="icon-btn plan-add" onClick={() => add(p)} aria-label={`Add ${p.name} to the trip`}>
                        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                          <path d="M8 3v10M3 8h10" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
                        </svg>
                      </button>
                    )}
                  </li>
                );
              })}
              {listed.length === 0 && <li className="panel-note">Nothing matches.</li>}
            </ul>
          )}
          {placesState.source === "osm" && <p className="panel-note plan-credit">Places located with OpenStreetMap and Wikidata. Times on site are typical, not fixed.</p>}
        </aside>
      </Sheet>

      <div className="plan-work">
        <div className="plan-mapwrap">
          <CityMap
            className="plan-map"
            center={{ lat: city.lat, lon: city.lon }}
            pins={pins}
            legs={legs}
            base={base}
            selectedId={selected}
            onSelect={(id) => setSelected(id)}
            dropping={dropping}
            onDrop={(at) => setDropAt(at)}
            focusDay={focusDay}
            fitKey={`${city.id}:${placesState.status}:${stops.length ? "plan" : "all"}`}
            label={`Map of ${city.name} with ${stops.length} planned stops`}
          />
          {dropping && !dropAt && <p className="plan-hint">Tap the map where the place is.</p>}
          {dropAt && <DropForm onAdd={dropPin} onCancel={() => setDropAt(null)} />}
          {!dropAt && sel && (
            <PlaceCard
              place={sel}
              stop={stopOf.get(sel.id)}
              days={days}
              start={w.start}
              onAdd={() => add(sel)}
              onRemove={() => remove(sel.id)}
              onDay={(d) => moveToDay(sel.id, d)}
              onClose={() => setSelected(null)}
            />
          )}
        </div>

      <HourByHour
        schedule={schedule}
        problems={problems}
        trip={trip}
        days={days}
        city={city}
        focusDay={focusDay}
        onFocusDay={setFocusDay}
        onSettings={save}
        onShift={shift}
        onDay={(s, d) => moveToDay(s.placeId, d)}
        onTime={setTime}
        onRemove={(s) => remove(s.placeId)}
        onSelect={(id) => setSelected(id)}
        hasTransfer={Boolean(transfer)}
        onAddAt={addAt}
        onFill={fill}
        onSwap={swap}
        onDayTrip={setDayTrip}
        dayTripOptions={dayTripOptions}
        onCalendar={downloadCalendar}
        rainDays={rainDays}
      />
      </div>
    </section>
  );
}
