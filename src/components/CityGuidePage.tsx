"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { CityRecord, CountryRecord, Verification } from "@kb/schema";
import { CITIES, CITY_LIST, KB_INDEX, REGIONS } from "@/data/cities";
import { weatherSummary } from "@/kb/climate";
import { searchCities } from "@/kb/search";
import { useGuide, type GuideData } from "@/kb/useGuide";
import { WISH_TIERS, tierOf, type City, type WishTier } from "@/lib/model";
import { useSemester } from "@/lib/store";
import { navFrom } from "./nav";
import { TopBar } from "./TopBar";
import { useAppReady } from "./useAppReady";
import "./app.css";
import "./ui.css";
import "./schedule.css";
import "./trip.css";
import "./wishlist.css";
import "./guide.css";

const LINKS = navFrom("/city");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
const TIER_LABEL: Record<WishTier, string> = { must: "Must", want: "Want", maybe: "Maybe" };

const STATUS: Record<NonNullable<City["kbStatus"]>, { label: string; note: string }> = {
  verified: { label: "Verified by Abroad!", note: "Every price, tax and rule here was checked against a source." },
  auto_researched: { label: "Auto-researched", note: "From open sources and general knowledge. Some facts are not checked yet; each one says so." },
  needs_review: { label: "Being checked", note: "Parts of this guide have been flagged and are under review." },
  stub: { label: "Researching…", note: "This guide is not written yet." },
};

const TABS = [
  ["overview", "Overview"],
  ["in", "Getting in"],
  ["around", "Getting around"],
  ["see", "See & do"],
  ["free", "Free & cheap"],
  ["eat", "Eat & drink"],
  ["night", "Nightlife"],
  ["trips", "Day trips"],
  ["events", "Events"],
  ["practical", "Practical & rules"],
  ["sources", "Sources"],
] as const;
type TabId = (typeof TABS)[number][0];

const SYMBOL: Record<string, string> = { EUR: "€", GBP: "£", USD: "$" };
const price = (amount: number, currency: string) => {
  const n = Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
  return SYMBOL[currency] ? `${SYMBOL[currency]}${n}` : `${currency} ${n}`;
};
const longDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
const host = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

type Sourced = { verification?: Verification; source?: string; sources?: string[] };

const VERIFY: Record<Verification, { label: string; hint: string }> = {
  verified: { label: "Verified", hint: "Checked against a source" },
  auto: { label: "From a source", hint: "Taken from a cited open source, not yet checked by a person" },
  knowledge: { label: "Not checked yet", hint: "From general knowledge; confirm before you rely on it" },
  estimate: { label: "Approx.", hint: "A rough figure" },
};

/** How far to trust a number: a labelled mark, with its source and date when it has one. */
function Verify({ of, date }: { of: Sourced; date: string }) {
  if (!of.verification) return null;
  const v = VERIFY[of.verification];
  const links = [...(of.source ? [of.source] : []), ...(of.sources ?? [])];
  return (
    <span className="verify" data-state={of.verification} title={v.hint}>
      <i aria-hidden="true" />
      {v.label}
      {of.verification === "verified" && <span className="verify-date"> {date}</span>}
      {links.map((url) => (
        <a key={url} href={url} target="_blank" rel="noreferrer noopener">
          {host(url)}
        </a>
      ))}
    </span>
  );
}

