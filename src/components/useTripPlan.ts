"use client";

/**
 * Everything a trip's days are made of, in one place: the city's places and
 * yours, what you picked, what is on which day, and the hour-by-hour schedule
 * that follows. The planner edits it; the trip pass reads it.
 */
import { useMemo } from "react";
import { useGuide } from "@/kb/useGuide";
import { byPriority, useCityPlaces } from "@/kb/usePlaces";
import { normalizeStops } from "@/lib/itinerary";
import { itineraryToIcs } from "@/lib/ics";
import type { City, DayTrip, Place, PlaceCategory, TravelWindow, Trip, TripStop } from "@/lib/model";
import { insertStop, planDays, tidyDay, type Point } from "@/lib/route";
import { buildSchedule, fillGaps, problemsOf, type Base, type ScheduleInput } from "@/lib/schedule";
import { useSemester } from "@/lib/store";
import { windowDays } from "@/lib/windows";

/** Suggested plans skip cafés, bars and restaurants; meals are planned around the sights. */
export const AUTO_CATEGORIES: PlaceCategory[] = ["sight", "museum", "park", "view", "market"];

const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Date.now()));

/** Where a card goes on the board: a day, or back to the picks. */
export type Slot = number | "picks";

export function useTripPlan(city: City, w: TravelWindow, trip: Trip) {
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
  const picks = useMemo(() => (trip.picks ?? []).filter((id) => byId.has(id) && !stopOf.has(id)), [trip.picks, byId, stopOf]);
  /** Picked in any way: on a day or waiting for one. */
  const chosen = useMemo(() => new Set([...picks, ...stops.map((s) => s.placeId)]), [picks, stops]);

  const baseArea = trip.baseId ? byId.get(trip.baseId) : undefined;
  const baseName = trip.stay?.name ?? baseArea?.name ?? `central ${city.name}`;
  const base: Base = baseArea ? { lat: baseArea.lat, lon: baseArea.lon, name: baseName } : { lat: city.lat, lon: city.lon, name: baseName };
  const basePoint: Point = base;

  const record = guide.status === "ready" ? guide.data.record : null;
  const transferRow = record?.airport_to_center.find((t) => t.minutes !== null) ?? null;
  const transfer = transferRow
    ? { minutes: transferRow.minutes!, label: `${transferRow.mode[0].toUpperCase()}${transferRow.mode.slice(1)} from ${transferRow.from_iata}: ${transferRow.route}` }
    : null;
  const nightArea = places.find((p) => p.from === "nightlife_areas") ?? places.find((p) => p.category === "night") ?? null;

  const dayTrips = useMemo(() => (trip.dayTrips ?? []).filter((t) => t.day > 1 && t.day < days), [trip.dayTrips, days]);
  const skipDays = dayTrips.map((t) => t.day);
  // Your flight times plan day 1 and the last day, unless you set them by hand.
  const arrive = trip.arrive ?? trip.flight?.out.arrives;
  const leave = trip.leave ?? trip.flight?.back?.departs;
  const usualPace = useSemester((st) => st.prefs.pace);
  const input: ScheduleInput = useMemo(
    () => ({ start: w.start, days, stops, places, base, arrive, leave, transfer, pace: trip.pace ?? usualPace, evenings: trip.evenings, nightArea, tz: city.tz, dayTrips }),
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
      arrive,
      leave,
      transfer?.minutes,
      transfer?.label,
      trip.pace,
      usualPace,
      trip.evenings,
      nightArea,
      city.tz,
      dayTrips,
    ],
  );
  const schedule = useMemo(() => buildSchedule(input), [input]);
  const problems = problemsOf(schedule);
  const dayTripOptions: Omit<DayTrip, "day">[] = (record?.day_trips ?? []).map((t) => ({ name: t.name, minutes: t.minutes, mode: t.mode, why: t.why }));

  const save = (patch: Parameters<typeof updateTrip>[1]) => updateTrip(w.id, patch);
  const saveStops = (next: TripStop[], nextPicks: string[] = picks) => save({ stops: normalizeStops(next), picks: nextPicks });

  /** Adds a place to your picks, not to a day. */
  const pick = (id: string) => !chosen.has(id) && save({ picks: [...picks, id] });
  /** Takes a place off the trip entirely: off its day, out of your picks, and gone if you made it. */
  const remove = (id: string) => {
    const patch: Parameters<typeof updateTrip>[1] = { stops: normalizeStops(stops.filter((s) => s.placeId !== id)), picks: picks.filter((p) => p !== id) };
    if (byId.get(id)?.custom) patch.customPlaces = custom.filter((c) => c.id !== id);
    save(patch);
  };
  /** Puts a place on the day that passes closest. */
  const add = (place: Place) =>
    saveStops(
      insertStop(stops, place, byId, days, basePoint, skipDays),
      picks.filter((p) => p !== place.id),
    );
  const addAt = (place: Place, day: number, order: number) =>
    saveStops(
      [...stops.filter((s) => s.placeId !== place.id), { day, order, placeId: place.id }],
      picks.filter((p) => p !== place.id),
    );

  /**
   * Moves a card to a slot at a position, exactly where you put it. Your order
   * is kept; a booked time stays only if the card stays on its day.
   */
  const placeAt = (id: string, slot: Slot, index: number) => {
    const was = stopOf.get(id);
    const restStops = stops.filter((s) => s.placeId !== id);
    const restPicks = picks.filter((p) => p !== id);
    if (slot === "picks") {
      restPicks.splice(Math.min(index, restPicks.length), 0, id);
      return saveStops(restStops, restPicks);
    }
    const day = restStops.filter((s) => s.day === slot).sort((a, b) => a.order - b.order);
    const keep = was && was.day === slot ? { at: was.at, minutes: was.minutes } : { minutes: was?.minutes };
    day.splice(Math.min(index, day.length), 0, { day: slot, order: 0, placeId: id, ...keep });
    saveStops([...restStops.filter((s) => s.day !== slot), ...day.map((s, i) => ({ ...s, order: i }))], restPicks);
  };

  const moveToDay = (id: string, day: number) => {
    const from = stopOf.get(id)?.day;
    let next = stops.map((s) => (s.placeId === id ? { ...s, day, order: 999 } : s));
    next = tidyDay(next, day, byId, basePoint);
    if (from && from !== day) next = tidyDay(next, from, byId, basePoint);
    saveStops(next);
  };
  const shift = (stop: TripStop, direction: -1 | 1) => {
    const sameDay = stops.filter((s) => s.day === stop.day).sort((a, b) => a.order - b.order);
    const other = sameDay[sameDay.findIndex((s) => s.placeId === stop.placeId) + direction];
    if (!other) return;
    saveStops(stops.map((s) => (s.placeId === stop.placeId ? { ...s, order: other.order } : s.placeId === other.placeId ? { ...s, order: stop.order } : s)));
  };
  const setTime = (stop: TripStop, at: string | undefined) => saveStops(stops.map((s) => (s.placeId === stop.placeId ? { ...s, at } : s)));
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

  /**
   * Plans the days for you. Everything you picked gets a day and a short loop
   * from where you sleep; booked times stay. With nothing picked, it suggests
   * the best of the city that fits your days.
   */
  const planForMe = () => {
    const pool = [...stops.map((s) => s.placeId), ...picks].map((id) => byId.get(id)).filter((p): p is Place => Boolean(p));
    if (pool.length) {
      // With picks still to place, what you already put on a day stays there and only the picks move in.
      // With nothing left to place, it is a fresh plan; booked times still hold.
      const keep = new Map(stops.filter((s) => picks.length > 0 || s.at).map((s) => [s.placeId, s]));
      let next: TripStop[] = planDays(pool, days, { base: basePoint, start: w.start, skipDays }).map((s): TripStop => {
        const k = keep.get(s.placeId);
        return k ? { ...k } : { ...s, minutes: stopOf.get(s.placeId)?.minutes };
      });
      const touched = new Set(next.filter((s) => !keep.has(s.placeId)).map((s) => s.day));
      for (let d = 1; d <= days; d++) if (touched.has(d)) next = tidyDay(next, d, byId, basePoint);
      return saveStops(next, []);
    }
    const best = places.filter((p) => AUTO_CATEGORIES.includes(p.category)).sort(byPriority);
    saveStops(planDays(best, days, { base: basePoint, start: w.start, fitOnly: true, skipDays }), []);
  };

  /** Takes everything off the days and back to your picks, to start the days again. */
  const clearDays = () =>
    saveStops(
      [],
      [
        ...stops
          .slice()
          .sort((a, b) => a.day - b.day || a.order - b.order)
          .map((s) => s.placeId),
        ...picks,
      ],
    );

  /** A place you add yourself. It goes into your picks. */
  const addOwnPlace = (at: { lat: number; lon: number }, name: string, minutes: number) => {
    const lat = Number(at.lat.toFixed(5));
    const lon = Number(at.lon.toFixed(5));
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
    save({ customPlaces: [...custom, place], picks: [...picks, place.id] });
    return place;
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

  return {
    days,
    placesState,
    places,
    byId,
    areas,
    stops,
    stopOf,
    picks,
    chosen,
    base,
    basePoint,
    record,
    transfer,
    input,
    schedule,
    problems,
    dayTripOptions,
    rainDays: city.rainDays?.[Number(w.start.slice(5, 7)) - 1],
    save,
    pick,
    remove,
    add,
    addAt,
    placeAt,
    moveToDay,
    shift,
    setTime,
    fill,
    swap,
    setDayTrip,
    planForMe,
    clearDays,
    addOwnPlace,
    downloadCalendar,
  };
}

export type TripPlan = ReturnType<typeof useTripPlan>;
