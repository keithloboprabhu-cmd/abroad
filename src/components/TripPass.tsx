"use client";

/**
 * The trip pass: everything you need once you are travelling, on one screen.
 * Your flights, where you sleep and how to get there, then each day hour by
 * hour. Nothing to edit here, so nothing to get wrong on a phone in a queue;
 * it reads from the same plan as the trip page and works with no signal once
 * it has been opened.
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { CITIES } from "@/data/cities";
import { STAY_KIND_LABEL, mapsLink } from "@/lib/booking";
import { diffDays, formatRange, formatWithWeekday } from "@/lib/dates";
import { formatMinutes } from "@/lib/itinerary";
import type { City, FlightLeg, TravelWindow, Trip } from "@/lib/model";
import { clock, clockOf } from "@/lib/openingHours";
import type { Block } from "@/lib/schedule";
import { useSemester } from "@/lib/store";
import { navFrom } from "./nav";
import { TopBar } from "./TopBar";
import { useAppReady } from "./useAppReady";
import { useDocumentTitle } from "./useDocumentTitle";
import { usePlan } from "./usePlan";
import { useTripPlan } from "./useTripPlan";
import { dayAccent } from "./map/glyphs";
import "./app.css";
import "./ui.css";
import "./schedule.css";
import "./trip.css";
import "./pass.css";

const LINKS = navFrom("/trip");

function Copy({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="btn btn-quiet btn-small"
      aria-label={done ? `${label} copied` : `Copy ${label}`}
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1600);
        });
      }}
    >
      {done ? "Copied" : "Copy"}
    </button>
  );
}

function Leg({ leg, label }: { leg: FlightLeg; label: string }) {
  return (
    <div className="pass-leg">
      <span className="pass-leg-label">
        {label}, {formatWithWeekday(leg.date)}
      </span>
      <div className="pass-route">
        <div>
          <strong className="mono">{leg.from}</strong>
          <span className="mono">{leg.departs ? clockOf(leg.departs) : "–"}</span>
        </div>
        <svg viewBox="0 0 48 16" aria-hidden="true">
          <path d="M2 8h40m-6-5 6 5-6 5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <div>
          <strong className="mono">{leg.to}</strong>
          <span className="mono">{leg.arrives ? clockOf(leg.arrives) : "–"}</span>
        </div>
      </div>
      {(leg.carrier || leg.number) && <span className="pass-sub">{[leg.carrier, leg.number].filter(Boolean).join(" ")}</span>}
    </div>
  );
}

/** One line of the day, in plain words. */
function blockText(b: Block): { text: string; sub?: string } {
  switch (b.kind) {
    case "arrive":
    case "settle":
    case "wait":
    case "free":
    case "home":
    case "depart":
      return { text: b.label };
    case "travel":
      return b.mode === "transfer"
        ? { text: b.label ?? `Transfer to ${b.to}` }
        : { text: `${formatMinutes(b.end - b.start)} ${b.mode === "walk" ? "walk" : "by transit"} to ${b.to}` };
    case "visit":
      return { text: b.place.name, sub: [b.stop.at ? "Booked time" : "", b.hoursToday ?? "", b.note ?? ""].filter(Boolean).join(". ") || undefined };
    case "meal":
      return { text: `${b.meal === "lunch" ? "Lunch" : "Dinner"} ${b.place ? `at ${b.place.name}` : `near ${b.near}`}` };
    case "sunset":
      return { text: `Sunset from ${b.place.name}` };
    case "daytrip":
      return { text: `Day trip to ${b.trip.name}`, sub: `${formatMinutes(b.trip.minutes)} each way by ${b.trip.mode}` };
    case "evening":
      return { text: `Evening out in ${b.place.name}` };
  }
}