function Bullets({ items }: { items: readonly string[] }) {
  if (items.length === 0) return null;
  return (
    <ul className="guide-list">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}

function Panel({ title, children, note }: { title: string; children: ReactNode; note?: string }) {
  const id = `g-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  return (
    <section className="sheet panel" aria-labelledby={id}>
      <h2 id={id} className="panel-title">
        {title}
      </h2>
      {note && <p className="panel-note">{note}</p>}
      {children}
    </section>
  );
}

function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="guide-facts">
      {rows
        .filter(([, value]) => value !== null && value !== undefined && value !== "")
        .map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
    </dl>
  );
}

/** "See country rules." in a city record hands off to the country's own text. */
const orCountry = (text: string, fallback: string | undefined) => (/^see country rules\.?$/i.test(text.trim()) && fallback ? fallback : text);

function AddToWishlist({ city }: { city: City }) {
  const wishlist = useSemester((s) => s.wishlist);
  const semester = useSemester((s) => s.semester);
  const addWish = useSemester((s) => s.addWish);
  const setWishTier = useSemester((s) => s.setWishTier);
  const item = wishlist.find((w) => w.cityId === city.id);
  if (!semester) return null;
  if (semester.cityId === city.id) return <p className="guide-home">This is your home base.</p>;
  return (
    <div className="guide-wish">
      <span className="field-label">{item ? `On your wishlist, number ${item.rank}` : "Add to your wishlist"}</span>
      <div className="wl-tiers" role="group" aria-label={item ? `How much you want to go to ${city.name}` : `Add ${city.name} as`}>
        {WISH_TIERS.map((tier) => (
          <button
            key={tier}
            type="button"
            className="wl-tier"
            aria-pressed={item ? tierOf(item) === tier : undefined}
            onClick={() => (item ? setWishTier(city.id, tier) : addWish(city.id, tier))}
          >
            {TIER_LABEL[tier]}
          </button>
        ))}
      </div>
    </div>
  );
}

function Overview({ city, data }: { city: City; data: GuideData }) {
  const { record: r } = data;
  const c = r.costs;
  const range = ([lo, hi]: [number, number]) => `${price(lo, c.currency)} to ${price(hi, c.currency)}`;
  return (
    <>
      <Panel title="When to go">
        <Facts
          rows={[
            ["Best", r.seasonality.best_months.join(", ")],
            ["Shoulder", r.seasonality.shoulder.join(", ")],
            ...r.seasonality.avoid_or_caution.map((a): [string, ReactNode] => [`Take care: ${a.month}`, a.why]),
            ["Weather", r.seasonality.weather_summary],
            ["Stay", `At least ${r.optimizer.min_stay_days} days; ${r.optimizer.ideal_stay_days} is ideal`],
          ]}
        />
        {city.rainDays && (
          <div className="guide-scroll" tabIndex={0} role="region" aria-label="Average weather by month">
            <table className="guide-climate">
              <thead>
                <tr>
                  <th scope="col">Month</th>
                  {MONTHS.map((m) => (
                    <th scope="col" key={m}>
                      {m}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">High, °C</th>
                  {city.highs.map((h, i) => (
                    <td key={i} className="mono">
                      {Math.round(h)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <th scope="row">Rainy days</th>
                  {city.rainDays.map((d, i) => (
                    <td key={i} className="mono">
                      {Math.round(d)}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        )}
        <p className="panel-note">Monthly averages for 2021 to 2025, from Open-Meteo.</p>
      </Panel>

      <Panel title="What it costs">
        <Facts
          rows={[
            ["A student's day, all in", price(c.daily_budget, c.currency)],
            ["Hostel bed", range(c.hostel_bed)],
            ["Budget hotel", range(c.budget_hotel)],
            ["Mid-range hotel", range(c.mid_hotel)],
          ]}
        />
        <Verify of={c} date={r.meta.last_researched} />
        <h3 className="guide-sub">Tourist tax</h3>
        <p>{c.tourist_tax.summary}</p>
        <Verify of={c.tourist_tax} date={r.meta.last_researched} />
      </Panel>

      <Panel title="Where to stay">
        <ul className="guide-cards">
          {r.neighborhoods.map((n) => (
            <li key={n.name}>
              <strong>{n.name}</strong>
              <span>{n.vibe}</span>
              <span className="guide-if">Stay here if: {n.stay_here_if.replace(/^you /i, "you ")}</span>
            </li>
          ))}
        </ul>
      </Panel>

      <Panel title="Studying here">
        <p>{r.study_abroad.note}</p>
        {r.study_abroad.host_institutions.length > 0 && <p className="panel-note">Programs include {r.study_abroad.host_institutions.join(", ")}.</p>}
      </Panel>

      {r.whats_new_2026.length > 0 && (
        <Panel title="New in 2026">
          <Bullets items={r.whats_new_2026} />
        </Panel>
      )}
    </>
  );
}

function EntryRules({ data }: { data: GuideData }) {
  const { record: r, country, schengen } = data;
  const entry = r.entry_us_citizens ?? country?.entry_us_citizens;
  if (!entry) return null;
  return (
    <Panel title="Entry for US citizens">
      <p>{entry.summary}</p>
      <Verify of={entry} date={r.meta.last_researched} />
      {schengen && (
        <>
          <p>{schengen.rule_90_180}</p>
          <Facts
            rows={[
              ["Border checks (EES)", schengen.ees.status],
              ["Travel authorisation (ETIAS)", schengen.etias.status],
            ]}
          />
          <Verify of={schengen.etias} date={r.meta.last_researched} />
        </>
      )}
      {typeof country?.uk_ireland_note === "string" && <p>{country.uk_ireland_note}</p>}
    </Panel>
  );
}

function GettingIn({ data }: { data: GuideData }) {
  const { record: r } = data;
  const airportName = Object.fromEntries(r.getting_there.airports.map((a) => [a.iata, a.name]));
  return (
    <>
      <Panel title="From the airport">
        <ul className="guide-cards">
          {r.airport_to_center.map((t, i) => (
            <li key={i}>
              <strong>
                <span className="mono">{t.from_iata}</span> by {t.mode}: {t.route}
              </strong>
              <span>
                {[t.to && `To ${t.to}`, t.minutes !== null && `${t.minutes} min`, t.price !== null ? price(t.price, t.currency) : "price not confirmed"].filter(Boolean).join(" · ")}
              </span>
              {t.notes && <span>{t.notes}</span>}
              <Verify of={t} date={r.meta.last_researched} />
            </li>
          ))}
        </ul>
      </Panel>
      <Panel title="Airports, trains and buses">
        <Facts
          rows={[
            ...r.getting_there.airports.map((a): [string, ReactNode] => [a.iata, `${airportName[a.iata]}, ${a.km_to_center} km from the center`]),
            ["Rail stations", r.getting_there.main_rail_stations.join("; ")],
            ["Intercity buses", r.getting_there.intercity_bus],
          ]}
        />
      </Panel>
      <EntryRules data={data} />
    </>
  );
}

function GettingAround({ data }: { data: GuideData }) {
  const { record: r, country } = data;
  const g = r.getting_around;
  return (
    <>
      <Panel title="How to get around">
        <p>{g.transit_summary}</p>
        <Facts
          rows={[
            ["Walkability", `${g.walkability} out of 5`],
            ["Contactless on board", g.pay_contactless ? "Yes, tap a card or phone" : "No, buy a ticket first"],
            ["After midnight", g.night_transport],
            ["Bikes and scooters", g.bikes_scooters],
            ["Apps", g.apps.join(", ")],
            ["Rides", g.rideshare.join(", ")],
          ]}
        />
      </Panel>
      <Panel title="Tickets and passes">
        <ul className="guide-cards">
          {g.tickets.map((t) => (
            <li key={t.name}>
              <strong>
                {t.name}: {t.price !== null ? price(t.price, t.currency) : "price not confirmed"}
              </strong>
              {t.notes && <span>{t.notes}</span>}
              <Verify of={t} date={r.meta.last_researched} />
            </li>
          ))}
        </ul>
        <Bullets items={g.passes} />
        {typeof country?.transit_pass === "string" && <p>{country.transit_pass}</p>}
        {typeof country?.train_tip === "string" && <p>{country.train_tip}</p>}
      </Panel>
    </>
  );
}

const BOOKING = { none: "No booking needed", recommended: "Book ahead if you can", required: "Booking required" } as const;

function SeeAndDo({ data }: { data: GuideData }) {
  const { record: r } = data;
  return (
    <>
      <Panel title="Top sights">
        <ol className="guide-cards guide-sights">
          {r.top_attractions.map((a) => (
            <li key={a.name}>
              <strong>{a.name}</strong>
              <span>{a.why}</span>
              <span>
                {a.price_note} · <span data-booking={a.booking}>{BOOKING[a.booking]}</span>
              </span>
              {a.student_tip && <span className="guide-if">Tip: {a.student_tip}</span>}
              <Verify of={a} date={r.meta.last_researched} />
            </li>
          ))}
        </ol>
      </Panel>
      <Panel title="Hidden gems">
        <Bullets items={r.hidden_gems} />
      </Panel>
    </>
  );
}

function FreeAndCheap({ data }: { data: GuideData }) {
  const { record: r, country } = data;
  return (
    <>
      <Panel title="Free and cheap">
        <Bullets items={r.free_and_cheap} />
      </Panel>
      <Panel title="Student discounts">
        <Bullets items={r.student_discounts} />
        {typeof country?.student_cards === "string" && <p>{country.student_cards}</p>}
      </Panel>
    </>
  );
}

function EatAndDrink({ data }: { data: GuideData }) {
  const { record: r, country } = data;
  const p = r.food_drink.typical_prices;
  return (
    <>
      <Panel title="Must try">
        <Bullets items={r.food_drink.must_try} />
      </Panel>
      <Panel title="Cheap eats, coffee and markets">
        <Facts
          rows={[
            ["Cheap eats", r.food_drink.cheap_eats.join("; ")],
            ["Coffee", r.food_drink.coffee.join("; ")],
            ["Markets", r.food_drink.markets.join("; ")],
          ]}
        />
      </Panel>
      <Panel title="Typical prices">
        <Facts
          rows={[
            ["Coffee", price(p.coffee, p.currency)],
            ["Beer", p.beer !== undefined ? price(p.beer, p.currency) : p.pint !== undefined ? `${price(p.pint, p.currency)} a pint` : null],
            ["Cheap meal", price(p.cheap_meal, p.currency)],
            ["Sit-down meal", price(p.sit_down_meal, p.currency)],
            ["Tipping", orCountry(r.practical.tipping, country?.tipping)],
            ["Opening hours", typeof country?.cultural_closures === "string" ? country.cultural_closures : null],
          ]}
        />
        <Verify of={p} date={r.meta.last_researched} />
      </Panel>
    </>
  );
}

function Nightlife({ data }: { data: GuideData }) {
  const { record: r, country } = data;
  const n = r.nightlife;
  const show = useSemester((s) => s.showCannabisLaws);
  const setShow = useSemester((s) => s.setShowCannabisLaws);
  // "See country rules." alone hands off to the country's text; anything after it is the city's own.
  const own = r.cannabis.summary.replace(/^see country rules[.:]?\s*/i, "").trim();
  const cannabis = own || country?.cannabis.summary || r.cannabis.summary;
  return (
    <>
      <Panel title="Where to go out">
        <ul className="guide-cards">
          {n.areas.map((a) => (
            <li key={a.name}>
              <strong>{a.name}</strong>
              <span>{a.vibe}</span>
            </li>
          ))}
        </ul>
        <Facts
          rows={[
            ["Hours", n.typical_hours],
            ["At the door", n.dress_code_note],
            ["Student nights", n.student_nights],
          ]}
        />
      </Panel>
      {n.venues.length > 0 && (
        <Panel title="Long-standing venues" note="Places open and close often. Check each one is still open before you go.">
          <ul className="guide-cards">
            {n.venues.map((v) => (
              <li key={v.name}>
                <strong>{v.name}</strong>
                <span>
                  {v.type}: {v.note}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      <Panel title="Laws & safety" note="General information, not legal advice. Laws change; check before you rely on this.">
        <Facts
          rows={[
            ["Drinking age", r.alcohol_rules.drinking_age],
            ["Drinking in public", r.alcohol_rules.public_drinking],
          ]}
        />
        <Verify of={r.alcohol_rules} date={r.meta.last_researched} />
        <p>
          Watch your drink being poured and keep it with you. If you or a friend feel suddenly unwell, tell the staff and call{" "}
          <strong className="mono">{r.safety.emergency}</strong>.
        </p>
        <div className="guide-toggle">
          <h3 className="guide-sub">Cannabis law</h3>
          <button type="button" className="chip" aria-pressed={show} onClick={() => setShow(!show)}>
            Show cannabis laws
          </button>
        </div>
        {show && (
          <>
            <Facts rows={[["Status", r.cannabis.status]]} />
            <p>{cannabis}</p>
            <Verify of={r.cannabis.verification === "verified" && !r.cannabis.source && !r.cannabis.sources && country ? country.cannabis : r.cannabis} date={r.meta.last_researched} />
          </>
        )}
      </Panel>
    </>
  );
}

function Trips({ data }: { data: GuideData }) {
  const { record: r, stubs } = data;
  const stubById = new Map(stubs.map((s) => [s.id, s]));
  return (
    <>
      <Panel title="Day trips">
        <ul className="guide-cards">
          {r.day_trips.map((d) => (
            <li key={d.name}>
              <strong>{d.name}</strong>
              <span>
                {d.minutes >= 90 ? `${Math.round((d.minutes / 60) * 10) / 10} hours` : `${d.minutes} min`} by {d.mode}
              </span>
              <span>{d.why}</span>
            </li>
          ))}
        </ul>
      </Panel>
      <Panel title="Weekend trips from here">
        <ul className="guide-cards">
          {r.weekend_trips_from_here.map((id) => {
            const city = CITIES[id];
            const stub = stubById.get(id);
            if (city)
              return (
                <li key={id}>
                  <Link href={`/city?id=${id}`}>
                    <strong>{city.name}</strong>
                  </Link>
                  <span>{city.kb?.tagline ?? city.country}</span>
                </li>
              );
            if (stub)
              return (
                <li key={id}>
                  <strong>{stub.name}</strong>
                  <span>{stub.tagline}</span>
                  <span>{stub.how_to_get_there}</span>
                </li>
              );
            return null;
          })}
        </ul>
      </Panel>
    </>
  );
}

function Events({ data }: { data: GuideData }) {
  const { record: r } = data;
  return (
    <Panel title="Events by month" note={`${r.events_verification}.`.replace(/\.\.$/, ".")}>
      <Facts rows={MONTHS.filter((m) => r.events_by_month[m]?.length).map((m): [string, ReactNode] => [m, r.events_by_month[m]!.join("; ")])} />
      <Facts rows={[["Busiest months", r.optimizer.crowd_peaks.join(", ")]]} />
    </Panel>
  );
}

function Practical({ data }: { data: GuideData }) {
  const { record: r, country } = data;
  const p = r.practical;
  const emergency = country ? Object.entries(country.emergency).map(([k, v]) => `${k.replace(/_/g, " ")}: ${v}`) : [];
  const health = r.health_notes ?? country?.health_notes;
  return (
    <>
      <Panel title="Rules and fines in 2026">
        <Bullets items={r.rules_and_fines_2026} />
      </Panel>
      <Panel title="Staying safe">
        <p>{r.safety.overall}</p>
        <Facts
          rows={[
            ["Emergency", <span className="mono" key="e">{r.safety.emergency}</span>],
            ["Other numbers", emergency.filter((e) => !e.startsWith("general")).join("; ")],
            ["Pickpockets work", r.safety.pickpocket_hotspots.join("; ")],
            ["After dark, take care", r.safety.areas_caution_night.join("; ")],
          ]}
        />
        <h3 className="guide-sub">Scams</h3>
        <Bullets items={r.safety.scams} />
        {health && (
          <>
            <h3 className="guide-sub">Health</h3>
            <p>{health}</p>
          </>
        )}
      </Panel>
      <Panel title="Day to day">
        <Facts
          rows={[
            ["Money", `${r.currency}. ${orCountry(p.cash_vs_card, country?.payments)}`],
            ["Tipping", orCountry(p.tipping, country?.tipping)],
            ["Tap water", orCountry(p.tap_water, country?.tap_water)],
            ["Plugs", p.plug],
            ["Phone", orCountry(p.sim_esim ?? "See country rules.", typeof country?.sim === "string" ? country.sim : undefined).replace(/^See country rules\.$/, "")],
            ["Closures", p.closures],
            ["Languages", r.languages.join(", ")],
            ["LGBTQ+", p.lgbtq],
            ["Accessibility", p.accessibility],
          ]}
        />
      </Panel>
      <Panel title="Etiquette">
        <Bullets items={r.etiquette} />
      </Panel>
    </>
  );
}

function Sources({ data }: { data: GuideData }) {
  const { record: r, country } = data;
  const listed = new Set(r.sources.map((s) => s.url));
  const fromFields = new Set<string>();
  const collect = (f: Sourced) => [...(f.source ? [f.source] : []), ...(f.sources ?? [])].forEach((u) => !listed.has(u) && fromFields.add(u));
  [...r.airport_to_center, ...r.getting_around.tickets, ...r.top_attractions, r.food_drink.typical_prices, r.cannabis, r.alcohol_rules, r.costs, r.costs.tourist_tax].forEach(collect);
  (r.events_sources ?? []).forEach((u) => !listed.has(u) && fromFields.add(u));
  if (country) [country.cannabis, country.entry_us_citizens].forEach(collect);
  const wiki = [...listed, ...fromFields].some((u) => /wikivoyage|wikipedia/.test(u));
  return (
    <>
      <Panel title="Sources" note={`Researched ${longDate(r.meta.last_researched)}.`}>
        <ul className="guide-sources">
          {r.sources.map((s) => (
            <li key={s.url}>
              <a href={s.url} target="_blank" rel="noreferrer noopener">
                {s.label}
              </a>
              <span>
                {host(s.url)}, read {longDate(s.accessed)}
              </span>
            </li>
          ))}
          {[...fromFields].map((u) => (
            <li key={u}>
              <a href={u} target="_blank" rel="noreferrer noopener">
                {host(u)}
              </a>
              <span>Cited on a fact in this guide</span>
            </li>
          ))}
        </ul>
        <p className="panel-note">
          Weather data by Open-Meteo.com, CC BY 4.0.
          {wiki ? " Includes information from Wikivoyage and Wikipedia contributors, CC BY-SA 4.0." : ""}
        </p>
      </Panel>
      {r.meta.verify_before_launch.length > 0 && (
        <Panel title="Still to check" note="Facts in this guide that have not been confirmed against a source.">
          <Bullets items={r.meta.verify_before_launch} />
        </Panel>
      )}
    </>
  );
}

const TAB_VIEW: Record<TabId, (p: { city: City; data: GuideData }) => ReactNode> = {
  overview: Overview,
  in: GettingIn,
  around: GettingAround,
  see: SeeAndDo,
  free: FreeAndCheap,
  eat: EatAndDrink,
  night: Nightlife,
  trips: Trips,
  events: Events,
  practical: Practical,
  sources: Sources,
};

function Advisory({ record, country }: { record: CityRecord; country: CountryRecord | null }) {
  const advisory = record.travel_advisory ?? country?.travel_advisory;
  if (!advisory || advisory.level < 3) return null;
  return (
    <p className="flag guide-advisory" role="alert">
      The US State Department rates this destination Level {advisory.level} ({advisory.level === 3 ? "reconsider travel" : "do not travel"}), as checked on{" "}
      {longDate(advisory.checked_on)}.{" "}
      <a href={advisory.url} target="_blank" rel="noreferrer noopener">
        Read the advisory
      </a>
    </p>
  );
}

function Guide({ city }: { city: City }) {
  const state = useGuide(city.id, city.kbStatus !== "stub");
  const [tab, setTab] = useState<TabId>("overview");
  const tabs = useRef<HTMLDivElement>(null);
  const status = STATUS[city.kbStatus ?? "stub"];
  const View = TAB_VIEW[tab];

  const onKey = (e: React.KeyboardEvent) => {
    const i = TABS.findIndex(([id]) => id === tab);
    const to = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? TABS.length - 1 : -1;
    if (to < 0 || to >= TABS.length || to === i) return;
    e.preventDefault();
    setTab(TABS[to][0]);
    tabs.current?.querySelectorAll<HTMLButtonElement>("[role=tab]")[to]?.focus();
  };

  return (
    <div className="page-body guide">
      <header className="page-head guide-head">
        <p className="guide-crumb">
          <Link href="/city">Cities</Link> / {city.region}
        </p>
        <h1 className="sheet-title">{city.name}</h1>
        <p className="sheet-lede">{city.kb?.tagline ?? `${city.country}. ${status.note}`}</p>
        <p className="guide-status" data-status={city.kbStatus ?? "stub"}>
          <i aria-hidden="true" />
          <strong>{status.label}</strong>
          {city.kb && <span>Updated {longDate(city.kb.lastResearched)}</span>}
        </p>
        {city.kb && <p className="panel-note">{status.note}</p>}
        {city.kb && city.kb.quality < 50 && <p className="flag">Limited info. This guide is thin; treat it as a starting point.</p>}
        <AddToWishlist city={city} />
      </header>

      {state.status === "stub" && (
        <section className="sheet panel">
          <h2 className="panel-title">This guide is being researched</h2>
          <p>You can still add {city.name} to your wishlist and rank it. Until the guide is written, the planner assumes a 2-day minimum stay and a mid-range budget.</p>
          {city.rainDays && (
            <p>
              {weatherSummary({ high: city.highs, low: city.highs, rain_days: city.rainDays, sun_hours: [] })} <span className="panel-note">Averages for 2021 to 2025, from Open-Meteo.</span>
            </p>
          )}
        </section>
      )}
      {state.status === "loading" && <section className="sheet panel" aria-busy="true" />}
      {state.status === "error" && (
        <section className="sheet panel">
          <p className="empty">This guide could not be loaded. Check your connection and try again.</p>
        </section>
      )}

      {state.status === "ready" && (
        <>
          <Advisory record={state.data.record} country={state.data.country} />
          <div className="guide-tabs" role="tablist" aria-label={`${city.name} guide`} ref={tabs} onKeyDown={onKey}>
            {TABS.map(([id, label]) => (
              <button key={id} type="button" role="tab" id={`tab-${id}`} aria-selected={tab === id} aria-controls="guide-panel" tabIndex={tab === id ? 0 : -1} onClick={() => setTab(id)}>
                {label}
              </button>
            ))}
          </div>
          <div id="guide-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className="guide-panels" tabIndex={0}>
            <View city={city} data={state.data} />
          </div>
        </>
      )}
    </div>
  );
}

/** Every KB city, by region, with a search box. */
function Browse() {
  const [query, setQuery] = useState("");
  const hits = useMemo(() => searchCities(query, KB_INDEX, { limit: 12 }).map((h) => CITIES[h.city.id]), [query]);
  const written = CITY_LIST.filter((c) => c.kbStatus !== "stub").length;
  const row = (c: City) => (
    <li key={c.id}>
      <Link href={`/city?id=${c.id}`} className="guide-city" data-status={c.kbStatus}>
        <strong>{c.name}</strong>
        <span>{c.kbStatus === "stub" ? "Researching…" : c.kb?.tagline}</span>
      </Link>
    </li>
  );
  return (
    <div className="page-body guide">
      <header className="page-head">
        <h1 className="sheet-title">Cities</h1>
        <p className="sheet-lede">
          {CITY_LIST.length} study-abroad cities. {written} have a full guide so far; the rest are being researched.
        </p>
      </header>
      <label className="field guide-search">
        <span>Find a city</span>
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Lisbon, Praha, Amalfi…" autoComplete="off" spellCheck={false} />
      </label>
      {query.trim() ? (
        <section className="sheet panel" aria-label={`Cities matching ${query.trim()}`}>
          {hits.length ? <ul className="guide-cities">{hits.map(row)}</ul> : <p className="empty">No match for &ldquo;{query.trim()}&rdquo;.</p>}
        </section>
      ) : (
        REGIONS.map((region) => (
          <section key={region} className="sheet panel" aria-labelledby={`r-${region}`}>
            <h2 id={`r-${region}`} className="panel-title">
              {region}
            </h2>
            <ul className="guide-cities">{CITY_LIST.filter((c) => c.region === region).map(row)}</ul>
          </section>
        ))
      )}
    </div>
  );
}

/** City guides: `/city` lists every city, `/city?id=rome` opens one. */
export function CityGuidePage() {
  const ready = useAppReady();
  const id = useSearchParams().get("id");
  const semester = useSemester((s) => s.semester);
  const home = semester ? CITIES[semester.cityId] : null;
  const city = id ? CITIES[id] : null;

  return (
    <main className="page" aria-busy={!ready}>
      <TopBar clock={home ? { city: home.name, timeZone: home.tz } : undefined} links={LINKS} />
      {id && !city ? (
        <div className="page-body guide">
          <p className="empty">
            There is no city called &ldquo;{id}&rdquo; here. <Link href="/city">See every city</Link>.
          </p>
        </div>
      ) : city ? (
        <Guide key={city.id} city={city} />
      ) : (
        <Browse />
      )}
    </main>
  );
}
