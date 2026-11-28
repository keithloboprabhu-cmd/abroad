"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Reorder, useDragControls } from "motion/react";
import { CITIES, KB_INDEX } from "@/data/cities";
import { searchCities } from "@/kb/search";
import { distanceKm } from "@/lib/draftPlan";
import { WISH_TIERS, tierOf, type City, type WishTier, type WishlistItem } from "@/lib/model";
import { daysNeeded } from "@/lib/optimizer/optimize";
import { useSemester } from "@/lib/store";
import { orderWishlist } from "@/lib/wishlist";
import "./wishlist.css";

export const TIER_LABEL: Record<WishTier, string> = { must: "Must", want: "Want", maybe: "Maybe" };
const TIER_HINT: Record<WishTier, string> = {
  must: "First pick of your weekends.",
  want: "Fitted in where they suit.",
  maybe: "Only if a weekend is going spare.",
};

function Grip() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <path d="M3 5h10M3 8h10M3 11h10" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function Cross() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <path d="m4 4 8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

function TierButtons({ name, value, onPick }: { name: string; value: WishTier | null; onPick: (tier: WishTier) => void }) {
  return (
    <div className="wl-tiers" role="group" aria-label={value ? `How much you want to go to ${name}` : `Add ${name} as`}>
      {WISH_TIERS.map((tier) => (
        <button key={tier} type="button" className="wl-tier" data-tier={tier} aria-pressed={value ? value === tier : undefined} onClick={() => onPick(tier)}>
          {TIER_LABEL[tier]}
        </button>
      ))}
    </div>
  );
}

function Row({
  item,
  city,
  home,
  position,
  count,
  onSay,
  guideLink,
}: {
  item: WishlistItem;
  city: City;
  home: City | null;
  position: number;
  count: number;
  onSay: (text: string) => void;
  guideLink: boolean;
}) {
  const controls = useDragControls();
  const moveWish = useSemester((s) => s.moveWish);
  const setWishTier = useSemester((s) => s.setWishTier);
  const removeWish = useSemester((s) => s.removeWish);
  const tier = tierOf(item);
  const needs = home ? daysNeeded(home, city) : 2;

  const move = (direction: -1 | 1) => {
    const to = position + direction;
    if (to < 1 || to > count) return;
    moveWish(city.id, direction);
    onSay(`${city.name} moved to ${to} of ${count} in ${TIER_LABEL[tier]}.`);
  };

  return (
    <Reorder.Item as="li" value={city.id} dragListener={false} dragControls={controls} className="wl-row" data-tier={tier}>
      <button
        type="button"
        className="wl-handle"
        aria-label={`Reorder ${city.name}: ${position} of ${count} in ${TIER_LABEL[tier]}. Drag, or use the arrow keys.`}
        onPointerDown={(e) => controls.start(e)}
        onKeyDown={(e) => {
          if (e.key === "ArrowUp") move(-1);
          else if (e.key === "ArrowDown") move(1);
          else return;
          e.preventDefault();
        }}
      >
        <Grip />
      </button>
      <span className="rank mono" data-tier={tier}>
        {item.rank}
      </span>
      <div className="row-main">
        <div className="row-title">
          {guideLink ? (
            <Link href={`/city?id=${city.id}`} className="wl-guide" aria-label={`${city.name} guide`}>
              {city.name}
            </Link>
          ) : (
            city.name
          )}
        </div>
        <div className="row-sub">
          {city.country}
          {needs > 2 ? `, needs ${needs} days or more` : ""}
        </div>
        <TierButtons
          name={city.name}
          value={tier}
          onPick={(next) => {
            if (next === tier) return;
            setWishTier(city.id, next);
            onSay(`${city.name} moved to ${TIER_LABEL[next]}.`);
          }}
        />
      </div>
      <button
        type="button"
        className="icon-btn"
        aria-label={`Remove ${city.name}`}
        onClick={() => {
          removeWish(city.id);
          onSay(`${city.name} removed.`);
        }}
      >
        <Cross />
      </button>
    </Reorder.Item>
  );
}

/**
 * The ranked wishlist: search the knowledge base and add as many cities as
 * you like (each starts as a Want), then mark Must or Maybe and drag to rank
 * within each tier.
 */
/**
 * `finder` shows the search and nearby suggestions. Pages that already list
 * every city with its own + button (Cities) turn it off so there is one way
 * to find a city, not two.
 */
