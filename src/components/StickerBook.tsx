"use client";

import { useEffect, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CITIES, CITY_LIST } from "@/data/cities";
import { formatRange } from "@/lib/dates";
import { useSemester } from "@/lib/store";
import { homeStats } from "@/lib/wrapped";
import { CitySticker } from "./CitySticker";
import { navFrom } from "./nav";
import { TopBar } from "./TopBar";
import { useAppReady } from "./useAppReady";
import { usePlan } from "./usePlan";
import "./app.css";
import "./ui.css";
import "./schedule.css";
import "./stickers.css";
import { tripCityIds } from "@/lib/model";

const LINKS = navFrom("/stamps");

/** Your profile: a stamp for every city you have been to, and the ones still to earn. */
export function StickerBook() {
  const ready = useAppReady();
  const router = useRouter();
  const { state, ctx } = usePlan();
  const windows = useSemester((s) => s.windows);

  useEffect(() => {
    if (ready && !ctx) router.replace("/onboarding");
  }, [ready, ctx, router]);

  const earned = useMemo(() => {
    const byId = new Map(windows.map((w) => [w.id, w]));
    const out = new Map<string, string>();
    for (const t of state.trips) {
      const w = byId.get(t.windowId);
      if (t.status === "done" && w && CITIES[t.cityId]) out.set(t.cityId, formatRange(w.start, w.end));
    }
    return out;
  }, [state.trips, windows]);

  if (!ready || !ctx) return <main className="page" aria-busy="true" />;

  const stats = homeStats(ctx.home, windows, state.trips, CITIES, ctx.today);
  const mine = CITY_LIST.filter((c) => earned.has(c.id));
  // With 150 cities in the catalog, only the ones in play are shown as still to earn.
  const inPlay = new Set([...state.wishlist.map((w) => w.cityId), ...state.trips.flatMap(tripCityIds)]);
  const rest = CITY_LIST.filter((c) => inPlay.has(c.id) && !earned.has(c.id) && c.id !== ctx.home.id);
  const beyond = CITY_LIST.length - 1 - mine.length - rest.length;

  return (
    <main className="page">
      <TopBar clock={{ city: ctx.home.name, timeZone: ctx.home.tz }} links={LINKS} />
      <div className="page-body">
        <header className="page-head">
          <h1 className="sheet-title">Stamp book</h1>
          <p className="sheet-lede">
            Every city you finish stamps your book. {mine.length === 0 ? "Mark a trip done to earn your first." : `${mine.length} so far, across ${stats.countries.length + 1} ${stats.countries.length === 0 ? "country" : "countries"}.`}
          </p>
        </header>

        <section className="sheet panel sticker-home" aria-label="Home base">
          <CitySticker city={ctx.home} />
          <div>
            <h2 className="panel-title">{ctx.home.name}</h2>
            <p className="sheet-lede">Home base this semester.</p>
          </div>
          <Link className="btn btn-primary" href="/wrapped">
            See your semester recap
          </Link>
        </section>

        <section aria-labelledby="earned-title">
          <h2 id="earned-title" className="sticker-heading">
            Earned <span className="mono">{mine.length}</span>
          </h2>
          {mine.length === 0 ? (
            <p className="empty">Nothing yet. Open a trip and set it to Done when you are back.</p>
          ) : (
            <ul className="sticker-grid">
              {mine.map((c) => (
                <li className="sticker-card" key={c.id}>
                  <CitySticker city={c} />
                  <span>{c.name}</span>
                  <span className="mono sticker-when">{earned.get(c.id)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="todo-title">
          <h2 id="todo-title" className="sticker-heading">
            Still to earn <span className="mono">{rest.length}</span>
          </h2>
          <ul className="sticker-grid">
            {rest.map((c) => (
              <li className="sticker-card" data-locked key={c.id}>
                <CitySticker city={c} label={`${c.name} stamp, not earned yet`} />
                <span>{c.name}</span>
                <span className="sticker-when">Not yet</span>
              </li>
            ))}
          </ul>
          {rest.length === 0 && <p className="empty">Cities on your wishlist show up here until you earn them.</p>}
          {beyond > 0 && <p className="sheet-lede sticker-beyond">Plus {beyond} more cities in the catalog, each with a stamp to earn.</p>}
        </section>
      </div>
    </main>
  );
}
