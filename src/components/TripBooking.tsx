"use client";

/**
 * The first two steps of a trip: a flight, then a bed. Each step shows the
 * options first (fares seen recently, friends who can host, typical prices by
 * area, and links to the sites that book), then asks you to save what you
 * booked so the days plan around it and the trip pass has it when you land.
 */
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useCityPlaces } from "@/kb/usePlaces";
import { CURRENCIES, RATES, money, ratesDate } from "@/data/rates";
import { STAY_SOURCES, STAY_KIND_LABEL, flightSources, legLine, searchAll, type FlightOption, type StayOption } from "@/lib/booking";
import { convert, overSafeSpend } from "@/lib/budget";
import { addDays, diffDays, formatShort, formatWithWeekday, WEEKDAYS_LONG, WEEKDAYS_SHORT, weekday } from "@/lib/dates";
import { flightLinks, stayLinks } from "@/lib/deeplinks";
import { friendsIn } from "@/lib/friends";
import type { City, FlightBooking, FlightLeg, StayBooking, StayKind, TravelWindow, Trip } from "@/lib/model";
import type { PlanContext } from "@/lib/plan";
import { useSemester } from "@/lib/store";
import { clockOf } from "@/lib/openingHours";
import { Sheet } from "./Sheet";

const fetchedLabel = (iso: string) => new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(iso));

/** Asks the sources once per query; one slow or failing source does not block the others. */
/** What your usual bag means for the fares shown. No fees are quoted: they vary by airline and route. */
const BAG_NOTE: Record<"personal" | "carry-on" | "checked", string> = {
  personal: "You travel with a small under-seat bag, which the cheapest fares usually include.",
  "carry-on": "You usually bring a cabin bag. Many budget fares charge extra for one, so check the fare includes it.",
  checked: "You usually check a bag. Budget fares rarely include one, so add the bag fee before you compare.",
};

