"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { CITIES, KB_INDEX } from "@/data/cities";
import { searchCities } from "@/kb/search";
import { distanceKm } from "@/lib/draftPlan";
import { WISH_TIERS, tierOf, type City, type WishTier, type WishlistItem } from "@/lib/model";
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

/** Where a dragged city would land: a tier, and a spot among that tier's other cities. */
type Spot = { tier: WishTier; index: number };

interface Drag {
  id: string;
  over: Spot;
  /** Pointer position, and where on the row it took hold. */
  x: number;
  y: number;
  dx: number;
  dy: number;
  width: number;
  height: number;
}

/** The tier and spot under a point, or undefined over the gap itself (keep the last spot). */
function spotAt(x: number, y: number, id: string): Spot | null | undefined {
  const el = document.elementFromPoint(x, y);
  if (!el) return null;
  if (el.closest(".wl-drop")) return undefined;
  const group = el.closest<HTMLElement>("[data-drop-tier]");
  if (!group) return null;
  const rows = [...group.querySelectorAll<HTMLElement>("[data-wish]")].filter((r) => r.dataset.wish !== id);
  let index = rows.length;
  for (let i = 0; i < rows.length; i++) {
    const b = rows[i].getBoundingClientRect();
    if (y < b.top + b.height / 2) {
      index = i;
      break;
    }
  }
  return { tier: group.dataset.dropTier as WishTier, index };
}

/** The nearest ancestor that scrolls, or null for the page. */
function scroller(el: HTMLElement | null): HTMLElement | null {
  for (let p = el?.parentElement; p; p = p.parentElement) {
    const { overflowY } = getComputedStyle(p);
    if ((overflowY === "auto" || overflowY === "scroll") && p.scrollHeight > p.clientHeight) return p;
  }
  return null;
}

/**
 * Drag a city anywhere: up or down its tier, or into another one. A mouse
 * picks a row up after a few pixels; a finger by the handle at once, or by a
 * press and hold anywhere else on the row. The list scrolls near its edges,
 * and Escape puts the city back.
 */
function useWishDrag(root: RefObject<HTMLDivElement | null>, onDrop: (id: string, spot: Spot) => void) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const live = useRef<Drag | null>(null);
  const dropped = useRef(0);
  const set = (v: Drag | null) => {
    live.current = v;
    setDrag(v);
  };

  // While a finger drags, the page must not scroll under it.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const block = (e: TouchEvent) => {
      if (live.current) e.preventDefault();
    };
    el.addEventListener("touchmove", block, { passive: false });
    return () => el.removeEventListener("touchmove", block);
  }, [root]);

  const grab = (e: React.PointerEvent<HTMLElement>, id: string) => {
    if (e.button !== 0) return;
    const target = e.target as Element;
    const onHandle = Boolean(target.closest(".wl-handle"));
    // Buttons and links on the row keep their own job.
    if (!onHandle && target.closest("button, a, input")) return;
    const row = e.currentTarget;
    const box = row.getBoundingClientRect();
    const start = { x: e.clientX, y: e.clientY };
    const instant = e.pointerType === "mouse" || onHandle;
    let last = start;
    let timer: number | null = null;
    let frame = 0;
    const area = scroller(root.current);

    const update = () => {
      const d = live.current;
      if (!d) return;
      const spot = spotAt(last.x, last.y, d.id);
      set({ ...d, x: last.x, y: last.y, over: spot ?? d.over });
    };
    // Near the top or bottom of the scrolling area, scroll it; faster the closer you are.
    const tick = () => {
      if (!live.current) return;
      const top = area ? area.getBoundingClientRect().top : 0;
      const bottom = area ? area.getBoundingClientRect().bottom : window.innerHeight;
      const edge = 56;
      const by = last.y < top + edge ? -(top + edge - last.y) : last.y > bottom - edge ? last.y - (bottom - edge) : 0;
      if (by) {
        const step = Math.max(-18, Math.min(18, Math.round(by / 3)));
        if (area) area.scrollTop += step;
        else window.scrollBy(0, step);
        update();
      }
      frame = requestAnimationFrame(tick);
    };
    const begin = () => {
      timer = null;
      const group = row.closest<HTMLElement>("[data-drop-tier]");
      const rows = [...(group?.querySelectorAll<HTMLElement>("[data-wish]") ?? [])];
      set({
        id,
        over: { tier: (group?.dataset.dropTier as WishTier) ?? "want", index: Math.max(0, rows.indexOf(row)) },
        x: last.x,
        y: last.y,
        dx: start.x - box.left,
        dy: start.y - box.top,
        width: box.width,
        height: box.height,
      });
      navigator.vibrate?.(10);
      frame = requestAnimationFrame(tick);
    };
    if (!instant) timer = window.setTimeout(begin, 320);

    const move = (ev: PointerEvent) => {
      last = { x: ev.clientX, y: ev.clientY };
      if (!live.current) {
        const far = Math.hypot(last.x - start.x, last.y - start.y) > 5;
        if (far && instant) begin();
        // A finger that moves before the hold is scrolling, not dragging.
        else if (far) finish();
        return;
      }
      update();
    };
    const up = () => {
      const d = live.current;
      if (d) {
        dropped.current = Date.now();
        onDrop(d.id, d.over);
      }
      finish();
    };
    const key = (ev: KeyboardEvent) => {
      if (ev.key === "Escape" && live.current) {
        ev.preventDefault();
        finish();
      }
    };
    const finish = () => {
      if (timer) window.clearTimeout(timer);
      cancelAnimationFrame(frame);
      set(null);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", finish);
      window.removeEventListener("keydown", key);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", finish);
    window.addEventListener("keydown", key);
  };

  return {
    drag,
    grab,
    /** True right after a drop, so the click that follows does not also open a link. */
    justDropped: () => Date.now() - dropped.current < 250,
  };
}

