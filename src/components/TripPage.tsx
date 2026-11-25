"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useReducedMotion } from "motion/react";
import { CITIES, CITY_LIST } from "@/data/cities";
import { hasSeededLodging, lodgingFor, placesFor, wikivoyageLink } from "@/data/places";
import { RATES, money, ratesDate } from "@/data/rates";
import { convert, overSafeSpend } from "@/lib/budget";
import { addDays, formatRange, formatShort, formatWithWeekday, WEEKDAYS_SHORT, weekday } from "@/lib/dates";
import { flightLinks, stayLinks } from "@/lib/deeplinks";
import { isFar } from "@/lib/draftPlan";
import { friendsIn } from "@/lib/friends";
import { autoItinerary, dayPlans, formatMinutes, normalizeStops } from "@/lib/itinerary";
import type { City, Place, TravelWindow, Trip, TripStatus, TripStop } from "@/lib/model";
import { fitScore } from "@/lib/optimizer/score";
import type { PlanContext } from "@/lib/plan";
import { useSemester } from "@/lib/store";
import { useTheme } from "@/lib/theme";
import { windowDays } from "@/lib/windows";
import { CitySticker } from "./CitySticker";
import { Globe } from "./Globe";
import { ItineraryMap } from "./ItineraryMap";
import { buildGlobe } from "./globeData";
import { STATUS_LABEL } from "./StatusGlyph";
import { navFrom } from "./nav";
import { TopBar } from "./TopBar";
import { useAppReady } from "./useAppReady";
import { usePlan } from "./usePlan";
import "./app.css";
import "./ui.css";
import "./onboarding.css";
import "./schedule.css";
import "./trip.css";

const LINKS = navFrom("/trip");
const STATUSES: TripStatus[] = ["idea", "planned", "booked", "done"];
const CATEGORY: Record<Place["category"], string> = {
  sight: "Sight",
  museum: "Museum",
  food: "Food",
  park: "Park",
  view: "View",
  market: "Market",
};
const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };

const fetchedLabel = (iso: string) =>
  new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(iso));

/** The trip as a boarding pass. When the trip is done the stub tears off and shows the city's sticker. */
function Ticket({ home, city, w, trip, fare, fetched }: { home: City; city: City; w: TravelWindow; trip: Trip; fare: number | null; fetched: string | null }) {
  const done = trip.status === "done";

  return (
    <section className="ticket" data-done={done || undefined} aria-label={`Trip to ${city.name}`}>
      <div className="ticket-main">
        <div className="ticket-route">
          <div>
            <div className="ticket-code mono">{home.code}</div>
            <div className="ticket-city">{home.name}</div>
          </div>
          <svg className="ticket-arc" viewBox="0 0 64 24" aria-hidden="true">
            <path d="M3 20C16 2 48 2 61 20" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeDasharray="0.1 6" />
            <circle cx="3" cy="20" r="3" fill="currentColor" />
            <circle cx="61" cy="20" r="3" fill="currentColor" />
          </svg>
          <div className="ticket-to">
            <div className="ticket-code mono">{city.code}</div>
            <div className="ticket-city">{city.name}</div>
          </div>
        </div>
        <dl className="ticket-facts">
          <div>
            <dt>Dates</dt>
            <dd className="mono">{formatRange(w.start, w.end)}</dd>
          </div>
          <div>
            <dt>Length</dt>
            <dd className="mono">{windowDays(w)} days</dd>
          </div>
          <div>
            <dt>Status</dt>
            <dd>{STATUS_LABEL[trip.status]}</dd>
          </div>
        </dl>
      </div>
      <div className="ticket-stub">
        {done ? (
          <CitySticker city={city} size={240} />
        ) : (
          <>
            <div className="ticket-fare mono">{fare !== null ? `€${fare}` : "No fare"}</div>
            <div className="ticket-seen">{fetched ? `Seen recently, fetched ${fetched}` : "Not in the fare cache yet"}</div>
          </>
        )}
      </div>
    </section>
  );
}

