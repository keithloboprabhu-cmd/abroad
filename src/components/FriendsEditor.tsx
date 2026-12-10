"use client";

import { useState } from "react";
import { CITIES, CITY_LIST } from "@/data/cities";
import { SAMPLE_PROFILES, searchProfiles } from "@/data/publicProfiles";
import { formatRange, isISODate } from "@/lib/dates";
import type { Friend, Semester } from "@/lib/model";
import { useSemester } from "@/lib/store";
import "./wishlist.css";
import "./friends.css";

function RemoveIcon() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <path d="m4 4 8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

function ManualFriend({ onDone }: { onDone?: () => void }) {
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
        onDone?.();
      }}
    >
      <p className="friend-note">They&rsquo;re assumed to be in their city every weekend. Add their trips away once you know them.</p>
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

export function FriendCard({ friend, semester }: { friend: Friend; semester: Semester }) {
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
  const linked = Boolean(friend.accountId);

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
          <div className="row-sub friend-source">
            {linked
              ? "On Abroad!: trips come from their calendar"
              : trips.length
                ? `In ${program?.name ?? "their city"} on every other weekend`
                : `Assumed in ${program?.name ?? "their city"} every weekend`}
          </div>
        </div>
        {editing && (
          <button type="button" className="icon-btn" onClick={() => removeFriend(friend.id)} aria-label={`Remove ${friend.name}`}>
            <RemoveIcon />
          </button>
        )}
        <button
          type="button"
          className="btn btn-quiet btn-small"
          aria-label={editing ? `Done editing ${friend.name}` : `Edit ${friend.name}`}
          onClick={() => setEditing((e) => !e)}
        >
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
                  {p.source === "calendar" ? ", from their calendar" : ""}
                </div>
              </div>
              {editing && p.source !== "calendar" && (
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

      {linked ? null : adding ? (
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

/**
 * Add friends two ways: find their public Abroad! account (their calendar
 * comes with it), or type them in yourself when they have no account.
 */
export function AddFriends() {
  const friends = useSemester((s) => s.friends);
  const addFriendFromProfile = useSemester((s) => s.addFriendFromProfile);
  const [query, setQuery] = useState("");
  const [manual, setManual] = useState(false);
  const [said, setSaid] = useState("");
  const results = searchProfiles(query);
  const linked = new Set(friends.map((f) => f.accountId).filter(Boolean));
  const trimmed = query.trim();

  return (
    <div className="add-friends">
      <label className="field">
        <span>Find a friend on Abroad!</span>
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name or @handle" autoComplete="off" spellCheck={false} />
      </label>
      {trimmed.length >= 2 && (
        <ul className="wl-results" aria-label={`Accounts matching ${trimmed}`}>
          {results.map((p) => (
            <li key={p.id} className="wl-result">
              <span className="avatar" aria-hidden="true">
                {p.name.slice(0, 1).toUpperCase()}
              </span>
              <div className="row-main">
                <div className="row-title">{p.name}</div>
                <div className="row-sub">
                  @{p.handle}, studying in {CITIES[p.programCityId]?.name ?? "an unknown city"}
                </div>
              </div>
              {linked.has(p.id) ? (
                <span className="wl-listed">Added</span>
              ) : (
                <button
                  type="button"
                  className="btn btn-quiet btn-small"
                  aria-label={`Add ${p.name}`}
                  onClick={() => {
                    addFriendFromProfile(p.id);
                    setSaid(`${p.name} added, with their calendar.`);
                    setQuery("");
                  }}
                >
                  Add
                </button>
              )}
            </li>
          ))}
          {results.length === 0 && (
            <li className="empty">
              No account matches &ldquo;{trimmed}&rdquo;.{" "}
              <button type="button" className="link-btn" onClick={() => setManual(true)}>
                Add them yourself
              </button>
            </li>
          )}
        </ul>
      )}
      {SAMPLE_PROFILES && <p className="friend-note">Accounts aren&rsquo;t live yet, so search shows sample accounts. Try &ldquo;Ella&rdquo; or &ldquo;@jonahk&rdquo;.</p>}

      {manual ? (
        <section className="manual-friend" aria-labelledby="manual-title">
          <h3 id="manual-title" className="field-heading">
            Not on Abroad!? Add them yourself
          </h3>
          <ManualFriend
            onDone={() => {
              setManual(false);
              setSaid("Friend added.");
            }}
          />
          <button type="button" className="btn btn-quiet btn-small" onClick={() => setManual(false)}>
            Cancel
          </button>
        </section>
      ) : (
        <button type="button" className="btn btn-quiet btn-small" onClick={() => setManual(true)}>
          Not on Abroad!? Add them yourself
        </button>
      )}
      <p className="sr-only" aria-live="polite">
        {said}
      </p>
    </div>
  );
}