function useOptions<Q, O>(sources: { search(q: Q): Promise<O[]> }[], query: Q, key: string) {
  const [state, setState] = useState<{ key: string; options: O[] }>({ key: "", options: [] });
  useEffect(() => {
    let live = true;
    searchAll(sources, query).then((options) => live && setState({ key, options }));
    return () => {
      live = false;
    };
    // The key stands for the query.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state.key === key ? { status: "ready" as const, options: state.options } : { status: "loading" as const, options: [] as O[] };
}

const Pencil = () => (
  <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
    <path d="M10.5 2.5 13.5 5.5 5.5 13.5H2.5V10.5Z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
  </svg>
);

function LegView({ leg, label }: { leg: FlightLeg; label: string }) {
  return (
    <div className="booked-leg">
      <span className="booked-leg-label">{label}</span>
      <span className="booked-route mono">
        {leg.from} → {leg.to}
      </span>
      <span>{legLine(leg)}</span>
      {(leg.carrier || leg.number) && <span className="booked-sub">{[leg.carrier, leg.number].filter(Boolean).join(" ")}</span>}
    </div>
  );
}

function FlightForm({ home, city, w, trip, onDone }: { home: City; city: City; w: TravelWindow; trip: Trip; onDone: () => void }) {
  const updateTrip = useSemester((s) => s.updateTrip);
  const start: FlightBooking = trip.flight ?? { out: { from: home.code, to: city.code, date: w.start }, back: { from: city.code, to: home.code, date: w.end }, source: "you" };
  const [f, setF] = useState<FlightBooking>(start);
  const [oneWay, setOneWay] = useState(Boolean(trip.flight && !trip.flight.back));
  const [error, setError] = useState("");
  const leg = (which: "out" | "back", patch: Partial<FlightLeg>) =>
    setF((x) => ({ ...x, [which]: { ...(x[which] ?? { from: city.code, to: home.code, date: w.end }), ...patch } }));

  const legFields = (which: "out" | "back", title: string) => {
    const l = (which === "out" ? f.out : f.back) ?? { from: city.code, to: home.code, date: w.end };
    return (
      <fieldset className="form-group">
        <legend>{title}</legend>
        <div className="field-row">
          <label className="field">
            <span>From</span>
            <input value={l.from} onChange={(e) => leg(which, { from: e.target.value.toUpperCase() })} maxLength={4} autoCapitalize="characters" />
          </label>
          <label className="field">
            <span>To</span>
            <input value={l.to} onChange={(e) => leg(which, { to: e.target.value.toUpperCase() })} maxLength={4} autoCapitalize="characters" />
          </label>
          <label className="field">
            <span>Date</span>
            <input type="date" value={l.date} onChange={(e) => leg(which, { date: e.target.value })} />
          </label>
        </div>
        <div className="field-row">
          <label className="field">
            <span>Departs</span>
            <input type="time" value={l.departs ?? ""} onChange={(e) => leg(which, { departs: e.target.value || undefined })} />
          </label>
          <label className="field">
            <span>Lands</span>
            <input type="time" value={l.arrives ?? ""} onChange={(e) => leg(which, { arrives: e.target.value || undefined })} />
          </label>
        </div>
        <div className="field-row">
          <label className="field">
            <span>Airline (optional)</span>
            <input value={l.carrier ?? ""} onChange={(e) => leg(which, { carrier: e.target.value || undefined })} placeholder="easyJet" />
          </label>
          <label className="field">
            <span>Flight number (optional)</span>
            <input value={l.number ?? ""} onChange={(e) => leg(which, { number: e.target.value.toUpperCase() || undefined })} placeholder="U2 8211" />
          </label>
        </div>
      </fieldset>
    );
  };

  return (
    <form
      className="booking-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!f.out.date) return setError("Add the date you fly out.");
        const flight: FlightBooking = { ...f, back: oneWay ? undefined : f.back, source: "you" };
        // Your landing and take-off times plan day 1 and the last day.
        updateTrip(w.id, { flight, arrive: flight.out.arrives ?? trip.arrive, leave: flight.back?.departs ?? trip.leave });
        onDone();
      }}
    >
      {legFields("out", "Flight out")}
      <label className="check">
        <input type="checkbox" checked={oneWay} onChange={(e) => setOneWay(e.target.checked)} />
        <span>No flight back (coming home another way)</span>
      </label>
      {!oneWay && legFields("back", "Flight back")}
      <fieldset className="form-group">
        <legend>Booking</legend>
        <label className="field">
          <span>Confirmation code (optional)</span>
          <input value={f.confirmation ?? ""} onChange={(e) => setF({ ...f, confirmation: e.target.value.toUpperCase() || undefined })} autoComplete="off" />
        </label>
        <div className="field-row">
          <label className="field">
            <span>Paid, all in (optional)</span>
            <input
              type="number"
              inputMode="decimal"
              min={0}
              value={f.price ?? ""}
              onChange={(e) => setF({ ...f, price: e.target.value === "" ? undefined : Math.max(0, Number(e.target.value)) })}
            />
          </label>
          <label className="field">
            <span>Currency</span>
            <select value={f.currency ?? "EUR"} onChange={(e) => setF({ ...f, currency: e.target.value })}>
              {CURRENCIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
        </div>
      </fieldset>
      {error && <p className="field-error">{error}</p>}
      <button type="submit" className="btn btn-primary">
        Save flight
      </button>
    </form>
  );
}

function StayForm({ city, w, trip, prefill, onDone }: { city: City; w: TravelWindow; trip: Trip; prefill: Partial<StayBooking> | null; onDone: () => void }) {
  const updateTrip = useSemester((s) => s.updateTrip);
  const friends = useSemester((s) => s.friends);
  const presences = useSemester((s) => s.presences);
  const there = friendsIn(city.id, w, friends, presences);
  const areas = useCityPlaces(city).places.filter((p) => p.category === "area");
  const [st, setSt] = useState<StayBooking>({ kind: "hostel", name: "", source: "you", ...trip.stay, ...prefill });
  const [area, setArea] = useState(trip.baseId ?? "");
  const [error, setError] = useState("");
  const kinds = Object.keys(STAY_KIND_LABEL) as StayKind[];

  return (
    <form
      className="booking-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!st.name.trim()) return setError(st.kind === "friend" ? "Add whose place it is." : "Add the name of the place.");
        updateTrip(w.id, { stay: { ...st, name: st.name.trim(), source: "you" }, baseId: area || undefined });
        onDone();
      }}
    >
      <div className="field">
        <span id="stay-kind">What kind of place</span>
        <div className="chips" role="radiogroup" aria-labelledby="stay-kind">
          {kinds.map((k) => (
            <button key={k} type="button" role="radio" className="chip" aria-checked={st.kind === k} onClick={() => setSt({ ...st, kind: k })}>
              {STAY_KIND_LABEL[k]}
            </button>
          ))}
        </div>
      </div>
      {st.kind === "friend" && there.length > 0 && (
        <label className="field">
          <span>Friend</span>
          <select
            value={st.friendId ?? ""}
            onChange={(e) => {
              const f = there.find((x) => x.friend.id === e.target.value);
              setSt({ ...st, friendId: e.target.value || undefined, name: f ? `${f.friend.name}'s place` : st.name });
            }}
          >
            <option value="">Someone else</option>
            {there.map((x) => (
              <option key={x.friend.id} value={x.friend.id}>
                {x.friend.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="field">
        <span>{st.kind === "friend" ? "Whose place" : "Name"}</span>
        <input value={st.name} onChange={(e) => setSt({ ...st, name: e.target.value })} placeholder={st.kind === "friend" ? "Sam's flat" : "The Yellow"} maxLength={80} />
      </label>
      <label className="field">
        <span>Address (optional)</span>
        <input value={st.address ?? ""} onChange={(e) => setSt({ ...st, address: e.target.value || undefined })} placeholder="Via Palestro 44" autoComplete="off" />
      </label>
      {areas.length > 0 && (
        <label className="field">
          <span>Neighborhood (each day starts and ends here)</span>
          <select value={area} onChange={(e) => setArea(e.target.value)}>
            <option value="">Central {city.name}</option>
            {areas.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="field-row">
        <label className="field">
          <span>Check-in from</span>
          <input type="time" value={st.checkIn ?? ""} onChange={(e) => setSt({ ...st, checkIn: e.target.value || undefined })} />
        </label>
        <label className="field">
          <span>Check-out by</span>
          <input type="time" value={st.checkOut ?? ""} onChange={(e) => setSt({ ...st, checkOut: e.target.value || undefined })} />
        </label>
      </div>
      <details className="fold">
        <summary>
          Booking details <span className="fold-meta">{st.confirmation || st.price || st.phone ? "added" : "optional"}</span>
        </summary>
        <label className="field">
          <span>Confirmation code</span>
          <input value={st.confirmation ?? ""} onChange={(e) => setSt({ ...st, confirmation: e.target.value || undefined })} autoComplete="off" />
        </label>
        <div className="field-row">
          <label className="field">
            <span>Paid for the stay</span>
            <input
              type="number"
              inputMode="decimal"
              min={0}
              value={st.price ?? ""}
              onChange={(e) => setSt({ ...st, price: e.target.value === "" ? undefined : Math.max(0, Number(e.target.value)) })}
            />
          </label>
          <label className="field">
            <span>Currency</span>
            <select value={st.currency ?? "EUR"} onChange={(e) => setSt({ ...st, currency: e.target.value })}>
              {CURRENCIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
        </div>
        <label className="field">
          <span>Phone</span>
          <input type="tel" value={st.phone ?? ""} onChange={(e) => setSt({ ...st, phone: e.target.value || undefined })} />
        </label>
        <label className="field">
          <span>Note</span>
          <input value={st.note ?? ""} onChange={(e) => setSt({ ...st, note: e.target.value || undefined })} placeholder="Door code is on the booking email" maxLength={140} />
        </label>
      </details>
      {error && <p className="field-error">{error}</p>}
      <button type="submit" className="btn btn-primary">
        Save stay
      </button>
    </form>
  );
}

function Flights({ ctx, city, w, trip, onAdd }: { ctx: PlanContext; city: City; w: TravelWindow; trip: Trip; onAdd: () => void }) {
  const prefs = useSemester((st) => st.prefs);
  const updateTrip = useSemester((s) => s.updateTrip);
  const sources = useMemo(() => flightSources(ctx.fares), [ctx.fares]);
  const { options } = useOptions<Parameters<(typeof sources)[number]["search"]>[0], FlightOption>(
    sources,
    { home: ctx.home, city, depart: w.start, back: w.end },
    // Search again when real fares replace the sample ones.
    `${city.id}:${w.start}:${w.end}:${ctx.fareSource}:${ctx.faresSeen}`,
  );
  const cal = options.filter((o) => o.source === "fare-cache");
  const priced = cal.filter((o) => o.price !== null);
  const max = Math.max(1, ...priced.map((o) => o.price!));
  const deal = ctx.dealFor(city, w);
  const lowest = priced.length ? priced.reduce((a, b) => (b.price! < a.price! ? b : a)) : null;
  const mine = cal.find((o) => o.depart === w.start)?.price ?? null;
  // Only a day either side of your window is a realistic swap; further out you would miss class.
  const near = priced.filter((o) => o.depart === addDays(w.start, -1) || o.depart === addDays(w.start, 1));
  const better = mine !== null && near.length ? near.reduce((a, b) => (b.price! < a.price! ? b : a)) : null;
  const saving = better && mine !== null ? mine - better.price! : 0;
  const f = trip.flight;
  // Book the fare you are looking at: its own dates, which can be a day off the weekend when that day had none.
  const dealDepart = deal?.quote.departDate ?? w.start;
  const dealBack = addDays(dealDepart, diffDays(w.start, w.end));
  const links = flightLinks(ctx.home, city, dealDepart, dealBack, prefs.travelers);
  const aviasales = links.find((l) => l.site === "Aviasales");
  const day = WEEKDAYS_LONG[weekday(dealDepart)];

  // Other departure days and other booking sites: folded away once there is a fare or a booking.
  const extras = (
    <>
      {priced.length > 0 && (
        <>
          <h3 className="guide-sub">{f ? "Fares around your trip" : "Other days"}</h3>
          <ol className="fare-cal" aria-label="Cheapest fare by departure day">
            {cal.map((o) => {
              const isMine = o.depart === w.start;
              const isLowest = lowest?.depart === o.depart;
              return (
                <li key={o.depart} data-mine={isMine || undefined} data-lowest={isLowest || undefined}>
                  <span className="fare-flag">{isLowest ? "Lowest" : isMine ? "Yours" : ""}</span>
                  <span className="fare-bar" style={{ height: o.price !== null ? `${Math.max(12, (o.price / max) * 100)}%` : "0%" }} />
                  <span className="fare-price mono">{o.price !== null ? `€${o.price}` : "–"}</span>
                  <span className="fare-day">
                    {WEEKDAYS_SHORT[weekday(o.depart)]}
                    <span className="mono">{formatShort(o.depart).split(" ")[1]}</span>
                  </span>
                </li>
              );
            })}
          </ol>
          <p className="panel-note">{BAG_NOTE[prefs.bags]}</p>
        </>
      )}
      <h3 className="guide-sub">{f ? "Search and book" : "Compare elsewhere"}</h3>
      <div className="link-row">
        {links
          .filter((l) => f || !deal || l.site !== "Aviasales")
          .map((l) => (
            <a key={l.site} className="btn btn-quiet btn-small" href={l.url} target="_blank" rel="noopener noreferrer">
              {l.site}
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          ))}
      </div>
    </>
  );

  return (
    <section className="sheet panel" aria-labelledby="flights-title">
      <div className="panel-head">
        <h2 id="flights-title" className="panel-title">
          Flights
        </h2>
        {f && (
          <button type="button" className="btn btn-quiet btn-small" onClick={onAdd} aria-haspopup="dialog">
            <Pencil /> Edit
          </button>
        )}
      </div>

      {f && (
        <div className="booked" aria-label="Your flights">
          <span className="booked-tag">Booked</span>
          <LegView leg={f.out} label="Out" />
          {f.back && <LegView leg={f.back} label="Back" />}
          {(f.confirmation || f.price != null) && (
            <p className="booked-sub">
              {f.confirmation && (
                <>
                  Confirmation <span className="mono">{f.confirmation}</span>
                </>
              )}
              {f.confirmation && f.price != null ? ". " : ""}
              {f.price != null && `Paid ${money(f.price, f.currency ?? "EUR")}`}
            </p>
          )}
          <button type="button" className="text-link" onClick={() => updateTrip(w.id, { flight: undefined })}>
            Remove flight
          </button>
        </div>
      )}
      {!f && deal && (
        <div className="deal-card" data-good={deal.good || undefined} aria-label="Best fare for your weekend">
          <div className="deal-top">
            <div>
              <div className="deal-route mono">
                {ctx.home.code} → {city.code}
              </div>
              <div className="deal-dates">
                {formatWithWeekday(dealDepart)} to {formatWithWeekday(dealBack)}
              </div>
            </div>
            <div className="deal-price">
              <span className="mono">€{deal.quote.price}</span>
              <span>round trip</span>
            </div>
          </div>
          {deal.good ? (
            <p className="deal-why">
              <span className="deal-tag">Good deal</span> €{deal.saving} under the usual €{deal.usual} for a {day}.
            </p>
          ) : deal.usual !== null ? (
            <p className="deal-why">
              {deal.quote.price > deal.usual ? `Above the usual €${deal.usual} for a ${day}.` : `About the usual €${deal.usual} for a ${day}.`}
              {saving > 0 && better ? ` Leaving ${formatWithWeekday(better.depart)} is €${saving} cheaper.` : ""}
            </p>
          ) : null}
          <div className="deal-actions">
            {aviasales && (
              <a className="btn btn-primary" href={aviasales.url} target="_blank" rel="noopener noreferrer">
                Book on Aviasales
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            )}
            <button type="button" className="btn btn-quiet" onClick={onAdd} aria-haspopup="dialog">
              Add your flight
            </button>
          </div>
          <p className="panel-note">
            Seen on Aviasales {fetchedLabel(deal.quote.fetchedAt)}.{ctx.fareSource === "sample" ? " Sample data." : ""} Fares move, so check the price on the next page before you
            pay.
          </p>
        </div>
      )}
      {!f && !deal && <p className="empty">No fare seen for this route yet. The links below search live.</p>}
      {f || deal ? (
        <details className="fold trip-fold">
          <summary>
            {f ? "Fares and booking sites" : "Other days and sites"}
            {lowest?.price != null && (
              <span className="fold-meta">
                lowest €{lowest.price}, {WEEKDAYS_SHORT[weekday(lowest.depart)]} {formatShort(lowest.depart)}
              </span>
            )}
          </summary>
          {extras}
        </details>
      ) : (
        <>
          {extras}
          <button type="button" className="btn btn-primary btn-small trip-add" onClick={onAdd} aria-haspopup="dialog">
            Add your flight
          </button>
        </>
      )}
    </section>
  );
}

function Stay({ city, w, trip, onAdd }: { city: City; w: TravelWindow; trip: Trip; onAdd: (prefill: Partial<StayBooking> | null) => void }) {
  const prefs = useSemester((st) => st.prefs);
  const updateTrip = useSemester((s) => s.updateTrip);
  const friends = useSemester((s) => s.friends);
  const presences = useSemester((s) => s.presences);
  const there = useMemo(() => friendsIn(city.id, w, friends, presences), [city.id, w, friends, presences]);
  const { options } = useOptions<Parameters<(typeof STAY_SOURCES)[number]["search"]>[0], StayOption>(
    STAY_SOURCES,
    { city, checkIn: w.start, checkOut: w.end, friends: there },
    `${city.id}:${w.start}:${w.end}:${there.map((t) => `${t.friend.id}${t.canHost}`).join()}`,
  );
  const hosts = options.filter((o) => o.kind === "friend");
  const bands = options.filter((o) => o.bandId);
  const nights = Math.max(1, Math.round((Date.parse(w.end) - Date.parse(w.start)) / 86_400_000));
  const chosen = bands.find((b) => b.bandId === trip.lodgingId)?.bandId ?? null;
  const st = trip.stay;
  const area = useCityPlaces(city).places.find((p) => p.id === trip.baseId);

  return (
    <section className="sheet panel" aria-labelledby="stay-title">
      <div className="panel-head">
        <h2 id="stay-title" className="panel-title">
          Where to stay
        </h2>
        {st && (
          <button type="button" className="btn btn-quiet btn-small" onClick={() => onAdd(null)} aria-haspopup="dialog">
            <Pencil /> Edit
          </button>
        )}
      </div>

      {st && (
        <div className="booked" aria-label="Your stay">
          <span className="booked-tag">{STAY_KIND_LABEL[st.kind]}</span>
          <strong className="booked-name">{st.name}</strong>
          {st.address && <span>{st.address}</span>}
          {area && <span className="booked-sub">{area.name}</span>}
          {(st.checkIn || st.checkOut) && (
            <span className="booked-sub">
              {st.checkIn && `Check in from ${clockOf(st.checkIn)}`}
              {st.checkIn && st.checkOut ? ", " : ""}
              {st.checkOut && `out by ${clockOf(st.checkOut)}`}
            </span>
          )}
          {st.confirmation && (
            <span className="booked-sub">
              Confirmation <span className="mono">{st.confirmation}</span>
            </span>
          )}
          <button type="button" className="text-link" onClick={() => updateTrip(w.id, { stay: undefined })}>
            Remove stay
          </button>
        </div>
      )}

      {hosts.length > 0 && !st && (
        <ul className="there" aria-label="Friends who can host">
          {hosts.map((h) => (
            <li key={h.id} className="ok host-option">
              <span>
                {h.name}. {h.note}.
              </span>
              <button type="button" className="btn btn-quiet btn-small" onClick={() => onAdd(h.prefill)} aria-haspopup="dialog">
                Stay there
              </button>
            </li>
          ))}
        </ul>
      )}

      <h3 className="guide-sub">{st ? "Prices by area" : "Pick an area"}</h3>
      <div className="rows" role="radiogroup" aria-labelledby="stay-title">
        {bands.map((b) => (
          <button
            key={b.id}
            type="button"
            role="radio"
            className="row row-button"
            aria-checked={chosen === b.bandId}
            onClick={() => updateTrip(w.id, { lodgingId: chosen === b.bandId ? undefined : b.bandId })}
          >
            <span className="radio-dot" aria-hidden="true" />
            <div className="row-main">
              <div className="row-title">{b.name}</div>
              <div className="row-sub">{b.note}</div>
            </div>
            <div className="band-prices mono">
              <span>€{b.perNight?.bed} bed</span>
              <span>€{b.perNight?.room} room</span>
            </div>
          </button>
        ))}
      </div>
      <p className="panel-note">
        Typical prices per night for {nights} {nights === 1 ? "night" : "nights"}, not live quotes.
      </p>
      <h3 className="guide-sub">Search and book</h3>
      <div className="link-row">
        {stayLinks(city, w.start, w.end, prefs.travelers, prefs.stay).map((l) => (
          <a key={l.site} className="btn btn-quiet btn-small" href={l.url} target="_blank" rel="noopener noreferrer">
            {l.site}
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        ))}
      </div>
      {!st && (
        <button type="button" className="btn btn-primary btn-small trip-add" onClick={() => onAdd(null)} aria-haspopup="dialog">
          Add where you&rsquo;re staying
        </button>
      )}
    </section>
  );
}

export function CostPanel({ ctx, city, w, trip }: { ctx: PlanContext; city: City; w: TravelWindow; trip: Trip }) {
  const updateTrip = useSemester((s) => s.updateTrip);
  const currency = useSemester((s) => s.budget.currency);
  const cost = ctx.costFor(city, w, trip.lodgingId);
  const toBudget = (eur: number) => convert(eur, "EUR", currency, RATES);
  const appEstimate = toBudget(cost.total);
  const fare = ctx.fareFor(city, w);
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
          <dt>Flights, round trip</dt>
          <dd className="mono">{fare !== null ? `€${cost.flights}` : `€${cost.flights}, a guess`}</dd>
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
            €{cost.total} {currency !== "EUR" && <span>about {money(appEstimate, currency)}</span>}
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

/** The foot of each step: where you stand, and the way on. */
export function StepNext({ note, label, onNext, quiet }: { note: string; label: string; onNext: () => void; quiet?: boolean }) {
  return (
    <div className="step-next">
      {note && <p>{note}</p>}
      <button type="button" className={`btn ${quiet ? "btn-quiet" : "btn-primary"}`} onClick={onNext}>
        {label}
      </button>
    </div>
  );
}

/** Step 1: find a flight, book it on the site you like, then save it here. */
export function FlightStep({ ctx, city, w, trip, onNext }: { ctx: PlanContext; city: City; w: TravelWindow; trip: Trip; onNext: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Flights ctx={ctx} city={city} w={w} trip={trip} onAdd={() => setOpen(true)} />
      <StepNext note={trip.flight ? "Flight saved." : ""} label={trip.flight ? "Next: a place to stay" : "Skip for now"} quiet={!trip.flight} onNext={onNext} />
      <Sheet open={open} onClose={() => setOpen(false)} label="Your flight" head={<h2 className="sheet-drawer-h">Your flight</h2>}>
        <FlightForm home={ctx.home} city={city} w={w} trip={trip} onDone={() => setOpen(false)} />
      </Sheet>
    </>
  );
}

/** Step 2: a friend's sofa, a hostel or a hotel. Pick an area, book it, save it. */
export function StayStep({ city, w, trip, onNext }: { city: City; w: TravelWindow; trip: Trip; onNext: () => void }) {
  const [form, setForm] = useState<{ prefill: Partial<StayBooking> | null } | null>(null);
  return (
    <>
      <Stay city={city} w={w} trip={trip} onAdd={(prefill) => setForm({ prefill })} />
      <StepNext note={trip.stay ? "Stay saved." : ""} label={trip.stay ? "Next: what to see" : "Skip for now"} quiet={!trip.stay} onNext={onNext} />
      <Sheet open={form !== null} onClose={() => setForm(null)} label="Where you're staying" head={<h2 className="sheet-drawer-h">Where you&rsquo;re staying</h2>}>
        <StayForm key={JSON.stringify(form?.prefill ?? null)} city={city} w={w} trip={trip} prefill={form?.prefill ?? null} onDone={() => setForm(null)} />
      </Sheet>
    </>
  );
}