function Row({
  item,
  city,
  position,
  count,
  onSay,
  guideLink,
  dragging,
  onGrab,
  justDropped,
}: {
  item: WishlistItem;
  city: City;
  position: number;
  count: number;
  onSay: (text: string) => void;
  guideLink: boolean;
  dragging: boolean;
  onGrab: (e: React.PointerEvent<HTMLElement>) => void;
  justDropped: () => boolean;
}) {
  const moveWish = useSemester((s) => s.moveWish);
  const setWishTier = useSemester((s) => s.setWishTier);
  const removeWish = useSemester((s) => s.removeWish);
  const tier = tierOf(item);

  const move = (direction: -1 | 1) => {
    const to = position + direction;
    if (to < 1 || to > count) return;
    moveWish(city.id, direction);
    onSay(`${city.name} moved to ${to} of ${count} in ${TIER_LABEL[tier]}.`);
  };

  // Left and right step through the tiers: Must, Want, Maybe.
  const shift = (direction: -1 | 1) => {
    const next = WISH_TIERS[WISH_TIERS.indexOf(tier) + direction];
    if (!next) return;
    setWishTier(city.id, next);
    onSay(`${city.name} moved to ${TIER_LABEL[next]}.`);
  };

  return (
    <li className="wl-row" data-tier={tier} data-wish={city.id} data-dragging={dragging || undefined} onPointerDown={onGrab}>
      <button
        type="button"
        className="wl-handle"
        aria-label={`Move ${city.name}: ${position} of ${count} in ${TIER_LABEL[tier]}. Drag it anywhere, or use the arrow keys: up and down to reorder, left and right to change tier.`}
        onKeyDown={(e) => {
          if (e.key === "ArrowUp") move(-1);
          else if (e.key === "ArrowDown") move(1);
          else if (e.key === "ArrowLeft") shift(-1);
          else if (e.key === "ArrowRight") shift(1);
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
            <Link
              href={`/city?id=${city.id}`}
              className="wl-guide"
              aria-label={`${city.name} guide`}
              onClick={(e) => {
                if (justDropped()) e.preventDefault();
              }}
            >
              {city.name}
            </Link>
          ) : (
            city.name
          )}
        </div>
        <div className="row-sub">{city.country}</div>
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
      <TierButtons
        name={city.name}
        value={tier}
        onPick={(next) => {
          if (next === tier) return;
          setWishTier(city.id, next);
          onSay(`${city.name} moved to ${TIER_LABEL[next]}.`);
        }}
      />
    </li>
  );
}