function Pass({ city, w, trip, today }: { city: City; w: TravelWindow; trip: Trip; today: string }) {
  const plan = useTripPlan(city, w, trip);
  const friends = useSemester((s) => s.friends);
  const dayNow = diffDays(w.start, today) + 1;
  const during = dayNow >= 1 && dayNow <= plan.days;
  const [day, setDay] = useState(during ? dayNow : 1);
  const shown = plan.schedule.find((d) => d.day === day);
  const f = trip.flight;
  const st = trip.stay;
  const host = st?.friendId ? friends.find((x) => x.id === st.friendId) : undefined;
  const area = plan.byId.get(trip.baseId ?? "");
  const editLink = (step: string) => `/trip?w=${w.id}&step=${step}`;
  const until = diffDays(today, w.start);
  useDocumentTitle(`${city.name} trip pass`);

  return (
    <div className="pass">
      <header className="pass-head">
        <Link className="back-link" href={editLink("days")}>
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <path d="M10 3 5 8l5 5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          Edit trip
        </Link>
        <h1 className="sheet-title">{city.name}</h1>
        <p className="pass-when">
          <span className="mono">{formatRange(w.start, w.end)}</span>
          {during ? (
            <strong>
              {" "}
              Day {dayNow} of {plan.days}
            </strong>
          ) : until > 0 ? (
            `, in ${until} ${until === 1 ? "day" : "days"}`
          ) : (
            ""
          )}
        </p>
      </header>

      <section className="pass-card" aria-labelledby="pass-flights">
        <h2 id="pass-flights">Flights</h2>
        {f ? (
          <>
            <Leg leg={f.out} label="Out" />
            {f.back && <Leg leg={f.back} label="Back" />}
            {f.confirmation && (
              <div className="pass-line">
                <span>
                  Confirmation <strong className="mono">{f.confirmation}</strong>
                </span>
                <Copy text={f.confirmation} label="flight confirmation" />
              </div>
            )}
          </>
        ) : (
          <p className="pass-empty">
            No flight saved.{" "}
            <Link className="text-link" href={editLink("flight")}>
              Add your flight
            </Link>
          </p>
        )}
      </section>

      <section className="pass-card" aria-labelledby="pass-stay">
        <h2 id="pass-stay">Where you&rsquo;re staying</h2>
        {st ? (
          <>
            <p className="pass-big">{st.name}</p>
            <p className="pass-sub">
              {STAY_KIND_LABEL[st.kind]}
              {host ? `, with ${host.name}` : ""}
              {area ? `, ${area.name}` : ""}
            </p>
            {st.address && (
              <div className="pass-line">
                <span>{st.address}</span>
                <span className="pass-line-actions">
                  <Copy text={st.address} label="address" />
                  <a className="btn btn-primary btn-small" href={mapsLink(st.address, city)} target="_blank" rel="noopener noreferrer">
                    Directions
                    <span className="sr-only"> (opens your maps app)</span>
                  </a>
                </span>
              </div>
            )}
            {(st.checkIn || st.checkOut) && (
              <p className="pass-sub">
                {st.checkIn && `Check in from ${clockOf(st.checkIn)}`}
                {st.checkIn && st.checkOut ? ". " : ""}
                {st.checkOut && `Check out by ${clockOf(st.checkOut)}`}
              </p>
            )}
            {st.phone && (
              <p className="pass-sub">
                <a className="text-link" href={`tel:${st.phone.replace(/[^\d+]/g, "")}`}>
                  {st.phone}
                </a>
              </p>
            )}
            {st.note && <p className="pass-note">{st.note}</p>}
            {st.confirmation && (
              <div className="pass-line">
                <span>
                  Confirmation <strong className="mono">{st.confirmation}</strong>
                </span>
                <Copy text={st.confirmation} label="stay confirmation" />
              </div>
            )}
          </>
        ) : (
          <p className="pass-empty">
            No stay saved.{" "}
            <Link className="text-link" href={editLink("stay")}>
              Add where you&rsquo;re staying
            </Link>
          </p>
        )}
      </section>

      {(plan.transfer || plan.record?.safety.emergency) && (
        <section className="pass-card" aria-labelledby="pass-land">
          <h2 id="pass-land">When you land</h2>
          {plan.transfer && (
            <p>
              {plan.transfer.label}, about {formatMinutes(plan.transfer.minutes)}.
            </p>
          )}
          {plan.record?.safety.emergency && (
            <p>
              Emergency: <strong className="mono">{plan.record.safety.emergency}</strong>
            </p>
          )}
        </section>
      )}

      <section className="pass-card pass-days" aria-labelledby="pass-days">
        <h2 id="pass-days">Your days</h2>
        <div className="day-strip" role="radiogroup" aria-label="Day">
          {plan.schedule.map((d) => (
            <button key={d.day} type="button" role="radio" className="day-strip-day" data-accent={dayAccent(d.day)} aria-checked={day === d.day} onClick={() => setDay(d.day)}>
              <strong>{d.day === dayNow ? "Today" : `Day ${d.day}`}</strong>
              <span>{formatWithWeekday(d.date)}</span>
            </button>
          ))}
        </div>
        {plan.placesState.status === "loading" ? (
          <p className="pass-empty">Loading the day…</p>
        ) : !shown || plan.stops.length === 0 ? (
          <p className="pass-empty">
            Nothing planned yet.{" "}
            <Link className="text-link" href={editLink("pick")}>
              Pick places
            </Link>
          </p>
        ) : (
          <ol className="pass-timeline">
            {shown.blocks.map((b, i) => {
              const { text, sub } = blockText(b);
              const visit = b.kind === "visit";
              return (
                <li key={i} data-kind={b.kind}>
                  <span className="mono pass-time">{clock(b.start)}</span>
                  <span className="pass-what">
                    {visit ? (
                      <a className="pass-place" href={mapsLink(b.place.name, city)} target="_blank" rel="noopener noreferrer">
                        {text}
                        <span className="sr-only"> (directions, opens your maps app)</span>
                      </a>
                    ) : (
                      text
                    )}
                    {sub && <small>{sub}</small>}
                  </span>
                </li>
              );
            })}
          </ol>
        )}
        {shown?.warnings.map((w) => (
          <p key={w} className="flag">
            {w}
          </p>
        ))}
      </section>
    </div>
  );
}

/** Your trip on one screen, for the day you travel. */
export function TripPass() {
  const ready = useAppReady();
  const router = useRouter();
  const windowId = useSearchParams().get("w");
  const { state, ctx } = usePlan();
  const w = state.windows.find((x) => x.id === windowId) ?? null;
  const trip = state.trips.find((t) => t.windowId === windowId) ?? null;
  const city = trip ? CITIES[trip.cityId] : null;

  useEffect(() => {
    if (ready && !ctx) router.replace("/onboarding");
  }, [ready, ctx, router]);

  if (!ready || !ctx) return <main className="page" aria-busy="true" />;
  return (
    <main className="page">
      <TopBar clock={city ? { city: city.name, timeZone: city.tz } : undefined} links={LINKS} />
      <div className="page-body">
        {w && trip && city ? (
          <Pass city={city} w={w} trip={trip} today={ctx.today} />
        ) : (
          <p className="empty">
            That trip is not in your semester any more.{" "}
            <Link className="text-link" href="/">
              Back to the map
            </Link>
          </p>
        )}
      </div>
    </main>
  );
}
