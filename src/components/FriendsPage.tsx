"use client";

import { useEffect, useMemo, useState } from "react";
import { AddFriends, FriendCard } from "./FriendsEditor";
import { useRouter } from "next/navigation";
import { CITIES, tripTitle } from "@/data/cities";
import { formatRange } from "@/lib/dates";
import { whosWhere } from "@/lib/friends";
import type { Semester } from "@/lib/model";
import type { PlanContext } from "@/lib/plan";
import { useSemester } from "@/lib/store";
import { navFrom } from "./nav";
import { STATUS_LABEL } from "./StatusGlyph";
import { TopBar } from "./TopBar";
import { useAppReady } from "./useAppReady";
import { usePlan } from "./usePlan";
import "./app.css";
import "./ui.css";
import "./onboarding.css";
import "./schedule.css";
import "./trip.css";
import "./friends.css";

const LINKS = navFrom("/friends");

function Friends({ ctx, semester }: { ctx: PlanContext; semester: Semester }) {
  const friends = useSemester((s) => s.friends);
  const presences = useSemester((s) => s.presences);
  const windows = useSemester((s) => s.windows);
  const trips = useSemester((s) => s.trips);
  const clock = useSemester((s) => s.clock);

  const rows = useMemo(() => whosWhere(semester, ctx.home.id, windows, trips, friends, presences), [semester, ctx.home.id, windows, trips, friends, presences]);
  const [showPast, setShowPast] = useState(false);
  const past = rows.filter((r) => r.end < ctx.today).length;
  const together = rows.filter((r) => r.end >= ctx.today && r.friends.some((f) => f.withMe && r.myCityId !== ctx.home.id)).length;

  return (
    <main className="page">
      <TopBar clock={{ city: ctx.home.name, timeZone: ctx.home.tz }} links={LINKS} />
      <div className="page-body">
        <header className="page-head">
          <h1 className="sheet-title">Friends</h1>
          <p className="sheet-lede">Add friends at other programs and see who is where each weekend. Abroad! only ever knows the city, never a live location.</p>
        </header>

        <div className="schedule-grid friends-grid">
          <div className="schedule-col">
            <section className="sheet panel" aria-labelledby="where-title">
              <div className="panel-head">
                <h2 id="where-title" className="panel-title">
                  Who&rsquo;s where
                </h2>
                {together > 0 && (
                  <span className="mono tools-count">
                    {together} {together === 1 ? "weekend" : "weekends"} together
                  </span>
                )}
              </div>
              {friends.length === 0 ? (
                <p className="empty">Your weekends show up here next to your friends&rsquo; once you add someone.</p>
              ) : (
                <>
                  <div className="where-scroll" tabIndex={0} role="region" aria-label="Who's where, by weekend. Scroll sideways for more friends.">
                    <table className="where">
                      <thead>
                        <tr>
                          <th scope="col">Weekend</th>
                          <th scope="col">You</th>
                          {friends.map((f) => (
                            <th scope="col" key={f.id}>
                              {f.name}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {rows
                          .filter((r) => showPast || r.end >= ctx.today)
                          .map((r) => (
                            <tr key={r.start} data-past={r.end < ctx.today || undefined}>
                              <th scope="row" className="mono">
                                {formatRange(r.start, r.end)}
                              </th>
                              <td data-me>
                                {r.myTrip ? tripTitle(r.myTrip) : (CITIES[r.myCityId]?.name ?? r.myCityId)}
                                <span className="where-sub">{r.myTrip ? STATUS_LABEL[r.myTrip.status] : r.window ? "Free" : "Home"}</span>
                              </td>
                              {r.friends.map((f) => (
                                <td key={f.friend.id} data-together={f.withMe || undefined}>
                                  {f.withMe && <i className="where-dot" aria-hidden="true" />}
                                  {CITIES[f.cityId]?.name ?? f.cityId}
                                  {f.withMe && <span className="sr-only"> (same city as you)</span>}
                                  {(f.presence || f.canHost) && (
                                    <span className="where-sub">{[f.presence ? "Visiting" : "", f.canHost ? "Can host" : ""].filter(Boolean).join(", ")}</span>
                                  )}
                                </td>
                              ))}
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="panel-note where-key">
                    <i className="where-dot" aria-hidden="true" /> In the same city as you that weekend.
                    {clock && " The demo treats February 1 as today."}
                  </p>
                  {past > 0 && (
                    <button type="button" className="btn btn-quiet btn-small" aria-expanded={showPast} onClick={() => setShowPast((v) => !v)}>
                      {showPast ? "Hide past weekends" : `Show ${past} past ${past === 1 ? "weekend" : "weekends"}`}
                    </button>
                  )}
                </>
              )}
            </section>
          </div>
          <div className="schedule-col">
            <section className="sheet panel" aria-labelledby="friends-title">
              <h2 id="friends-title" className="panel-title">
                Your friends
              </h2>
              {friends.length === 0 ? (
                <p className="empty">No friends yet. Find them on Abroad! below, or add them yourself.</p>
              ) : (
                <ul className="friends">
                  {friends.map((f) => (
                    <FriendCard key={f.id} friend={f} semester={semester} />
                  ))}
                </ul>
              )}
              <AddFriends />
            </section>
          </div>
        </div>
      </div>
    </main>
  );
}

/** Ghost friends and the who's-where view. City-level presence only. */
export function FriendsPage() {
  const ready = useAppReady();
  const router = useRouter();
  const { state, ctx } = usePlan();

  useEffect(() => {
    if (ready && !ctx) router.replace("/onboarding");
  }, [ready, ctx, router]);

  return ready && ctx && state.semester ? <Friends ctx={ctx} semester={state.semester} /> : <main className="page" aria-busy="true" />;
}
