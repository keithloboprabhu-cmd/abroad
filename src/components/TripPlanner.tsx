"use client";

/**
 * A trip's days, in two steps. Pick: tap what you want to do on the map (or
 * add your own place), and it goes on your list. Build: drag your picks onto
 * days, or let Abroad! plan the days for you, then move anything anywhere.
 * One day at a time shows the map and every hour beside it.
 */
import { useState } from "react";
import Link from "next/link";
import { byPriority, isVisit } from "@/kb/usePlaces";
import { formatWithWeekday } from "@/lib/dates";
import { formatMinutes, legBetween } from "@/lib/itinerary";
import type { City, Place, PlaceCategory, TravelWindow, Trip, TripStop } from "@/lib/model";
import { clock, clockText, describeDay, parseHours } from "@/lib/openingHours";
import type { Point } from "@/lib/route";
import { DayBoard, type BoardColumn } from "./DayBoard";
import { HourByHour, fillable } from "./HourByHour";
import { CityMap, type MapLeg, type MapPin } from "./map/CityMap";
import { CATEGORY_LABEL, Glyph, dayAccent } from "./map/glyphs";
import { Menu } from "./Menu";
import { StepNext } from "./TripBooking";
import { useTripPlan, type TripPlan } from "./useTripPlan";
import "./plan.css";

const FILTERS: { id: string; label: string; cats: PlaceCategory[] }[] = [
  { id: "all", label: "All", cats: [] },
  { id: "picked", label: "Your picks", cats: [] },
  { id: "see", label: "Sights", cats: ["sight", "museum"] },
  { id: "out", label: "Parks & views", cats: ["park", "view"] },
  { id: "eat", label: "Food & coffee", cats: ["food", "market", "cafe"] },
  { id: "night", label: "Nights out", cats: ["night"] },
];