/** The row you are carrying, drawn under the pointer above everything else. */
function Ghost({ drag, item, city }: { drag: Drag; item: WishlistItem; city: City }) {
  return createPortal(
    <div className="wl-ghost" data-tier={drag.over.tier} aria-hidden="true" style={{ left: drag.x - drag.dx, top: drag.y - drag.dy, width: drag.width }}>
      <Grip />
      <span className="rank mono" data-tier={drag.over.tier}>
        {item.rank}
      </span>
      <div className="row-main">
        <div className="row-title">{city.name}</div>
        <div className="row-sub">
          {city.country}, to {TIER_LABEL[drag.over.tier]}
        </div>
      </div>
    </div>,
    document.body,
  );
}

/**
 * The ranked wishlist: search the knowledge base and add as many cities as
 * you like (each starts as a Want), then drag them anywhere: up and down a
 * tier, or across to Must or Maybe.
 */
/**
 * `finder` shows the search and nearby suggestions. Pages that already list
 * every city with its own + button (Cities) turn it off so there is one way
 * to find a city, not two.
 */
export function WishlistEditor({ home, guideLinks = true, finder = true }: { home: City | null; guideLinks?: boolean; finder?: boolean }) {
  const wishlist = useSemester((s) => s.wishlist);
  const addWish = useSemester((s) => s.addWish);
  const placeWish = useSemester((s) => s.placeWish);
  const [query, setQuery] = useState("");
  const [said, setSaid] = useState("");
  const root = useRef<HTMLDivElement>(null);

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

  const { drag, grab, justDropped } = useWishDrag(root, (id, spot) => {
    placeWish(id, spot.tier, spot.index);
    const others = orderWishlist(useSemester.getState().wishlist).filter((w) => w.tier === spot.tier);
    const at = others.findIndex((w) => w.cityId === id) + 1;
    setSaid(`${CITIES[id].name} moved to ${at} of ${others.length} in ${TIER_LABEL[spot.tier]}.`);
  });
  const carried = drag ? ordered.find((w) => w.cityId === drag.id) : undefined;

  const trimmed = query.trim();

  return (
    <div className="wl" ref={root} data-dragging={drag ? "true" : undefined}>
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
                <div className="row-sub">{city.country}</div>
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
        <div className="wl-board">
          {WISH_TIERS.map((tier) => {
            const items = ordered.filter((w) => w.tier === tier);
            const gapHere = drag !== null && drag.over.tier === tier;
            const gap = <li key="drop" className="wl-drop" data-tier={tier} style={{ height: drag?.height }} aria-hidden="true" />;
            // The carried row stays mounted but hidden; the gap shows where it will land.
            const rows: ReactNode[] = [];
            let k = 0;
            items.forEach((w, i) => {
              const carrying = drag?.id === w.cityId;
              if (!carrying && gapHere && drag.over.index === k) rows.push(gap);
              rows.push(
                <Row
                  key={w.cityId}
                  item={w}
                  city={CITIES[w.cityId]}
                  position={i + 1}
                  count={items.length}
                  onSay={setSaid}
                  guideLink={guideLinks}
                  dragging={carrying}
                  onGrab={(e) => grab(e, w.cityId)}
                  justDropped={justDropped}
                />,
              );
              if (!carrying) k++;
            });
            if (gapHere && drag.over.index >= k) rows.push(gap);
            return (
              <section key={tier} className="wl-group" data-tier={tier} data-drop-tier={tier} data-over={gapHere || undefined} aria-labelledby={`wl-${tier}`}>
                <h2 id={`wl-${tier}`} className="wl-group-title">
                  <i className="wl-mark" data-tier={tier} aria-hidden="true" />
                  {TIER_LABEL[tier]}
                  <span className="mono wl-count">{items.length}</span>
                  <span className="wl-hint">{TIER_HINT[tier]}</span>
                </h2>
                {rows.length === 0 ? <p className="wl-empty">{drag ? `Drop here for ${TIER_LABEL[tier]}.` : "None yet."}</p> : <ol className="wl-rows">{rows}</ol>}
              </section>
            );
          })}
        </div>
      )}

      {drag && carried && <Ghost drag={drag} item={carried} city={CITIES[carried.cityId]} />}

      <p className="sr-only" aria-live="polite">
        {said}
      </p>
    </div>
  );
}