/** Choose where to go for this window. The globe glows brighter over cheaper cities. */
function DestinationPicker({ ctx, w, currentId, onPick }: { ctx: PlanContext; w: TravelWindow; currentId: string | null; onPick: (cityId: string) => void }) {
  const theme = useTheme((s) => s.theme);
  const reducedMotion = useReducedMotion() ?? false;
  const wishlist = useSemester((s) => s.wishlist);
  const trips = useSemester((s) => s.trips);
  const days = windowDays(w);
  // Cities already planned, booked or done in another window keep that window.
  const taken = useMemo(
    () => new Set(trips.filter((t) => t.status !== "idea" && t.windowId !== w.id).map((t) => t.cityId)),
    [trips, w.id],
  );

  const options = useMemo(() => {
    const rank = new Map(wishlist.map((x) => [x.cityId, x.rank]));
    return CITY_LIST.filter((c) => c.id !== ctx.home.id)
      .map((c) => ({
        city: c,
        fare: ctx.fareFor(c, w),
        high: ctx.highFor(c, w),
        fits: fitScore(days, isFar(ctx.home, c), c.minStay) !== null,
        rank: rank.get(c.id) ?? null,
        taken: taken.has(c.id),
      }))
      .sort((a, b) => Number(b.fits && !b.taken) - Number(a.fits && !a.taken) || (a.fare ?? 9999) - (b.fare ?? 9999));
  }, [ctx, w, wishlist, days, taken]);
  // The catalog is long: lead with your wishlist and the cheapest fits, the rest on request.
  const [showAll, setShowAll] = useState(false);
  const shortlist = useMemo(() => {
    const cheapest = new Set(options.filter((o) => o.fits && !o.taken).slice(0, 16).map((o) => o.city.id));
    return options.filter((o) => o.rank !== null || cheapest.has(o.city.id) || o.city.id === currentId);
  }, [options, currentId]);
  const listed = showAll ? options : shortlist;

  const globe = useMemo(
    () =>
      buildGlobe({
        home: ctx.home,
        showCandidates: true,
        selectedCityId: currentId,
        fareOf: (c) => (taken.has(c.id) ? null : ctx.fareFor(c, w)),
      }),
    [ctx, w, currentId, taken],
  );
  const fits = (id: string) => {
    const o = options.find((x) => x.city.id === id);
    return Boolean(o && o.fits && !o.taken);
  };

  return (
    <div className="picker">
      <div className="picker-globe">
        <Globe
          theme={theme}
          arcs={globe.arcs}
          pins={globe.pins}
          labels={globe.labels}
          insets={NO_INSETS}
          overview={globe.overview}
          focus={null}
          reducedMotion={reducedMotion}
          onSelect={(id) => {
            if (id !== ctx.home.id && fits(id)) onPick(id);
          }}
        />
      </div>
      <p className="picker-key">
        <i /> Brighter is cheaper for {formatRange(w.start, w.end)}. Tap a city, or pick from the list.
      </p>
      <ul className="rows picker-list">
        {listed.map((o) => (
          <li key={o.city.id}>
            <button
              type="button"
              className="row row-button"
              disabled={!o.fits || o.taken}
              aria-pressed={o.city.id === currentId}
              onClick={() => onPick(o.city.id)}
            >
              <div className="row-main">
                <div className="row-title">
                  {o.city.name}
                  {o.rank !== null && <span className="tag">Wishlist {o.rank}</span>}
                </div>
                <div className="row-sub">
                  {o.taken ? "Already on your plan" : o.fits ? `${o.city.country}, high of ${o.high}°C` : `Too far for ${days} days`}
                </div>
              </div>
              <span className="mono row-price">{o.fare !== null ? `€${o.fare}` : "No fare"}</span>
            </button>
          </li>
        ))}
      </ul>
      {options.length > shortlist.length && (
        <button type="button" className="btn btn-quiet btn-small picker-more" onClick={() => setShowAll((v) => !v)} aria-expanded={showAll}>
          {showAll ? "Show fewer" : `Show all ${options.length} cities`}
        </button>
      )}
    </div>
  );
}