const Plus = () => (
  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
    <path d="M8 3v10M3 8h10" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
  </svg>
);
const Tick = () => (
  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
    <path d="m3.5 8.5 3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

function PlaceCard({
  place,
  stop,
  picked,
  days,
  start,
  onPick,
  onRemove,
  onDay,
  onClose,
}: {
  place: Place;
  stop: TripStop | undefined;
  picked: boolean;
  days: number;
  start: string;
  onPick: () => void;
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
            {place.custom ? "Your place" : CATEGORY_LABEL[place.category]}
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
          Open {describeDay(hours, start).toLowerCase()} on day 1. <span className="plan-raw">{clockText(place.hours ?? "")}</span>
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
          ) : picked ? (
            <>
              <span className="plan-picked">
                <Tick /> Picked
              </span>
              <button type="button" className="btn btn-quiet btn-small" onClick={onRemove}>
                Remove
              </button>
            </>
          ) : (
            <button type="button" className="btn btn-primary btn-small" onClick={onPick}>
              <Plus /> Pick it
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
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="A bookshop, a friend's café…" maxLength={60} />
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
          Add to my picks
        </button>
        <button type="button" className="btn btn-quiet btn-small" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function pinsFor(plan: TripPlan, places: Place[], focusDay: number | null): MapPin[] {
  return places.map((p) => {
    const s = plan.stopOf.get(p.id);
    return {
      id: p.id,
      lat: p.lat,
      lon: p.lon,
      name: p.name,
      category: p.category,
      day: s?.day,
      order: s?.order,
      custom: p.custom,
      picked: plan.chosen.has(p.id),
      dim: focusDay != null && s ? s.day !== focusDay : false,
    };
  });
}

/** Step 2: pick what you want to do, off the map or the list, or add your own place. */
function PickPlaces({ plan, city, w, onNext }: { plan: TripPlan; city: City; w: TravelWindow; onNext: () => void }) {
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [dropping, setDropping] = useState(false);
  const [dropAt, setDropAt] = useState<{ lat: number; lon: number } | null>(null);
  const { places, placesState, chosen, byId } = plan;

  const f = FILTERS.find((x) => x.id === filter)!;
  const q = query.trim().toLowerCase();
  const shows = (p: Place) => (filter === "picked" ? chosen.has(p.id) : f.cats.length === 0 || f.cats.includes(p.category));
  const listed = places
    .filter(isVisit)
    .filter(shows)
    .filter((p) => !q || p.name.toLowerCase().includes(q) || p.why?.toLowerCase().includes(q))
    .sort(byPriority);
  const pins = pinsFor(
    plan,
    places.filter((p) => isVisit(p) && (chosen.has(p.id) || shows(p))),
    null,
  );
  const sel = selected ? byId.get(selected) : undefined;
  const chosenList = [...chosen].map((id) => byId.get(id)!).filter(Boolean);

  return (
    <section className="plan sheet" aria-labelledby="pick-title">
      <header className="plan-head">
        <div>
          <h2 id="pick-title" className="panel-title">
            What do you want to see?
          </h2>
          <p className="panel-note">
            {places.length === 0 && placesState.status !== "loading"
              ? `${city.name}'s places are not on the map yet. Add your own: tap Add your own place, then the map.`
              : "Most popular first. Tap + in the list or a place on the map; Abroad! works out the days next."}
          </p>
        </div>
        <div className="plan-actions">
          <button
            type="button"
            className="btn btn-quiet btn-small"
            aria-pressed={dropping}
            onClick={() => {
              setDropping((d) => !d);
              setDropAt(null);
            }}
          >
            {dropping ? "Cancel" : "Add your own place"}
          </button>
          <button type="button" className="btn btn-primary btn-small" onClick={onNext} disabled={placesState.status === "loading"}>
            {chosen.size ? `Build my itinerary with ${chosen.size}` : "Suggest an itinerary"}
          </button>
        </div>
      </header>

      {chosenList.length > 0 && (
        <div className="pick-tray" aria-label="Your picks">
          <strong>{chosenList.length} picked</strong>
          <ul>
            {chosenList.map((p) => (
              <li key={p.id}>
                <button type="button" className="pick-chip" onClick={() => setSelected(p.id)}>
                  {p.name}
                </button>
                <button type="button" className="pick-chip-x" onClick={() => plan.remove(p.id)} aria-label={`Remove ${p.name} from your picks`}>
                  <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
                    <path d="m4 4 8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
                  </svg>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="plan-work pick-work">
        <div className="plan-mapwrap">
          <CityMap
            className="plan-map"
            center={{ lat: city.lat, lon: city.lon }}
            pins={pins}
            legs={[]}
            base={plan.base}
            selectedId={selected}
            onSelect={(id) => setSelected(id)}
            dropping={dropping}
            onDrop={(at) => setDropAt(at)}
            focusDay={null}
            fitKey={`${city.id}:${placesState.status}:pick`}
            label={`Map of ${city.name} with ${chosen.size} picked places`}
          />
          {dropping && !dropAt && <p className="plan-hint">Tap the map where the place is.</p>}
          {dropAt && (
            <DropForm
              onAdd={(name, minutes) => {
                const place = plan.addOwnPlace(dropAt, name, minutes);
                setDropAt(null);
                setDropping(false);
                setSelected(place.id);
              }}
              onCancel={() => setDropAt(null)}
            />
          )}
          {!dropAt && sel && (
            <PlaceCard
              place={sel}
              stop={plan.stopOf.get(sel.id)}
              picked={chosen.has(sel.id)}
              days={plan.days}
              start={w.start}
              onPick={() => plan.pick(sel.id)}
              onRemove={() => plan.remove(sel.id)}
              onDay={(d) => plan.moveToDay(sel.id, d)}
              onClose={() => setSelected(null)}
            />
          )}
        </div>

        <aside className="plan-list" aria-label={`Places in ${city.name}`}>
          <label className="field plan-search">
            <span className="sr-only">Find a place</span>
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a place" autoComplete="off" />
          </label>
          <div className="chips plan-filters" role="radiogroup" aria-label="Kind of place">
            {FILTERS.map((x) => (
              <button key={x.id} type="button" role="radio" className="chip" aria-checked={filter === x.id} onClick={() => setFilter(x.id)}>
                {x.label}
                {x.id === "picked" && chosen.size > 0 ? ` ${chosen.size}` : ""}
              </button>
            ))}
          </div>
          {placesState.status === "loading" ? (
            <p className="panel-note">Loading places…</p>
          ) : places.length === 0 ? (
            <p className="empty">
              No places on the map for {city.name} yet. Add your own, or read the{" "}
              <Link className="text-link" href={`/city?id=${city.id}`}>
                guide
              </Link>
              .
            </p>
          ) : (
            <ul className="plan-places">
              {listed.map((p) => {
                const s = plan.stopOf.get(p.id);
                const on = chosen.has(p.id);
                return (
                  <li key={p.id} data-selected={p.id === selected || undefined} data-picked={on || undefined}>
                    <button type="button" className="plan-place" onClick={() => setSelected(p.id)} aria-label={`${p.name}: show on the map`}>
                      <span className="plan-glyph" data-cat={p.category} data-accent={s ? dayAccent(s.day) : undefined}>
                        {s ? <b>{s.order + 1}</b> : <Glyph category={p.category} />}
                      </span>
                      <span className="plan-place-text">
                        <strong>{p.name}</strong>
                        <span>{s ? `Day ${s.day}` : on ? "Picked" : (p.why ?? CATEGORY_LABEL[p.category])}</span>
                      </span>
                    </button>
                    {on ? (
                      <button type="button" className="icon-btn plan-on" onClick={() => plan.remove(p.id)} aria-label={`Remove ${p.name} from your picks`} aria-pressed="true">
                        <Tick />
                      </button>
                    ) : (
                      <button type="button" className="icon-btn plan-add" onClick={() => plan.pick(p.id)} aria-label={`Pick ${p.name}`}>
                        <Plus />
                      </button>
                    )}
                  </li>
                );
              })}
              {listed.length === 0 && <li className="panel-note">{filter === "picked" ? "Nothing picked yet." : "Nothing matches."}</li>}
            </ul>
          )}
          {placesState.source === "osm" && <p className="panel-note plan-credit">Places located with OpenStreetMap and Wikidata. Times on site are typical, not fixed.</p>}
        </aside>
      </div>
      {/* Phones: the way on stays in reach while you scroll the list. */}
      {chosen.size > 0 && (
        <div className="pick-next">
          <span>
            <strong className="mono">{chosen.size}</strong> picked
          </span>
          <button type="button" className="btn btn-primary btn-small" onClick={onNext} disabled={placesState.status === "loading"}>
            Build my itinerary
          </button>
        </div>
      )}
    </section>
  );
}

/** Step 3: put the picks on days, by hand or by Plan it for me, and move anything anywhere. */
function BuildDays({ plan, city, w, trip, onPickMore, onDone }: { plan: TripPlan; city: City; w: TravelWindow; trip: Trip; onPickMore: () => void; onDone: () => void }) {
  const [focusDay, setFocusDay] = useState<number | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const { schedule, problems, stops, picks, byId, days } = plan;

  // Times and problems for each card, from the schedule.
  const timeOf = new Map<string, { time: string; problem?: string }>();
  for (const d of schedule) for (const b of d.blocks) if (b.kind === "visit") timeOf.set(b.place.id, { time: clock(b.start), problem: b.problem ? "true" : undefined });

  const columns: BoardColumn[] = [
    {
      slot: "picks",
      title: "To place",
      sub: picks.length ? "Drag onto a day" : stops.length ? "All placed" : "Nothing picked yet",
      cards: picks.map((id) => ({ id, place: byId.get(id)! })),
      empty: stops.length ? undefined : "Tap Suggest a plan above, or pick places first.",
    },
    ...schedule.map((d): BoardColumn => {
      const run = stops.filter((s) => s.day === d.day).sort((a, b) => a.order - b.order);
      const visits = d.blocks.filter((b) => b.kind === "visit");
      const span = visits.length ? `${clock(visits[0].start)}–${clock(visits[visits.length - 1].end)}` : "Free";
      return {
        slot: d.day,
        title: `Day ${d.day}`,
        sub: `${formatWithWeekday(d.date)}${d.dayTrip ? "" : `, ${span}`}`,
        accent: dayAccent(d.day),
        flags: problems.filter((p) => p.day === d.day).length,
        onOpen: () => setFocusDay(d.day),
        locked: d.dayTrip ? `Day trip to ${d.dayTrip.name}. Change it in the day's hours.` : undefined,
        cards: run.map((s) => ({ id: s.placeId, place: byId.get(s.placeId)!, time: timeOf.get(s.placeId)?.time, fixed: Boolean(s.at), problem: timeOf.get(s.placeId)?.problem })),
      };
    }),
  ];

  const pins = pinsFor(
    plan,
    plan.places.filter((p) => plan.stopOf.has(p.id)),
    focusDay,
  );
  const legs: MapLeg[] = [];
  for (let d = 1; d <= days; d++) {
    let prev: Point = plan.basePoint;
    for (const s of stops.filter((x) => x.day === d).sort((a, b) => a.order - b.order)) {
      const p = byId.get(s.placeId)!;
      legs.push({ day: d, from: [prev.lon, prev.lat], to: [p.lon, p.lat], mode: legBetween(prev, p).mode });
      prev = p;
    }
  }
  const sel = selected ? byId.get(selected) : undefined;
  const walk = schedule.reduce((a, d) => a + d.walkKm, 0);
  const nothing = stops.length === 0 && picks.length === 0;

  return (
    <section className="plan sheet" aria-labelledby="plan-title">
      <header className="plan-head">
        <div>
          <h2 id="plan-title" className="panel-title">
            Your itinerary
          </h2>
          <p className="panel-note">
            {nothing
              ? `Pick places first, or let Abroad! suggest the best of ${city.name} for ${days} days.`
              : picks.length
                ? `${picks.length} still to place. Drag them onto a day, or tap Plan it for me.`
                : `${stops.length} ${stops.length === 1 ? "stop" : "stops"} over ${days} days, about ${walk.toFixed(1)} km on foot. Drag a card to move it.`}
          </p>
        </div>
        <div className="plan-actions">
          <button type="button" className="btn btn-primary btn-small" onClick={plan.planForMe} disabled={plan.placesState.status === "loading"}>
            {nothing ? "Suggest a plan" : picks.length ? "Plan it for me" : "Re-plan for me"}
          </button>
          <button type="button" className="btn btn-quiet btn-small" onClick={plan.fill} disabled={!fillable(schedule)} title="Adds the best-fitting place to each long gap">
            Fill free time
          </button>
          <Menu
            label="More"
            items={[
              { label: "Pick more places", hint: "Back to the map", onSelect: onPickMore },
              { label: "Add to calendar", hint: "An .ics file for Google, Apple or Outlook", onSelect: plan.downloadCalendar },
              {
                label: "Print or save as PDF",
                onSelect: () => {
                  setFocusDay(null);
                  setTimeout(() => window.print(), 50);
                },
              },
              stops.length > 0 && { label: "Clear the days", hint: "Everything goes back to your picks", onSelect: plan.clearDays },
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

      <div className="plan-work" data-view={focusDay == null ? "board" : "day"}>
        {focusDay != null && (
          <div className="plan-mapwrap">
            <CityMap
              className="plan-map"
              center={{ lat: city.lat, lon: city.lon }}
              pins={pins}
              legs={legs}
              base={plan.base}
              selectedId={selected}
              onSelect={(id) => setSelected(id)}
              focusDay={focusDay}
              fitKey={`${city.id}:${plan.placesState.status}:day`}
              label={`Map of ${city.name} with ${stops.length} planned stops`}
            />
            {sel && (
              <PlaceCard
                place={sel}
                stop={plan.stopOf.get(sel.id)}
                picked={plan.chosen.has(sel.id)}
                days={days}
                start={w.start}
                onPick={() => plan.add(sel)}
                onRemove={() => plan.remove(sel.id)}
                onDay={(d) => plan.moveToDay(sel.id, d)}
                onClose={() => setSelected(null)}
              />
            )}
          </div>
        )}

        <HourByHour
          schedule={schedule}
          problems={problems}
          trip={trip}
          days={days}
          city={city}
          focusDay={focusDay}
          onFocusDay={setFocusDay}
          onSettings={plan.save}
          onShift={plan.shift}
          onDay={(s, d) => plan.moveToDay(s.placeId, d)}
          onTime={plan.setTime}
          onRemove={(s) => plan.remove(s.placeId)}
          onSelect={(id) => setSelected(id)}
          hasTransfer={Boolean(plan.transfer)}
          onAddAt={plan.addAt}
          onFill={plan.fill}
          onSwap={plan.swap}
          onDayTrip={plan.setDayTrip}
          dayTripOptions={plan.dayTripOptions}
          onCalendar={plan.downloadCalendar}
          rainDays={plan.rainDays}
          board={
            <DayBoard
              columns={columns}
              label={`Your ${days} days in ${city.name}`}
              onMove={plan.placeAt}
              onRemove={plan.remove}
              onSelect={(id) => {
                const day = plan.stopOf.get(id)?.day;
                if (day) setFocusDay(day);
                setSelected(id);
              }}
            />
          }
        />
      </div>
      {stops.length > 0 && <StepNext note="" label="Next: before you go" onNext={onDone} />}
    </section>
  );
}

export type PlanStep = "pick" | "days";

export function TripPlanner({
  city,
  w,
  trip,
  step,
  onStep,
  onDone,
}: {
  city: City;
  w: TravelWindow;
  trip: Trip;
  step: PlanStep;
  onStep: (s: PlanStep) => void;
  onDone: () => void;
}) {
  const plan = useTripPlan(city, w, trip);
  return step === "pick" ? (
    <PickPlaces
      plan={plan}
      city={city}
      w={w}
      onNext={() => {
        // Work out the days straight away; anything already on a day stays put.
        if (plan.picks.length > 0 || plan.stops.length === 0) plan.planForMe();
        onStep("days");
      }}
    />
  ) : (
    <BuildDays plan={plan} city={city} w={w} trip={trip} onPickMore={() => onStep("pick")} onDone={onDone} />
  );
}
