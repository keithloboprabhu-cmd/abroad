"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CITIES, CITY_LIST } from "@/data/cities";
import { formatRange, isISODate } from "@/lib/dates";
import { whosWhere } from "@/lib/friends";
import type { Friend, Semester } from "@/lib/model";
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

function RemoveIcon() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <path d="m4 4 8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

function AddFriend() {
  const addFriend = useSemester((s) => s.addFriend);
  const [name, setName] = useState("");
  const [cityId, setCityId] = useState("");
  const [canHost, setCanHost] = useState(false);
  const [error, setError] = useState("");

  return (
    <form
      className="add-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return setError("Add your friend's name.");
        if (!CITIES[cityId]) return setError("Pick the city they are studying in.");
        addFriend({ name: name.trim(), programCityId: cityId, canHost });
        setName("");
        setCityId("");
        setCanHost(false);
        setError("");
      }}
    >
      <label className="field">
        <span>Friend&rsquo;s name</span>
        <input type="text" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
      </label>
      <label className="field">
        <span>Studying in</span>
        <select value={cityId} onChange={(e) => setCityId(e.target.value)}>
          <option value="">Pick a city</option>
          {CITY_LIST.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}, {c.country}
            </option>
          ))}
        </select>
      </label>
      <div className="field">
        <button type="button" className="chip" aria-pressed={canHost} onClick={() => setCanHost((h) => !h)}>
          Can host me there
        </button>
      </div>
      {error && <p className="field-error">{error}</p>}
      <button type="submit" className="btn btn-primary">
        Add friend
      </button>
    </form>
  );
}

function FriendCard({ friend, semester }: { friend: Friend; semester: Semester }) {
  const presences = useSemester((s) => s.presences);
  const addPresence = useSemester((s) => s.addPresence);
  const removePresence = useSemester((s) => s.removePresence);
  const removeFriend = useSemester((s) => s.removeFriend);
  const trips = presences.filter((p) => p.friendId === friend.id);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(false);
  const [cityId, setCityId] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [canHost, setCanHost] = useState(false);
  const [error, setError] = useState("");
  const program = CITIES[friend.programCityId];

  return (
    <li className="friend">
      <div className="friend-head">
        <span className="avatar" aria-hidden="true">
          {friend.name.slice(0, 1).toUpperCase()}
        </span>
        <div className="row-main">
          <div className="row-title">{friend.name}</div>
          <div className="row-sub">
            Studying in {program?.name ?? "an unknown city"}
            {friend.canHost ? ", can host" : ""}
          </div>
        </div>
        {editing && (
          <button type="button" className="icon-btn" onClick={() => removeFriend(friend.id)} aria-label={`Remove ${friend.name}`}>
            <RemoveIcon />
          </button>
        )}
        <button type="button" className="btn btn-quiet btn-small" aria-label={editing ? `Done editing ${friend.name}` : `Edit ${friend.name}`} onClick={() => setEditing((e) => !e)}>
          {editing ? "Done" : "Edit"}
        </button>
      </div>

      {trips.length > 0 && (
        <ul className="rows friend-trips" aria-label={`${friend.name}'s trips`}>
          {trips.map((p) => (
            <li className="row" key={p.id}>
              <div className="row-main">
                <div className="row-title">{CITIES[p.cityId]?.name ?? p.cityId}</div>
                <div className="row-sub">
                  <span className="mono">{formatRange(p.start, p.end)}</span>
                  {p.canHost ? ", can host" : ""}
                </div>
              </div>
              {editing && (
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => removePresence(p.id)}
                  aria-label={`Remove ${friend.name}'s trip to ${CITIES[p.cityId]?.name ?? p.cityId}`}
                >
                  <RemoveIcon />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {adding ? (
        <form
          className="friend-trip-form"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            const last = end || start;
            if (!CITIES[cityId]) return setError("Pick where they are going.");
            if (!isISODate(start)) return setError("Add the day they arrive.");
            if (!isISODate(last) || last < start) return setError("Pick a last day on or after the first.");
            addPresence({ friendId: friend.id, cityId, start, end: last, canHost });
            setCityId("");
            setStart("");
            setEnd("");
            setCanHost(false);
            setError("");
            setAdding(false);
          }}
        >
          <label className="field">
            <span>Where {friend.name} is going</span>
            <select value={cityId} onChange={(e) => setCityId(e.target.value)}>
              <option value="">Pick a city</option>
              {CITY_LIST.filter((c) => c.id !== friend.programCityId).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <div className="field-row">
            <label className="field">
              <span>From</span>
              <input type="date" value={start} min={semester.start} max={semester.end} onChange={(e) => setStart(e.target.value)} />
            </label>
            <label className="field">
              <span>To</span>
              <input type="date" value={end} min={start || semester.start} max={semester.end} onChange={(e) => setEnd(e.target.value)} />
            </label>
          </div>
          <div className="field">
            <button type="button" className="chip" aria-pressed={canHost} onClick={() => setCanHost((h) => !h)}>
              Can host me there
            </button>
          </div>
          {error && <p className="field-error">{error}</p>}
          <div className="link-row">
            <button type="submit" className="btn btn-quiet btn-small">
              Save trip
            </button>
            <button type="button" className="btn btn-quiet btn-small" onClick={() => setAdding(false)}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <button type="button" className="btn btn-quiet btn-small friend-add-trip" onClick={() => setAdding(true)} aria-label={`Add a trip for ${friend.name}`}>
          Add a trip
        </button>
      )}
    </li>
  );
}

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
                                {CITIES[r.myCityId]?.name ?? r.myCityId}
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
                <p className="empty">No friends yet. Add someone below, with the city they are studying in.</p>
              ) : (
                <ul className="friends">
                  {friends.map((f) => (
                    <FriendCard key={f.id} friend={f} semester={semester} />
                  ))}
                </ul>
              )}
              <AddFriend />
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
