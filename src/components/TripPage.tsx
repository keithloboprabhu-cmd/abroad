"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useReducedMotion } from "motion/react";
import { CITIES, CITY_LIST } from "@/data/cities";
import { formatRange } from "@/lib/dates";
import { isFar } from "@/lib/draftPlan";
import { friendsIn } from "@/lib/friends";
import type { City, TravelWindow, Trip, TripStatus } from "@/lib/model";
import { fitScore } from "@/lib/optimizer/score";
import type { PlanContext } from "@/lib/plan";
import { useSemester } from "@/lib/store";
import { useTheme } from "@/lib/theme";
import { windowDays } from "@/lib/windows";
import { CitySticker } from "./CitySticker";
import { Globe } from "./Globe";
import { TripBooking } from "./TripBooking";
import { TripPlanner, type PlanStep } from "./TripPlanner";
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
const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };

const fetchedLabel = (iso: string) => new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(iso));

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
  const taken = useMemo(() => new Set(trips.filter((t) => t.status !== "idea" && t.windowId !== w.id).map((t) => t.cityId)), [trips, w.id]);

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
    const cheapest = new Set(
      options
        .filter((o) => o.fits && !o.taken)
        .slice(0, 16)
        .map((o) => o.city.id),
    );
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
            <button type="button" className="row row-button" disabled={!o.fits || o.taken} aria-pressed={o.city.id === currentId} onClick={() => onPick(o.city.id)}>
              <div className="row-main">
                <div className="row-title">
                  {o.city.name}
                  {o.rank !== null && <span className="tag">Wishlist {o.rank}</span>}
                </div>
                <div className="row-sub">{o.taken ? "Already on your plan" : o.fits ? `${o.city.country}, high of ${o.high}°C` : `Too far for ${days} days`}</div>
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

type Step = "book" | PlanStep;
const STEPS: { id: Step; label: string }[] = [
  { id: "book", label: "Flights and stay" },
  { id: "pick", label: "Pick places" },
  { id: "days", label: "Build the days" },
];
const isStep = (v: string | null): v is Step => STEPS.some((s) => s.id === v);

/** Where a trip starts when you open it: the first step that still needs you. */
function firstStep(trip: Trip): Step {
  if ((trip.stops?.length ?? 0) > 0) return "days";
  if ((trip.picks?.length ?? 0) > 0) return "pick";
  return trip.flight || trip.stay ? "pick" : "book";
}

function Steps({ step, trip, days, onStep }: { step: Step; trip: Trip; days: number; onStep: (s: Step) => void }) {
  const picked = new Set([...(trip.picks ?? []), ...(trip.stops ?? []).map((s) => s.placeId)]).size;
  const placed = trip.stops?.length ?? 0;
  const status: Record<Step, string> = {
    book: trip.flight && trip.stay ? "Both saved" : trip.flight ? "Flight saved" : trip.stay ? "Stay saved" : "Not saved yet",
    pick: picked ? `${picked} picked` : "Nothing yet",
    days: placed ? `${placed} on ${days} days` : "Not started",
  };
  const done: Record<Step, boolean> = { book: Boolean(trip.flight && trip.stay), pick: picked > 0, days: placed > 0 };
  return (
    <nav className="steps" aria-label="Plan this trip">
      <ol>
        {STEPS.map((s, i) => (
          <li key={s.id}>
            <button type="button" className="step" aria-current={step === s.id ? "step" : undefined} data-done={done[s.id] || undefined} onClick={() => onStep(s.id)}>
              <span className="step-num" aria-hidden="true">
                {done[s.id] ? (
                  <svg viewBox="0 0 16 16" width="14" height="14">
                    <path d="m3.5 8.5 3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                ) : (
                  i + 1
                )}
              </span>
              <span className="step-text">
                <strong>{s.label}</strong>
                <span>{status[s.id]}</span>
              </span>
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

function Planner({ ctx, w }: { ctx: PlanContext; w: TravelWindow }) {
  const trip = useSemester((s) => s.trips.find((t) => t.windowId === w.id)) ?? null;
  const setDestination = useSemester((s) => s.setDestination);
  const setTripStatus = useSemester((s) => s.setTripStatus);
  const city = trip ? (CITIES[trip.cityId] ?? null) : null;
  const [picking, setPicking] = useState(!city);
  const router = useRouter();
  const asked = useSearchParams().get("step");
  const step: Step = isStep(asked) ? asked : trip ? firstStep(trip) : "book";
  const goTo = (s: Step) => {
    router.replace(`/trip?w=${w.id}&step=${s}`, { scroll: false });
    document.querySelector(".steps")?.scrollIntoView({ block: "start", behavior: "smooth" });
  };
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
            {city
              ? "Sort flights and a bed, pick what you want to do, then build the days. Everything ends up on your trip pass."
              : `You have ${windowDays(w)} days. Pick a city to plan the trip.`}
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
              <div className="status-actions">
                <button type="button" className="btn btn-quiet btn-small" aria-expanded={picking} onClick={() => setPicking((p) => !p)}>
                  {picking ? "Keep this city" : "Change city"}
                </button>
                <Link className="btn btn-primary btn-small pass-link" href={`/trip/pass?w=${w.id}`}>
                  <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                    <path d="M2 4.5h12v2a1.5 1.5 0 0 0 0 3v2H2v-2a1.5 1.5 0 0 0 0-3Z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
                  </svg>
                  Trip pass
                </Link>
              </div>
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
          <>
            <Steps step={step} trip={trip} days={windowDays(w)} onStep={goTo} />
            {step === "book" ? (
              <TripBooking ctx={ctx} city={city} w={w} trip={trip} onNext={() => goTo("pick")} />
            ) : (
              <TripPlanner key={trip.id} city={city} w={w} trip={trip} step={step} onStep={goTo} />
            )}
          </>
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
