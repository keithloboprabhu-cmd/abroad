"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CITIES } from "@/data/cities";
import { money } from "@/data/rates";
import { nameList } from "@/lib/friends";
import type { PlanContext, PlanState } from "@/lib/plan";
import { useSemester } from "@/lib/store";
import { wrappedStats, wrappedText } from "@/lib/wrapped";
import { CitySticker } from "./CitySticker";
import { navFrom } from "./nav";
import { TopBar } from "./TopBar";
import { useAppReady } from "./useAppReady";
import { usePlan } from "./usePlan";
import "./app.css";
import "./ui.css";
import "./schedule.css";
import "./stickers.css";
import "./wrapped.css";

const LINKS = navFrom("/wrapped");
const EARTH_KM = 40_075;

function Wrapped({ ctx, state }: { ctx: PlanContext; state: PlanState }) {
  const friends = useSemester((s) => s.friends);
  const presences = useSemester((s) => s.presences);
  const done = state.trips.filter((t) => t.status === "done");
  // With nothing finished yet, start on the preview so the page is not empty.
  const [scope, setScope] = useState<"done" | "plan">(done.length > 0 ? "done" : "plan");
  const [shared, setShared] = useState("");

  const stats = useMemo(
    () =>
      wrappedStats({
        home: ctx.home,
        cities: CITIES,
        windows: state.windows,
        trips: scope === "done" ? done : state.trips,
        fareFor: ctx.fareFor,
        spentByWindow: ctx.summary.spentByWindow,
        friends,
        presences,
      }),
    // `done` is derived from state.trips, which is already a dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ctx, state.windows, state.trips, scope, friends, presences],
  );

  const text = wrappedText(ctx.home, CITIES, stats);
  const share = async () => {
    try {
      if (navigator.share) {
        await navigator.share({ title: "My semester abroad", text });
        setShared("Shared.");
      } else {
        await navigator.clipboard.writeText(text);
        setShared("Copied. Paste it anywhere.");
      }
    } catch {
      // Closing the share sheet is not an error worth reporting.
      setShared("");
    }
  };

  const name = (id: string) => CITIES[id]?.name ?? id;
  const lap = stats.km / EARTH_KM;
  const metByCity = new Map<string, string[]>();
  for (const f of stats.friendsMet) metByCity.set(f.cityId, [...(metByCity.get(f.cityId) ?? []), f.name]);

  return (
    <main className="page">
      <TopBar clock={{ city: ctx.home.name, timeZone: ctx.home.tz }} links={LINKS} />
      <div className="page-body wrapped">
        <header className="wrapped-hero">
          <p className="wrapped-kicker">Abroad Wrapped</p>
          <h1>Your semester in {ctx.home.name}</h1>
          <div className="chips" role="radiogroup" aria-label="What to count">
            <button type="button" role="radio" className="chip" aria-checked={scope === "done"} onClick={() => setScope("done")}>
              So far
            </button>
            <button type="button" role="radio" className="chip" aria-checked={scope === "plan"} onClick={() => setScope("plan")}>
              If the whole plan happens
            </button>
          </div>
        </header>

        {stats.trips === 0 ? (
          <p className="empty">
            {scope === "done" ? "No finished trips yet. Mark a trip done when you are back, or preview the whole plan." : "Nothing on your plan yet."}{" "}
            <Link className="text-link" href="/">
              Open the map
            </Link>
          </p>
        ) : (
          <>
            <dl className="wrapped-numbers">
              <div data-tone="sunflower">
                <dd className="mono">{stats.trips}</dd>
                <dt>{stats.trips === 1 ? "trip" : "trips"}</dt>
              </div>
              <div data-tone="sky">
                <dd className="mono">{stats.countries.length}</dd>
                <dt>{stats.countries.length === 1 ? "country" : "countries"}</dt>
              </div>
              <div data-tone="mint">
                <dd className="mono">{stats.km.toLocaleString("en-US")}</dd>
                <dt>km there and back</dt>
              </div>
              <div data-tone="lilac">
                <dd className="mono">{stats.daysAway}</dd>
                <dt>days away</dt>
              </div>
            </dl>

            <section className="wrapped-card" aria-labelledby="w-stickers">
              <h2 id="w-stickers">
                {stats.cityIds.length} {stats.cityIds.length === 1 ? "sticker" : "stickers"}
              </h2>
              <ul className="wrapped-stickers">
                {stats.cityIds.map((id, i) => (
                  <li key={id} style={{ rotate: `${((i * 7) % 11) - 5}deg` }}>
                    <CitySticker city={CITIES[id]} />
                    <span>{name(id)}</span>
                  </li>
                ))}
              </ul>
              <p className="wrapped-line">{nameList(stats.countries)}.</p>
            </section>

            <section className="wrapped-card" data-tone="ink" aria-labelledby="w-distance">
              <h2 id="w-distance">The long way round</h2>
              <p className="wrapped-big mono">{lap >= 1 ? `${lap.toFixed(1)}x` : `${Math.round(lap * 100)}%`}</p>
              <p className="wrapped-line">
                {lap >= 1 ? "times around the Earth." : "of the way around the Earth."}
                {stats.farthest && ` Farthest from home: ${name(stats.farthest.cityId)}, ${stats.farthest.km.toLocaleString("en-US")} km.`}
              </p>
            </section>

            <section className="wrapped-card" aria-labelledby="w-records">
              <h2 id="w-records">For the record</h2>
              <dl className="wrapped-records">
                {stats.cheapest && (
                  <div>
                    <dt>Cheapest flight</dt>
                    <dd>
                      {name(stats.cheapest.cityId)} <span className="mono">€{stats.cheapest.fare}</span>
                    </dd>
                  </div>
                )}
                {stats.longest && (
                  <div>
                    <dt>Longest trip</dt>
                    <dd>
                      {name(stats.longest.cityId)} <span className="mono">{stats.longest.days} days</span>
                    </dd>
                  </div>
                )}
                {stats.spent > 0 && (
                  <div>
                    <dt>Logged on these trips</dt>
                    <dd className="mono">{money(stats.spent, state.budget.currency)}</dd>
                  </div>
                )}
              </dl>
              {stats.cheapest && <p className="wrapped-note">Fares are sample data for now.</p>}
            </section>

            {metByCity.size > 0 && (
              <section className="wrapped-card" data-tone="lilac" aria-labelledby="w-friends">
                <h2 id="w-friends">Better with friends</h2>
                <ul className="wrapped-friends">
                  {[...metByCity].map(([cityId, names]) => (
                    <li key={cityId}>
                      {nameList(names)} in {name(cityId)}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section className="wrapped-share">
              <p className="wrapped-quote">{text}</p>
              <button type="button" className="btn btn-primary" onClick={share}>
                Share
              </button>
              <p className="wrapped-note" aria-live="polite">
                {shared}
              </p>
            </section>
          </>
        )}
      </div>
    </main>
  );
}

/** Abroad Wrapped: your semester added up. */
export function WrappedPage() {
  const ready = useAppReady();
  const router = useRouter();
  const { state, ctx } = usePlan();

  useEffect(() => {
    if (ready && !ctx) router.replace("/onboarding");
  }, [ready, ctx, router]);

  return ready && ctx ? <Wrapped ctx={ctx} state={state} /> : <main className="page" aria-busy="true" />;
}
