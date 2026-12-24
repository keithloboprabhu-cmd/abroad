"use client";

import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { CityRecord, CountryRecord, Verification } from "@kb/schema";
import { CITIES, CITY_LIST, KB_INDEX, REGIONS } from "@/data/cities";
import { weatherSummary } from "@/kb/climate";
import { KB_YEAR, monthNumbers, newsOf, rulesOf, spanMonths } from "@/kb/record";
import { searchCities } from "@/kb/search";
import { useGuide, type GuideData } from "@/kb/useGuide";
import { useCityPlaces } from "@/kb/usePlaces";
import { WISH_TIERS, tierOf, tripCityIds, type City, type Place, type PlaceCategory, type WishTier, type WishlistItem } from "@/lib/model";
import { describeDay, parseHours } from "@/lib/openingHours";
import { useSemester } from "@/lib/store";
import { CityMap, type MapPin } from "./map/CityMap";
import { CATEGORY_LABEL, Glyph } from "./map/glyphs";
import { navFrom } from "./nav";
import { ReportIssue } from "./ReportIssue";
import { Sheet, TopicSwitch } from "./Sheet";
import { TagBoard, TagLink, type TagDef } from "./Tags";
import { Tabs } from "./Tabs";
import { WishlistEditor } from "./WishlistEditor";
import { TopBar } from "./TopBar";
import { useAppReady } from "./useAppReady";
import { useDocumentTitle } from "./useDocumentTitle";
import "./app.css";
import "./ui.css";
import "./schedule.css";
import "./trip.css";
import "./wishlist.css";
import "./guide.css";
import "./plan.css";

const LINKS = navFrom("/city");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
const TIER_LABEL: Record<WishTier, string> = { must: "Must", want: "Want", maybe: "Maybe" };

const STATUS: Record<NonNullable<City["kbStatus"]>, { label: string; note: string }> = {
  verified: { label: "Verified by Abroad!", note: "Every price, tax and rule here was checked against a source." },
  auto_researched: { label: "Auto-researched", note: "From open sources and general knowledge. Some facts are not checked yet; each one says so." },
  needs_review: { label: "Being checked", note: "Parts of this guide have been flagged and are under review." },
  stub: { label: "Researching…", note: "This guide is not written yet." },
};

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
/** When each of the guide's sources was read, so a fact shows the day it was checked. */
const SourceDates = createContext<ReadonlyMap<string, string>>(new Map());