function Flights({ ctx, city, w }: { ctx: PlanContext; city: City; w: TravelWindow }) {
  const days = ctx.fares.calendar(ctx.home.code, city.code, addDays(w.start, -3), addDays(w.start, 3));
  const priced = days.filter((d) => d.quote);
  const max = Math.max(1, ...priced.map((d) => d.quote!.price));
  const lowest = priced.length ? priced.reduce((a, b) => (b.quote!.price < a.quote!.price ? b : a)) : null;
  const mine = days.find((d) => d.date === w.start)?.quote ?? null;
  // Only a day either side of your window is a realistic swap; further out you would miss class.
  const near = priced.filter((d) => d.date === addDays(w.start, -1) || d.date === addDays(w.start, 1));
  const better = mine && near.length ? near.reduce((a, b) => (b.quote!.price < a.quote!.price ? b : a)) : null;
  const saving = better && mine ? mine.price - better.quote!.price : 0;
  const fetched = priced[0] ? fetchedLabel(priced[0].quote!.fetchedAt) : null;

  return (
    <section className="sheet panel" aria-labelledby="flights-title">
      <h2 id="flights-title" className="panel-title">
        Flights
      </h2>
      {priced.length === 0 ? (
        <p className="empty">No fares cached for this route yet. The links below search live.</p>
      ) : (
        <>
          <ol className="fare-cal" aria-label="Cheapest fare by departure day">
            {days.map((d) => {
              const isMine = d.date === w.start;
              const isLowest = lowest?.date === d.date;
              return (
                <li key={d.date} data-mine={isMine || undefined} data-lowest={isLowest || undefined}>
                  <span className="fare-flag">{isLowest ? "Lowest" : isMine ? "Yours" : ""}</span>
                  <span className="fare-bar" style={{ height: d.quote ? `${Math.max(12, (d.quote.price / max) * 100)}%` : "0%" }} />
                  <span className="fare-price mono">{d.quote ? `€${d.quote.price}` : "–"}</span>
                  <span className="fare-day">
                    {WEEKDAYS_SHORT[weekday(d.date)]}
                    <span className="mono">{formatShort(d.date).split(" ")[1]}</span>
                  </span>
                </li>
              );
            })}
          </ol>
          <p className="panel-note">
            {saving > 0 && better
              ? `Leaving ${formatWithWeekday(better.date)} instead would save €${saving}. `
              : mine
                ? "A day earlier or later would not be cheaper. "
                : ""}
            Round-trip fares seen recently, fetched {fetched}. Sample data.
          </p>
        </>
      )}
      <div className="link-row">
        {flightLinks(ctx.home, city, w.start, w.end).map((l) => (
          <a key={l.site} className="btn btn-quiet btn-small" href={l.url} target="_blank" rel="noopener noreferrer">
            {l.site}
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        ))}
      </div>
    </section>
  );
}

function Stay({ city, w, trip }: { city: City; w: TravelWindow; trip: Trip }) {
  const updateTrip = useSemester((s) => s.updateTrip);
  const bands = lodgingFor(city);
  const nights = Math.max(1, windowDays(w) - 1);
  const chosen = bands.find((b) => b.id === trip.lodgingId)?.id ?? null;

  return (
    <section className="sheet panel" aria-labelledby="stay-title">
      <h2 id="stay-title" className="panel-title">
        Where to stay
      </h2>
      <div className="rows" role="radiogroup" aria-labelledby="stay-title">
        {bands.map((b) => (
          <button
            key={b.id}
            type="button"
            role="radio"
            className="row row-button"
            aria-checked={chosen === b.id}
            onClick={() => updateTrip(w.id, { lodgingId: chosen === b.id ? undefined : b.id })}
          >
            <span className="radio-dot" aria-hidden="true" />
            <div className="row-main">
              <div className="row-title">{b.name}</div>
              <div className="row-sub">{b.note}</div>
            </div>
            <div className="band-prices mono">
              <span>€{b.hostel} bed</span>
              <span>€{b.privateRoom} room</span>
            </div>
          </button>
        ))}
      </div>
      <p className="panel-note">
        Typical prices per night{hasSeededLodging(city) ? "" : " for a city at this price level"}, not live quotes. {nights} {nights === 1 ? "night" : "nights"} for this trip.
      </p>
      <div className="link-row">
        {stayLinks(city, w.start, w.end).map((l) => (
          <a key={l.site} className="btn btn-quiet btn-small" href={l.url} target="_blank" rel="noopener noreferrer">
            {l.site}
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        ))}
      </div>
    </section>
  );
}