export function WishlistEditor({ home, guideLinks = true, finder = true }: { home: City | null; guideLinks?: boolean; finder?: boolean }) {
  const wishlist = useSemester((s) => s.wishlist);
  const addWish = useSemester((s) => s.addWish);
  const reorderWishTier = useSemester((s) => s.reorderWishTier);
  const [query, setQuery] = useState("");
  const [said, setSaid] = useState("");

  const ordered = useMemo(() => orderWishlist(wishlist).filter((w) => CITIES[w.cityId]), [wishlist]);
  const listed = useMemo(() => new Set(ordered.map((w) => w.cityId)), [ordered]);
  const near = useMemo(() => (home ? { lat: home.lat, lng: home.lon } : null), [home]);

  const results = useMemo(() => searchCities(query, KB_INDEX, { near, limit: 6 }).filter((h) => h.city.id !== home?.id), [query, near, home]);

  // With nothing typed, offer the nearest cities not yet listed.
  const nearby = useMemo(() => {
    if (!home) return [];
    return Object.values(CITIES)
      .filter((c) => c.id !== home.id && !listed.has(c.id))
      .map((c) => ({ c, km: distanceKm(home, c) }))
      .sort((a, b) => a.km - b.km)
      .slice(0, 6)
      .map((x) => x.c);
  }, [home, listed]);

  const add = (cityId: string, tier: WishTier) => {
    addWish(cityId, tier);
    setSaid(`${CITIES[cityId].name} added as ${TIER_LABEL[tier]}.`);
    setQuery("");
  };

  const trimmed = query.trim();

  return (
    <div className="wl">
      {finder && (
        <label className="field wl-search">
          <span>Find a city</span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Lisbon, Praha, Amalfi…"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="search"
          />
        </label>
      )}

      {finder && trimmed && (
        <ul className="wl-results" aria-label={`Cities matching ${trimmed}`}>
          {results.map(({ city }) => (
            <li key={city.id} className="wl-result">
              <div className="row-main">
                <div className="row-title">{city.name}</div>
                <div className="row-sub">
                  {city.country}
                  {home && daysNeeded(home, CITIES[city.id]) > 2 ? `, needs ${daysNeeded(home, CITIES[city.id])} days or more` : ""}
                </div>
              </div>
              {listed.has(city.id) ? (
                <span className="wl-listed">On your list</span>
              ) : (
                <button type="button" className="btn btn-quiet btn-small" onClick={() => add(city.id, "want")} aria-label={`Add ${city.name}`}>
                  Add
                </button>
              )}
            </li>
          ))}
          {results.length === 0 && (
            <li className="empty">
              No match for &ldquo;{trimmed}&rdquo; among {KB_INDEX.length} cities. Try another spelling or tap a dot on the globe.
            </li>
          )}
        </ul>
      )}

      {finder && !trimmed && nearby.length > 0 && (
        <div className="wl-near">
          <p className="field-label">Closest to {home?.name}</p>
          <div className="wl-chips">
            {nearby.map((c) => (
              <button key={c.id} type="button" className="chip" onClick={() => add(c.id, "want")} aria-label={`Add ${c.name} as Want`}>
                <span aria-hidden="true">+</span> {c.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {ordered.length === 0 ? (
        <p className="empty">{finder ? "No cities yet. Search above, tap a suggestion, or tap a dot on the map." : "No cities yet. Tap + on any city below to add it."}</p>
      ) : (
        WISH_TIERS.map((tier) => {
          const items = ordered.filter((w) => w.tier === tier);
          if (items.length === 0) return null;
          return (
            <section key={tier} className="wl-group" aria-labelledby={`wl-${tier}`}>
              <h2 id={`wl-${tier}`} className="wl-group-title">
                <i className="wl-mark" data-tier={tier} aria-hidden="true" />
                {TIER_LABEL[tier]}
                <span className="mono wl-count">{items.length}</span>
                <span className="wl-hint">{TIER_HINT[tier]}</span>
              </h2>
              <Reorder.Group as="ol" axis="y" className="wl-rows" values={items.map((w) => w.cityId)} onReorder={(ids: string[]) => reorderWishTier(tier, ids)}>
                {items.map((w, i) => (
                  <Row key={w.cityId} item={w} city={CITIES[w.cityId]} home={home} position={i + 1} count={items.length} onSay={setSaid} guideLink={guideLinks} />
                ))}
              </Reorder.Group>
            </section>
          );
        })
      )}

      <p className="sr-only" aria-live="polite">
        {said}
      </p>
    </div>
  );
}