/** `date` is the fallback when none of the fact's sources says when it was read. */
function Verify({ of, date: fallback }: { of: Sourced; date: string }) {
  const read = useContext(SourceDates);
  if (!of.verification) return null;
  const v = VERIFY[of.verification];
  const links = [...(of.source ? [of.source] : []), ...(of.sources ?? [])];
  const date =
    links
      .map((u) => read.get(u))
      .filter((d): d is string => Boolean(d))
      .sort()
      .at(-1) ?? fallback;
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
            ["Give it", stayText(r.optimizer.min_stay_days)],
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

      {newsOf(r).length > 0 && (
        <Panel title={`New in ${KB_YEAR}`}>
          <Bullets items={newsOf(r)} />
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
        <details className="fold">
          <summary>Schengen stays and border checks</summary>
          <p>{schengen.rule_90_180}</p>
          <Facts
            rows={[
              ["Border checks (EES)", schengen.ees.status],
              ["Travel authorisation (ETIAS)", schengen.etias.status],
            ]}
          />
          <Verify of={schengen.etias} date={r.meta.last_researched} />
        </details>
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
        <Short total={r.airport_to_center.length} limit={3} noun="ways in">
          <ul className="guide-cards">
            {r.airport_to_center.map((t, i) => (
              <li key={i}>
                <strong>
                  <span className="mono">{t.from_iata}</span> by {t.mode}: {t.route}
                </strong>
                <span>
                  {[t.to && `To ${t.to}`, t.minutes !== null && `${t.minutes} min`, t.price !== null ? price(t.price, t.currency) : "price not confirmed"]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
                {t.notes && <span>{t.notes}</span>}
                <Verify of={t} date={r.meta.last_researched} />
              </li>
            ))}
          </ul>
        </Short>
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
  const n = data.record.nightlife;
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
    </>
  );
}

/** Laws & safety: always on the page, never folded away, headed as general information. */
function Laws({ data }: { data: GuideData }) {
  const { record: r, country } = data;
  const show = useSemester((s) => s.showCannabisLaws);
  const setShow = useSemester((s) => s.setShowCannabisLaws);
  // "See country rules." alone hands off to the country's text; anything after it is the city's own.
  const own = r.cannabis.summary.replace(/^see country rules[.:]?\s*/i, "").trim();
  const cannabis = own || country?.cannabis.summary || r.cannabis.summary;
  return (
    <Panel title="Laws & safety" note="General information, not legal advice. Laws change; check before you rely on this.">
      <Facts
        rows={[
          ["Drinking age", r.alcohol_rules.drinking_age],
          ["Drinking in public", r.alcohol_rules.public_drinking],
        ]}
      />
      <Verify of={r.alcohol_rules} date={r.meta.last_researched} />
      <p>
        Watch your drink being poured and keep it with you. If you or a friend feel suddenly unwell, tell the staff and call <strong className="mono">{r.safety.emergency}</strong>.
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
          <Verify
            of={r.cannabis.verification === "verified" && !r.cannabis.source && !r.cannabis.sources && country ? country.cannabis : r.cannabis}
            date={r.meta.last_researched}
          />
        </>
      )}
    </Panel>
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
      <Panel title={`Rules and fines in ${KB_YEAR}`}>
        <Bullets items={rulesOf(r)} />
      </Panel>
      <Panel title="Staying safe">
        <p>{r.safety.overall}</p>
        <Facts
          rows={[
            [
              "Emergency",
              <span className="mono" key="e">
                {r.safety.emergency}
              </span>,
            ],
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
  [...r.airport_to_center, ...r.getting_around.tickets, ...r.top_attractions, r.food_drink.typical_prices, r.cannabis, r.alcohol_rules, r.costs, r.costs.tourist_tax].forEach(
    collect,
  );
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

/** Month numbers as short runs: [4, 5, 9, 10] → "Apr–May, Sep–Oct". */
function monthRuns(months: number[]): string {
  const set = [...new Set(months)].sort((a, b) => a - b);
  const runs: [number, number][] = [];
  for (const m of set) {
    const last = runs[runs.length - 1];
    if (last && m === last[1] + 1) last[1] = m;
    else runs.push([m, m]);
  }
  return runs.map(([a, b]) => (a === b ? MONTHS[a - 1] : `${MONTHS[a - 1]}–${MONTHS[b - 1]}`)).join(", ");
}

/** "1 day", "2 days". */
const stayText = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

/** The guide's numbers on a luggage tag: what a trip here takes. */
function KeyFacts({ city, data }: { city: City; data: GuideData }) {
  const r = data.record;
  const c = r.costs;
  const transfer = r.airport_to_center.find((t) => t.price !== null && t.minutes !== null) ?? r.airport_to_center[0];
  const best = monthRuns(monthNumbers(r.seasonality.best_months));
  const facts: [string, ReactNode, string?][] = [
    ["Give it", stayText(r.optimizer.min_stay_days), r.optimizer.min_stay_days === 1 ? "Pair it with a city nearby" : undefined],
    ["A day here", price(c.daily_budget, c.currency), "All in, with a hostel bed"],
    ["Hostel bed", `${price(c.hostel_bed[0], c.currency)}–${price(c.hostel_bed[1], c.currency).replace(/^[^\d]*/, "")}`, "A night"],
    ["Best months", best || "Any time", city.rainDays ? undefined : undefined],
    ...(transfer
      ? [
          [
            `From ${transfer.from_iata}`,
            [transfer.minutes !== null ? `${transfer.minutes} min` : null, transfer.price !== null ? price(transfer.price, transfer.currency) : null].filter(Boolean).join(", ") ||
              transfer.mode,
            `By ${transfer.mode}`,
          ] as [string, ReactNode, string?],
        ]
      : []),
  ];
  return (
    <dl className="gx-tag" aria-label={`${city.name} at a glance`}>
      {facts.map(([label, value, sub]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>
            <strong>{value}</strong>
            {sub && <span>{sub}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Explore the city's places on a real map; the card says why each one is worth it. */
function ExploreMap({ city, selected, onSelect }: { city: City; selected: string | null; onSelect: (id: string | null) => void }) {
  const placesState = useCityPlaces(city);
  const [filter, setFilter] = useState("all");
  const trip = useSemester((s) => s.trips.find((t) => tripCityIds(t).includes(city.id) && t.status !== "done"));
  const windows = useSemester((s) => s.windows);
  const tripWindow = trip ? windows.find((w) => w.id === trip.windowId) : undefined;
  const FILTERS: [string, string, PlaceCategory[]][] = [
    ["all", "Everything", []],
    ["see", "Sights", ["sight", "museum"]],
    ["out", "Parks & views", ["park", "view"]],
    ["eat", "Food & coffee", ["food", "market", "cafe"]],
    ["night", "Nights out", ["night"]],
  ];
  const cats = FILTERS.find(([id]) => id === filter)![2];
  const visible = placesState.places.filter((p) => p.category !== "area" && (cats.length === 0 || cats.includes(p.category)));
  const pins: MapPin[] = visible.map((p) => ({ id: p.id, lat: p.lat, lon: p.lon, name: p.name, category: p.category }));
  const sel = selected ? placesState.places.find((p) => p.id === selected) : undefined;
  const today = new Date().toISOString().slice(0, 10);
  const hours = sel ? parseHours(sel.hours) : null;

  if (placesState.status === "ready" && placesState.places.length === 0) return null;
  return (
    <section id="map" className="gx-section gx-mapsec" aria-labelledby="gx-map-title">
      <div className="gx-mapbar">
        <h2 id="gx-map-title" className="gx-h2">
          {city.name} on the map
        </h2>
        <div className="chips" role="radiogroup" aria-label="Kind of place to show">
          {FILTERS.map(([id, label]) => (
            <button key={id} type="button" role="radio" className="chip" aria-checked={filter === id} onClick={() => setFilter(id)}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="gx-mapbox">
        <CityMap
          className="gx-map"
          center={{ lat: city.lat, lon: city.lon }}
          pins={pins}
          selectedId={selected}
          onSelect={onSelect}
          fitKey={`${city.id}:${placesState.status}`}
          label={`Map of ${city.name}: ${visible.length} places from this guide`}
        />
        {sel && (
          <div className="plan-card gx-card" role="dialog" aria-label={sel.name}>
            <div className="plan-card-head">
              <span className="plan-glyph" data-cat={sel.category}>
                <Glyph category={sel.category} />
              </span>
              <div>
                <h3>{sel.name}</h3>
                <p className="plan-card-kind">{CATEGORY_LABEL[sel.category]}</p>
              </div>
              <button type="button" className="icon-btn" onClick={() => onSelect(null)} aria-label="Close">
                <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                  <path d="m4 4 8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
                </svg>
              </button>
            </div>
            {sel.why && <p className="plan-card-why">{sel.why}</p>}
            {sel.priceNote && <p className="plan-card-meta">{sel.priceNote}</p>}
            {hours && <p className="plan-card-meta">Today: {describeDay(hours, today).toLowerCase()}.</p>}
            <div className="plan-card-actions">
              {tripWindow && (
                <Link className="btn btn-primary btn-small" href={`/trip?w=${tripWindow.id}`}>
                  Plan it into your trip
                </Link>
              )}
              <a className="text-link" href={sel.link} target="_blank" rel="noopener noreferrer">
                More on {sel.source}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </div>
          </div>
        )}
      </div>
      <p className="panel-note">
        {placesState.places.length
          ? `${visible.length} places from this guide, located with OpenStreetMap and Wikidata.${tripWindow ? "" : " Add the city to a trip to plan your days hour by hour."}`
          : "Loading the map…"}
      </p>
    </section>
  );
}

/** One section of the guide: a short lead the eye can take in, the full sourced detail one tap away. */
/**
 * A long list shows its first few items and a Show all button. Hidden items
 * leave the page (and the screen-reader tree) until asked for.
 */
function Short({ total, limit, noun, children }: { total: number; limit: 3 | 4 | 6; noun: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const folds = total > limit;
  return (
    <div className="gx-short" data-limit={limit} data-open={!folds || open}>
      {children}
      {folds && (
        <button type="button" className="btn btn-quiet btn-small gx-short-btn" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? `Show fewer ${noun}` : `Show all ${total} ${noun}`}
        </button>
      )}
    </div>
  );
}

function Section({ id, title, lede, children, details }: { id: string; title: string; lede?: ReactNode; children: ReactNode; details?: ReactNode }) {
  return (
    <section id={id} className="gx-section" aria-labelledby={`gx-${id}-title`}>
      <h2 id={`gx-${id}-title`} className="gx-h2">
        {title}
      </h2>
      {lede && <p className="gx-lede">{lede}</p>}
      {children}
      {details && (
        <details className="gx-more">
          <summary>All details and sources</summary>
          <div className="gx-more-body">{details}</div>
        </details>
      )}
    </section>
  );
}

function SeeSection({ data, places, onShow }: { data: GuideData; places: Place[]; onShow: (id: string) => void }) {
  const r = data.record;
  const pinFor = (name: string) => places.find((p) => p.guideName === name || p.name === name);
  return (
    <Section
      id="see"
      title="See & do"
      lede={`${r.top_attractions.length} sights worth your time, then the places most visitors miss.`}
      details={
        <>
          <SeeAndDo data={data} />
          <FreeAndCheap data={data} />
        </>
      }
    >
      <Short total={r.top_attractions.length} limit={4} noun="sights">
        <ol className="gx-sights">
          {r.top_attractions.map((a, i) => {
            const pin = pinFor(a.name);
            return (
              <li key={a.name}>
                <span className="gx-rank mono" aria-hidden="true">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <div>
                  <h3>{a.name}</h3>
                  <p>{a.why}</p>
                  <p className="gx-meta">
                    <span data-booking={a.booking}>{BOOKING[a.booking]}</span>
                    {a.price_note && <span>{a.price_note}</span>}
                  </p>
                  {pin && (
                    <button type="button" className="gx-show" onClick={() => onShow(pin.id)}>
                      Show on the map
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </Short>
      <div className="gx-pair">
        <div>
          <h3 className="guide-sub">Hidden gems</h3>
          <Bullets items={r.hidden_gems} />
        </div>
        <div>
          <h3 className="guide-sub">Free and cheap</h3>
          <Bullets items={r.free_and_cheap.slice(0, 4)} />
        </div>
      </div>
    </Section>
  );
}

function StaySection({ data }: { data: GuideData }) {
  const r = data.record;
  const c = r.costs;
  const range = ([lo, hi]: [number, number]) => `${price(lo, c.currency)}–${price(hi, c.currency).replace(/^[^\d]*/, "")}`;
  return (
    <Section id="stay" title="Where to stay" lede={`Hostel beds run ${range(c.hostel_bed)} a night; a budget hotel ${range(c.budget_hotel)}.`}>
      <Short total={r.neighborhoods.length} limit={3} noun="neighborhoods">
        <ul className="gx-hoods">
          {r.neighborhoods.map((n) => (
            <li key={n.name}>
              <h3>{n.name}</h3>
              <p>{n.vibe}</p>
              <p className="gx-if">Stay here if {n.stay_here_if.replace(/^you /i, "you ")}</p>
            </li>
          ))}
        </ul>
      </Short>
      <p className="gx-tax">
        <strong>Tourist tax.</strong> {c.tourist_tax.summary} <Verify of={c.tourist_tax} date={r.meta.last_researched} />
      </p>
    </Section>
  );
}

function EatSection({ data }: { data: GuideData }) {
  const r = data.record;
  const p = r.food_drink.typical_prices;
  const board: [string, number | undefined][] = [
    ["Coffee", p.coffee],
    [p.beer !== undefined ? "Beer" : "Pint", p.beer ?? p.pint],
    ["Cheap meal", p.cheap_meal],
    ["Sit-down dinner", p.sit_down_meal],
  ];
  return (
    <Section id="eat" title="Eat & drink" lede="What to order, and what it costs." details={<EatAndDrink data={data} />}>
      <ul className="gx-dishes" aria-label="Must try">
        {r.food_drink.must_try.map((d) => (
          <li key={d}>{d}</li>
        ))}
      </ul>
      <dl className="gx-board" aria-label="Typical prices">
        {board
          .filter(([, v]) => v !== undefined)
          .map(([label, v]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd className="mono">{price(v!, p.currency)}</dd>
            </div>
          ))}
      </dl>
      <div className="gx-pair">
        <div>
          <h3 className="guide-sub">Cheap eats</h3>
          <Bullets items={r.food_drink.cheap_eats} />
        </div>
        <div>
          <h3 className="guide-sub">Markets and coffee</h3>
          <Bullets items={[...r.food_drink.markets, ...r.food_drink.coffee]} />
        </div>
      </div>
    </Section>
  );
}

function AroundSection({ data }: { data: GuideData }) {
  const r = data.record;
  const g = r.getting_around;
  const ticket = g.tickets.find((t) => t.price !== null) ?? g.tickets[0];
  return (
    <Section
      id="around"
      title="Getting in and around"
      lede={g.transit_summary}
      details={
        <>
          <GettingIn data={data} />
          <GettingAround data={data} />
        </>
      }
    >
      <ul className="gx-routes">
        {r.airport_to_center.slice(0, 3).map((t, i) => (
          <li key={i}>
            <span className="gx-iata mono">{t.from_iata}</span>
            <div>
              <h3>
                {t.mode[0].toUpperCase() + t.mode.slice(1)}: {t.route}
              </h3>
              <p>
                {[t.to && `To ${t.to}`, t.minutes !== null && `${t.minutes} min`, t.price !== null ? price(t.price, t.currency) : "price not confirmed"]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
          </li>
        ))}
      </ul>
      <Facts
        rows={[
          ["A ride in town", ticket ? `${ticket.price !== null ? price(ticket.price, ticket.currency) : "Price not confirmed"} (${ticket.name})` : null],
          ["Tap to pay", g.pay_contactless ? "Yes, with a card or phone" : "No, buy a ticket first"],
          ["Walkable?", `${g.walkability} out of 5`],
          ["After midnight", g.night_transport],
        ]}
      />
    </Section>
  );
}

function NightSection({ data }: { data: GuideData }) {
  const n = data.record.nightlife;
  return (
    <Section id="night" title="Nights out" lede={n.typical_hours} details={<Nightlife data={data} />}>
      <Short total={n.areas.length} limit={3} noun="areas">
        <ul className="gx-hoods">
          {n.areas.map((a) => (
            <li key={a.name}>
              <h3>{a.name}</h3>
              <p>{a.vibe}</p>
            </li>
          ))}
        </ul>
      </Short>
      {n.student_nights && <p className="gx-tax">{n.student_nights}</p>}
    </Section>
  );
}

function KnowSection({ data }: { data: GuideData }) {
  const { record: r, country } = data;
  const p = r.practical;
  const tiles: [string, string][] = [
    ["Money", `${r.currency}. ${orCountry(p.cash_vs_card, country?.payments)}`],
    ["Tipping", orCountry(p.tipping, country?.tipping)],
    ["Tap water", orCountry(p.tap_water, country?.tap_water)],
    ["Plugs", p.plug],
    ["Emergency", r.safety.emergency],
    ["Safety", r.safety.overall],
    ["Closures", p.closures],
  ];
  const entry = r.entry_us_citizens ?? country?.entry_us_citizens;
  return (
    <Section
      id="know"
      title="Need to know"
      details={
        <>
          <Practical data={data} />
          <EntryRules data={data} />
        </>
      }
    >
      <dl className="gx-tiles">
        {tiles
          .filter(([, v]) => v)
          .map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
      </dl>
      {entry && (
        <p className="gx-tax">
          <strong>Entry for US citizens.</strong> {entry.summary}
        </p>
      )}
      <details className="fold">
        <summary>
          Laws and fines <span className="fold-meta">drinking age {r.alcohol_rules.drinking_age}, drinking in public, cannabis</span>
        </summary>
        <Laws data={data} />
      </details>
      {r.safety.scams.length > 0 && (
        <details className="fold">
          <summary>
            Scams to know <span className="fold-meta">{r.safety.scams.length === 1 ? "1 to watch for" : `${r.safety.scams.length} to watch for`}</span>
          </summary>
          <Bullets items={r.safety.scams} />
        </details>
      )}
    </Section>
  );
}

/** The year at a glance: one bar per month, its height the average high, marked best, shoulder or take care. */
function WhenSection({ city, data }: { city: City; data: GuideData }) {
  const r = data.record;
  const best = new Set(monthNumbers(r.seasonality.best_months));
  const shoulder = new Set(monthNumbers(r.seasonality.shoulder));
  const avoid = new Set(r.seasonality.avoid_or_caution.flatMap((a) => spanMonths(a.month) ?? []));
  const hi = Math.max(...city.highs, 1);
  const lo = Math.min(...city.highs, 0);
  const state = (m: number) => (avoid.has(m) ? "avoid" : best.has(m) ? "best" : shoulder.has(m) ? "shoulder" : "off");
  const LABEL = { best: "Best", shoulder: "Shoulder", avoid: "Take care", off: "Quiet" } as const;
  return (
    <Section id="when" title="When to go" lede={r.seasonality.weather_summary} details={<Events data={data} />}>
      <figure className="gx-year">
        <ol aria-label="Average high and season, month by month">
          {city.highs.map((h, i) => {
            const m = i + 1;
            const st = state(m);
            return (
              <li
                key={m}
                data-state={st}
                aria-label={`${MONTHS[i]}: ${Math.round(h)}°C, ${LABEL[st].toLowerCase()}${city.rainDays ? `, ${Math.round(city.rainDays[i])} rainy days` : ""}`}
              >
                <span className="gx-temp mono">{Math.round(h)}°</span>
                <span className="gx-bar" style={{ height: `${18 + ((h - lo) / Math.max(1, hi - lo)) * 62}%` }} />
                <span className="gx-month">{MONTHS[i][0]}</span>
              </li>
            );
          })}
        </ol>
        <figcaption className="gx-key">
          <span data-state="best">Best</span>
          <span data-state="shoulder">Shoulder</span>
          <span data-state="avoid">Take care</span>
          <span className="panel-note">Average highs, 2021 to 2025, Open-Meteo.</span>
        </figcaption>
      </figure>
      {r.seasonality.avoid_or_caution.map((a) => (
        <p key={a.month} className="gx-tax">
          <strong>{a.month}.</strong> {a.why}
        </p>
      ))}
    </Section>
  );
}

function TripsSection({ data }: { data: GuideData }) {
  const r = data.record;
  return (
    <Section id="trips" title="Day trips and weekends" details={<Trips data={data} />}>
      <Short total={r.day_trips.length} limit={3} noun="day trips">
        <ul className="gx-hoods">
          {r.day_trips.map((d) => (
            <li key={d.name}>
              <h3>{d.name}</h3>
              <p>{d.why}</p>
              <p className="gx-if mono">
                {d.minutes >= 90 ? `${Math.round((d.minutes / 60) * 10) / 10} h` : `${d.minutes} min`} by {d.mode}
              </p>
            </li>
          ))}
        </ul>
      </Short>
    </Section>
  );
}

/** The guide's recent changes, newest first, from its version history. */
function WhatChanged({ cityId }: { cityId: string }) {
  const [entries, setEntries] = useState<{ date: string; notes: string[] }[] | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`/kb/changes/${cityId}.json`)
      .then((res) => (res.ok ? res.json() : []))
      .catch(() => [])
      .then((list) => live && setEntries(list));
    return () => {
      live = false;
    };
  }, [cityId]);
  if (!entries?.length) return null;
  return (
    <Panel title="What changed">
      <ol className="gx-changes">
        {entries.map((e) => (
          <li key={e.date + e.notes[0]}>
            <time dateTime={e.date}>{longDate(e.date)}</time>
            <Bullets items={e.notes} />
          </li>
        ))}
      </ol>
    </Panel>
  );
}

const TOPICS = [
  { id: "see", label: "See & do" },
  { id: "stay", label: "Where to stay" },
  { id: "eat", label: "Eat & drink" },
  { id: "around", label: "Getting around" },
  { id: "night", label: "Nights out" },
  { id: "know", label: "Need to know" },
  { id: "when", label: "When to go" },
  { id: "trips", label: "Day trips" },
  { id: "about", label: "About this guide" },
] as const;
type Topic = (typeof TOPICS)[number]["id"];
const isTopic = (v: string | null): v is Topic => TOPICS.some((t) => t.id === v);
const tripTime = (minutes: number) => (minutes >= 90 ? `${Math.round((minutes / 60) * 10) / 10} h` : `${minutes} min`);

/** Each topic's headline answer, taken straight from the guide's own numbers. */
function guideTags(city: City, data: GuideData): TagDef[] {
  const r = data.record;
  const c = r.costs;
  const p = r.food_drink.typical_prices;
  const g = r.getting_around;
  const ride = g.tickets.find((t) => t.price !== null);
  const best = monthRuns(monthNumbers(r.seasonality.best_months));
  const caution = r.seasonality.avoid_or_caution[0];
  const trip = r.day_trips[0];
  const area = r.nightlife.areas[0];
  const bed = `${price(c.hostel_bed[0], c.currency)}–${price(c.hostel_bed[1], c.currency).replace(/^[^\d]*/, "")}`;
  const tags: (TagDef | null)[] = [
    {
      id: "see",
      label: "See & do",
      answer: `${r.top_attractions.length} sights`,
      sub: r.top_attractions
        .slice(0, 2)
        .map((a) => a.name)
        .join(", "),
      icon: "see",
      accent: "coral",
    },
    r.neighborhoods[0]
      ? { id: "stay", label: "Where to stay", answer: r.neighborhoods[0].name, sub: `Beds ${bed} a night. ${r.neighborhoods.length} areas compared.`, icon: "bed", accent: "lilac" }
      : null,
    {
      id: "eat",
      label: "Eat & drink",
      answer: p.cheap_meal !== undefined ? price(p.cheap_meal, p.currency) : (r.food_drink.must_try[0] ?? "What to order"),
      sub: p.cheap_meal !== undefined ? `A cheap meal. Try ${r.food_drink.must_try[0] ?? "the local dishes"}.` : undefined,
      icon: "eat",
      accent: "sunflower",
    },
    {
      id: "around",
      label: "Getting around",
      answer: ride ? price(ride.price!, ride.currency) : `${g.walkability} of 5`,
      sub: ride ? `A ride in town. Walkable ${g.walkability} of 5.` : "for walking",
      icon: "move",
      accent: "sky",
    },
    area ? { id: "night", label: "Nights out", answer: area.name, sub: r.nightlife.typical_hours, icon: "night", accent: "blue" } : null,
    { id: "know", label: "Need to know", answer: r.safety.emergency, sub: "Emergency number. Money, laws and safety inside.", icon: "know", accent: "mint" },
    {
      id: "when",
      label: "When to go",
      answer: best || "Any time",
      sub: caution ? `Take care: ${caution.month}` : r.seasonality.weather_summary,
      icon: "when",
      accent: "sunflower",
    },
    trip
      ? {
          id: "trips",
          label: "Day trips",
          answer: `${r.day_trips.length} day trips`,
          sub: `${trip.name}, ${tripTime(trip.minutes)} by ${trip.mode}`,
          icon: "trips",
          accent: "mint",
        }
      : null,
  ];
  return tags.filter((t): t is TagDef => t !== null);
}

/**
 * The guide's practical sections for a trip you have planned: how to get in
 * from the airport, how to get around, the rules and staying safe. Shown at
 * the end of planning a trip, once the bookings and days are done.
 */
export function TripTips({ city }: { city: City }) {
  const state = useGuide(city.id, city.kbStatus !== "stub");
  const [tab, setTab] = useState<"in" | "around" | "rules">("in");
  return (
    <section className="sheet panel trip-tips" aria-labelledby="tips-title">
      <h2 id="tips-title" className="panel-title">
        Good to know in {city.name}
      </h2>
      {state.status === "loading" ? (
        <p className="panel-note">Loading the guide…</p>
      ) : state.status !== "ready" ? (
        <p className="panel-note">There is no researched guide for {city.name} yet.</p>
      ) : (
        <Tabs
          label={`Tips for ${city.name}`}
          value={tab}
          onChange={setTab}
          tabs={[
            { id: "in", label: "Arriving" },
            { id: "around", label: "Getting around" },
            { id: "rules", label: "Rules and safety" },
          ]}
        >
          {tab === "in" ? (
            <GettingIn data={state.data} />
          ) : tab === "around" ? (
            <GettingAround data={state.data} />
          ) : (
            <>
              <Practical data={state.data} />
              <Laws data={state.data} />
            </>
          )}
        </Tabs>
      )}
      <Link className="text-link" href={`/city?id=${city.id}`}>
        Read the full {city.name} guide
      </Link>
    </section>
  );
}

function Guide({ city }: { city: City }) {
  useDocumentTitle(`${city.name} guide`);
  const state = useGuide(city.id, city.kbStatus !== "stub");
  const placesState = useCityPlaces(city);
  const [selected, setSelected] = useState<string | null>(null);
  const status = STATUS[city.kbStatus ?? "stub"];
  const router = useRouter();
  const params = useSearchParams();
  const raw = params.get("topic");
  const topic: Topic | null = isTopic(raw) ? raw : null;
  // Opening a topic adds a history entry, so Back closes the drawer.
  const pushed = useRef(false);
  const openTopic = (t: Topic, how: "push" | "replace" = "push") => {
    if (how === "push" && !topic) pushed.current = true;
    router[topic ? "replace" : how](`/city?id=${city.id}&topic=${t}`, { scroll: false });
  };
  // Closing undoes the entry the drawer added; a link that opened straight onto a topic just drops it.
  const closeTopic = () => {
    if (pushed.current) {
      pushed.current = false;
      router.back();
    } else router.replace(`/city?id=${city.id}`, { scroll: false });
  };

  const showOnMap = (id: string) => {
    closeTopic();
    setSelected(id);
    requestAnimationFrame(() =>
      document.getElementById("map")?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }),
    );
  };

  return (
    <div className="page-body guide gx">
      <header className="gx-hero">
        <p className="guide-crumb">
          <Link href="/city">Cities</Link> / {city.region}
        </p>
        <h1 className="gx-name">{city.name}</h1>
        <p className="gx-tagline">{city.kb?.tagline ?? `${city.country}. ${status.note}`}</p>
        <div className="gx-hero-row">
          <p className="guide-status" data-status={city.kbStatus ?? "stub"} title={status.note}>
            <i aria-hidden="true" />
            <strong>{status.label}</strong>
            {city.kb && <span>Updated {longDate(city.kb.lastResearched)}</span>}
          </p>
          <AddToWishlist city={city} />
        </div>
        {city.kb && city.kb.quality < 50 && <p className="flag">Limited info. This guide is thin; treat it as a starting point.</p>}
        {state.status === "ready" && <KeyFacts city={city} data={state.data} />}
      </header>

      {state.status === "stub" && (
        <section className="sheet panel">
          <h2 className="panel-title">This guide is being researched</h2>
          <p>You can still add {city.name} to your wishlist and rank it. Until the guide is written, the planner assumes a 2-day minimum stay and a mid-range budget.</p>
          {city.rainDays && (
            <p>
              {weatherSummary({ high: city.highs, low: city.highs, rain_days: city.rainDays, sun_hours: [] })}{" "}
              <span className="panel-note">Averages for 2021 to 2025, from Open-Meteo.</span>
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
          <div className="gx-deck">
            <TagBoard label={`${city.name}, topic by topic`} tags={guideTags(city, state.data)} onOpen={(id) => openTopic(id as Topic)} />
            <ExploreMap city={city} selected={selected} onSelect={setSelected} />
          </div>
          <p className="gx-about">
            {status.note} <TagLink onClick={() => openTopic("about")}>About this guide and its sources</TagLink>
          </p>
          <SourceDates.Provider value={new Map(state.data.record.sources.map((s) => [s.url, s.accessed]))}>
            <Sheet
              open={topic !== null}
              onClose={closeTopic}
              label={`${city.name}: ${TOPICS.find((t) => t.id === topic)?.label ?? ""}`}
              head={<TopicSwitch label={`Topic in the ${city.name} guide`} value={topic ?? "see"} options={[...TOPICS]} onChange={(t) => openTopic(t, "replace")} />}
            >
              {topic === "see" && <SeeSection data={state.data} places={placesState.places} onShow={showOnMap} />}
              {topic === "stay" && <StaySection data={state.data} />}
              {topic === "eat" && <EatSection data={state.data} />}
              {topic === "around" && <AroundSection data={state.data} />}
              {topic === "night" && <NightSection data={state.data} />}
              {topic === "know" && <KnowSection data={state.data} />}
              {topic === "when" && <WhenSection city={city} data={state.data} />}
              {topic === "trips" && <TripsSection data={state.data} />}
              {topic === "about" && (
                <section className="gx-section" aria-label="About this guide">
                  <Overview city={city} data={state.data} />
                  <WhatChanged cityId={city.id} />
                  <Sources data={state.data} />
                </section>
              )}
              {topic && <ReportIssue key={topic} cityId={city.id} cityName={city.name} topic={topic} />}
            </Sheet>
          </SourceDates.Provider>
        </>
      )}
    </div>
  );
}

/** Your wishlist first, then every city by region, each with a one-tap add. */
/** "9 cities: 3 Must, 4 Want, 2 Maybe", or how to start. */
function wishSummary(wishlist: WishlistItem[]): string {
  if (wishlist.length === 0) return "empty. Tap + on any city below.";
  const n = (t: WishTier) => wishlist.filter((w) => tierOf(w) === t).length;
  const parts = WISH_TIERS.filter((t) => n(t) > 0).map((t) => `${n(t)} ${TIER_LABEL[t]}`);
  return `${wishlist.length} ${wishlist.length === 1 ? "city" : "cities"}: ${parts.join(", ")}`;
}

function Browse() {
  // Same route as a single guide, so the tab would otherwise keep that guide's name.
  useDocumentTitle("City guides");
  const [query, setQuery] = useState("");
  // One region at a time, or every region with its first few cities.
  const [region, setRegion] = useState<string | null>(null);
  const hits = useMemo(() => searchCities(query, KB_INDEX, { limit: 12 }).map((h) => CITIES[h.city.id]), [query]);
  const written = CITY_LIST.filter((c) => c.kbStatus !== "stub").length;
  const semester = useSemester((s) => s.semester);
  const wishlist = useSemester((s) => s.wishlist);
  const toggleWish = useSemester((s) => s.toggleWish);
  const listed = useMemo(() => new Set(wishlist.map((w) => w.cityId)), [wishlist]);
  const home = semester ? CITIES[semester.cityId] : null;
  const row = (c: City) => {
    const on = listed.has(c.id);
    return (
      <li key={c.id} className="guide-city-item">
        <Link href={`/city?id=${c.id}`} className="guide-city" data-status={c.kbStatus}>
          <strong>{c.name}</strong>
          <span>{c.kbStatus === "stub" ? "Guide coming soon" : c.kb?.tagline}</span>
        </Link>
        {semester && c.id !== home?.id && (
          <button
            type="button"
            className="guide-city-add"
            aria-pressed={on}
            aria-label={on ? `Remove ${c.name} from your wishlist` : `Add ${c.name} to your wishlist`}
            title={on ? "On your wishlist" : "Add to your wishlist"}
            onClick={() => toggleWish(c.id)}
          >
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
              <path d={on ? "m3.5 8.5 3 3 6-7" : "M8 3v10M3 8h10"} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        )}
      </li>
    );
  };
  const pill = (c: City) => {
    const on = listed.has(c.id);
    const isHome = c.id === home?.id;
    return (
      <li key={c.id} className="city-pill" data-on={on || undefined}>
        <Link href={`/city?id=${c.id}`} className="city-pill-link" data-status={c.kbStatus} title={c.kbStatus === "stub" ? "Guide coming soon" : c.kb?.tagline}>
          {c.name}
          {isHome && <span className="city-pill-home">home</span>}
        </Link>
        {semester && !isHome && (
          <button
            type="button"
            className="city-pill-add"
            aria-pressed={on}
            aria-label={on ? `Remove ${c.name} from your wishlist` : `Add ${c.name} to your wishlist`}
            title={on ? "On your wishlist" : "Add to your wishlist"}
            onClick={() => toggleWish(c.id)}
          >
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
              <path d={on ? "m3.5 8.5 3 3 6-7" : "M8 3v10M3 8h10"} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        )}
      </li>
    );
  };
  const slug = (r: string) => `r-${r.toLowerCase().replace(/[^a-z]+/g, "-")}`;
  return (
    <div className="page-body guide">
      <header className="page-head">
        <h1 className="sheet-title">Cities</h1>
        <p className="sheet-lede">
          {written === CITY_LIST.length
            ? `${CITY_LIST.length} study-abroad cities, each with a full guide.`
            : `${CITY_LIST.length} study-abroad cities. ${written} have a full guide so far; the rest are coming.`}{" "}
          {semester ? "Tap a name for its guide, + for your wishlist." : "Tap a name for its guide."}
        </p>
      </header>
      {semester && (
        <section className="sheet panel" aria-labelledby="wish-title">
          <details className="fold wish-fold">
            <summary>
              <h2 id="wish-title" className="panel-title">
                Your wishlist
              </h2>
              <span className="fold-meta">{wishSummary(wishlist)}</span>
            </summary>
            <p className="panel-note">Must cities get the first weekends, then Want, then Maybe. Drag to change the order.</p>
            <WishlistEditor home={home} finder={false} />
          </details>
        </section>
      )}
      <div className="guide-filters">
        <label className="field guide-search">
          <span>Find a city</span>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Lisbon, Praha, Amalfi…" autoComplete="off" spellCheck={false} />
        </label>
        {!query.trim() && (
          <label className="field">
            <span>Region</span>
            <select value={region ?? ""} onChange={(e) => setRegion(e.target.value || null)}>
              <option value="">All regions</option>
              {REGIONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {query.trim() ? (
        <section className="sheet panel" aria-label={`Cities matching ${query.trim()}`}>
          {hits.length ? <ul className="guide-cities">{hits.map(row)}</ul> : <p className="empty">No match for &ldquo;{query.trim()}&rdquo;.</p>}
        </section>
      ) : (
        <div className="region-grid">
          {(region ? [region] : REGIONS).map((r) => {
            const inRegion = CITY_LIST.filter((c) => c.region === r);
            return (
              <section key={r} className="sheet panel region-panel" aria-labelledby={slug(r)}>
                <h2 id={slug(r)} className="panel-title">
                  {r} <span className="fold-meta">{inRegion.length}</span>
                </h2>
                <ul className="city-pills">{inRegion.map(pill)}</ul>
              </section>
            );
          })}
        </div>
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