function Itinerary({ city, w, trip }: { city: City; w: TravelWindow; trip: Trip }) {
  const updateTrip = useSemester((s) => s.updateTrip);
  const places = useMemo(() => placesFor(city), [city]);
  const days = windowDays(w);
  const stops = useMemo(() => trip.stops ?? [], [trip.stops]);
  const plans = useMemo(() => dayPlans(stops, places, days), [stops, places, days]);
  const planned = new Set(stops.map((s) => s.placeId));
  const unplanned = places.filter((p) => !planned.has(p.id));

  const save = (next: TripStop[]) => updateTrip(w.id, { stops: normalizeStops(next) });

  /** Moves a stop up or down. At the edge of a day it hops to the day before or after. */
  const shift = (stop: TripStop, direction: -1 | 1) => {
    const sameDay = stops.filter((s) => s.day === stop.day).sort((a, b) => a.order - b.order);
    const i = sameDay.findIndex((s) => s.placeId === stop.placeId);
    const neighbour = sameDay[i + direction];
    if (neighbour) {
      save(stops.map((s) => (s === stop ? { ...s, order: neighbour.order } : s === neighbour ? { ...s, order: stop.order } : s)));
      return;
    }
    const day = stop.day + direction;
    if (day < 1 || day > days) return;
    save(stops.map((s) => (s === stop ? { ...s, day, order: direction === 1 ? -1 : 999 } : s)));
  };

  const add = (place: Place) => {
    // Onto the day with the most room.
    const lightest = [...plans].sort((a, b) => a.minutes - b.minutes)[0];
    save([...stops, { day: lightest.day, order: 999, placeId: place.id }]);
  };

  return (
    <section className="sheet panel" aria-labelledby="days-title">
      <div className="panel-head">
        <h2 id="days-title" className="panel-title">
          Day by day
        </h2>
        {places.length > 0 && (
          <button type="button" className="btn btn-quiet btn-small" onClick={() => save(autoItinerary(places, days))}>
            {stops.length ? "Start over" : "Plan my days"}
          </button>
        )}
      </div>

      {city.kb && (
        <p className="panel-note">
          Sights, transport, prices and rules are in the{" "}
          <Link className="text-link" href={`/city?id=${city.id}`}>
            {city.name} guide
          </Link>
          .
        </p>
      )}
      {places.length === 0 ? (
        <p className="empty">
          No places seeded for {city.name} yet.{" "}
          <a className="text-link" href={wikivoyageLink(city)} target="_blank" rel="noopener noreferrer">
            Read the Wikivoyage guide
          </a>
          .
        </p>
      ) : stops.length === 0 ? (
        <p className="empty">Nothing planned yet. Press &ldquo;Plan my days&rdquo; for a first pass, or add places one at a time.</p>
      ) : (
        <>
        <ItineraryMap plans={plans} places={places} cityName={city.name} />
        <ol className="days">
          {plans.map((plan) => (
            <li key={plan.day}>
              <h3 className="day-title">
                Day {plan.day} <span className="mono">{formatWithWeekday(addDays(w.start, plan.day - 1))}</span>
                {plan.minutes > 0 && <span className="day-total">{formatMinutes(plan.minutes)}</span>}
              </h3>
              {plan.items.length === 0 ? (
                <p className="day-free">Free</p>
              ) : (
                <ol className="stops">
                  {plan.items.map(({ place, stop, leg }) => (
                    <li key={place.id}>
                      {leg && (
                        <p className="leg" data-mode={leg.mode}>
                          {formatMinutes(leg.minutes)} {leg.mode === "walk" ? "walk" : "by transit"}
                        </p>
                      )}
                      <div className="row">
                        <div className="row-main">
                          <div className="row-title">{place.name}</div>
                          <div className="row-sub">
                            {CATEGORY[place.category]}, about {formatMinutes(place.minutes)}.{" "}
                            <a className="text-link" href={place.link} target="_blank" rel="noopener noreferrer">
                              Map<span className="sr-only"> of {place.name} (opens in a new tab)</span>
                            </a>
                          </div>
                        </div>
                        <button type="button" className="icon-btn" onClick={() => shift(stop, -1)} aria-label={`Move ${place.name} earlier`}>
                          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                            <path d="M8 13V3M3.5 7.5 8 3l4.5 4.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        </button>
                        <button type="button" className="icon-btn" onClick={() => shift(stop, 1)} aria-label={`Move ${place.name} later`}>
                          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                            <path d="M8 3v10M3.5 8.5 8 13l4.5-4.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        </button>
                        <button type="button" className="icon-btn" onClick={() => save(stops.filter((s) => s !== stop))} aria-label={`Remove ${place.name}`}>
                          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                            <path d="m4 4 8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
                          </svg>
                        </button>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </li>
          ))}
        </ol>
        </>
      )}

      {unplanned.length > 0 && (
        <>
          <h3 className="day-title">Not planned yet</h3>
          <ul className="rows">
            {unplanned.map((p) => (
              <li className="row" key={p.id}>
                <div className="row-main">
                  <div className="row-title">{p.name}</div>
                  <div className="row-sub">
                    {CATEGORY[p.category]}, about {formatMinutes(p.minutes)}
                  </div>
                </div>
                <button type="button" className="btn btn-quiet btn-small" onClick={() => add(p)} aria-label={`Add ${p.name}`}>
                  Add
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {places.length > 0 && <p className="panel-note">Walking and transit times are estimates from straight-line distance, not routed directions.</p>}
    </section>
  );
}

function Cost({ ctx, city, w, trip }: { ctx: PlanContext; city: City; w: TravelWindow; trip: Trip }) {
  const updateTrip = useSemester((s) => s.updateTrip);
  const currency = useSemester((s) => s.budget.currency);
  const cost = ctx.costFor(city, w, trip.lodgingId);
  const toBudget = (eur: number) => convert(eur, "EUR", currency, RATES);
  const appEstimate = toBudget(cost.total);
  const estimate = trip.estimatedCost ?? appEstimate;
  const spent = ctx.summary.spentByWindow[w.id] ?? 0;
  const safe = ctx.hasBudget ? ctx.summary.safeSpend : null;
  const over = overSafeSpend(estimate, safe);

  return (
    <section className="sheet panel" aria-labelledby="cost-title">
      <h2 id="cost-title" className="panel-title">
        What it costs
      </h2>
      <dl className="cost">
        <div>
          <dt>Flights</dt>
          <dd className="mono">€{cost.flights}</dd>
        </div>
        <div>
          <dt>
            Stay, {cost.nights} {cost.nights === 1 ? "night" : "nights"}
          </dt>
          <dd className="mono">€{cost.stay}</dd>
        </div>
        <div>
          <dt>Food, transit and tickets</dt>
          <dd className="mono">€{cost.daily}</dd>
        </div>
        {cost.transfers > 0 && (
          <div>
            <dt>Airport transfers, both ways</dt>
            <dd className="mono">€{cost.transfers}</dd>
          </div>
        )}
        {cost.tax > 0 && (
          <div>
            <dt>Tourist tax</dt>
            <dd className="mono">€{cost.tax}</dd>
          </div>
        )}
        <div className="cost-total">
          <dt>Estimate</dt>
          <dd className="mono">
            €{cost.total} <span>about {money(appEstimate, currency)}</span>
          </dd>
        </div>
      </dl>

      <label className="field">
        <span>Your own estimate in {currency} (optional)</span>
        <input
          type="number"
          inputMode="decimal"
          min={0}
          value={trip.estimatedCost ?? ""}
          placeholder={String(Math.round(appEstimate))}
          onChange={(e) => updateTrip(w.id, { estimatedCost: e.target.value === "" ? undefined : Math.max(0, Number(e.target.value)) })}
        />
      </label>

      {!ctx.hasBudget ? (
        <p className="panel-note">
          <Link className="text-link" href="/budget">
            Set a budget
          </Link>{" "}
          to see whether this fits your safe spend per weekend.
        </p>
      ) : safe === null ? null : over > 0 ? (
        <p className="flag">
          This trip puts you {over}% over your safe spend of {money(safe, currency)} per weekend.
        </p>
      ) : (
        <p className="ok">Fits your safe spend of {money(safe, currency)} per weekend.</p>
      )}
      {spent > 0 && (
        <p className="panel-note">
          {money(spent, currency)} logged so far.{" "}
          <Link className="text-link" href="/budget">
            Open the budget
          </Link>
        </p>
      )}
      <p className="panel-note">Converted at sample rates from {fetchedLabel(ratesDate)}.</p>
    </section>
  );
}

function Planner({ ctx, w }: { ctx: PlanContext; w: TravelWindow }) {
  const trip = useSemester((s) => s.trips.find((t) => t.windowId === w.id)) ?? null;
  const setDestination = useSemester((s) => s.setDestination);
  const setTripStatus = useSemester((s) => s.setTripStatus);
  const city = trip ? (CITIES[trip.cityId] ?? null) : null;
  const [picking, setPicking] = useState(!city);
  const quote = city ? ctx.quoteFor(city, w) : null;
  const friends = useSemester((s) => s.friends);
  const presences = useSemester((s) => s.presences);
  const there = city ? friendsIn(city.id, w, friends, presences) : [];

  return (
    <main className="page">
      <TopBar clock={{ city: ctx.home.name, timeZone: ctx.home.tz }} links={LINKS} />
      <div className="page-body trip">
        <header className="page-head">
          <h1 className="sheet-title">{city ? `${city.name}, ${formatRange(w.start, w.end)}` : `Where to, ${formatRange(w.start, w.end)}?`}</h1>
          <p className="sheet-lede">
            {city ? "Flights, a place to stay and what to do. Book on the sites you know; Abroad! keeps the plan." : `You have ${windowDays(w)} days. Pick a city to plan the trip.`}
          </p>
        </header>

        {city && trip && (
          <>
            <Ticket home={ctx.home} city={city} w={w} trip={trip} fare={quote?.price ?? null} fetched={quote ? fetchedLabel(quote.fetchedAt) : null} />
            {there.length > 0 && (
              <ul className="there" aria-label={`Friends in ${city.name} then`}>
                {there.map((x) => (
                  <li className="ok" key={x.friend.id}>
                    {x.friend.name} {x.presence ? `is in ${city.name} then` : `studies in ${city.name}`}
                    {x.canHost ? ", and can host" : ""}.
                  </li>
                ))}
              </ul>
            )}
            <div className="status-row">
              <div className="chips" role="radiogroup" aria-label="Trip status">
                {STATUSES.map((s) => (
                  <button key={s} type="button" role="radio" className="chip" aria-checked={trip.status === s} onClick={() => setTripStatus(w.id, s)}>
                    {STATUS_LABEL[s]}
                  </button>
                ))}
              </div>
              <button type="button" className="btn btn-quiet btn-small" aria-expanded={picking} onClick={() => setPicking((p) => !p)}>
                {picking ? "Keep this city" : "Change city"}
              </button>
            </div>
          </>
        )}

        {picking && (
          <section className="sheet panel" aria-labelledby="where-title">
            <h2 id="where-title" className="panel-title">
              Where to
            </h2>
            <DestinationPicker
              ctx={ctx}
              w={w}
              currentId={city?.id ?? null}
              onPick={(id) => {
                setDestination(w.id, id);
                setPicking(false);
              }}
            />
          </section>
        )}

        {city && trip && !picking && (
          <div className="schedule-grid">
            <div className="schedule-col">
              <Flights ctx={ctx} city={city} w={w} />
              <Stay city={city} w={w} trip={trip} />
              <Cost ctx={ctx} city={city} w={w} trip={trip} />
            </div>
            <div className="schedule-col">
              <Itinerary city={city} w={w} trip={trip} />
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

/** Plan one trip end to end: destination, flights, stay, itinerary, cost and status. */
export function TripPage() {
  const ready = useAppReady();
  const router = useRouter();
  const windowId = useSearchParams().get("w");
  const { state, ctx } = usePlan();
  const w = state.windows.find((x) => x.id === windowId) ?? null;

  useEffect(() => {
    if (ready && !ctx) router.replace("/onboarding");
  }, [ready, ctx, router]);

  if (!ready || !ctx) return <main className="page" aria-busy="true" />;
  if (!w) {
    return (
      <main className="page">
        <TopBar links={LINKS} />
        <div className="page-body">
          <p className="empty">
            That window is not in your semester any more.{" "}
            <Link className="text-link" href="/">
              Back to the map
            </Link>
          </p>
        </div>
      </main>
    );
  }
  return <Planner key={w.id} ctx={ctx} w={w} />;
}
