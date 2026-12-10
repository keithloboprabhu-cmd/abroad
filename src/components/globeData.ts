import { CITY_LIST, CITIES } from "@/data/cities";
import type { ArcSpec } from "@/globe/Arcs";
import { frameFor, labelSideFor } from "@/globe/geo";
import type { GlobeLabel, Overview } from "@/globe/GlobeCanvas";
import type { PinSpec } from "@/globe/Pins";
import { distanceKm } from "@/lib/draftPlan";
import { tripCityIds, type City, type Trip, type WishlistItem } from "@/lib/model";
import { STATUS_LABEL } from "./StatusGlyph";

/** How far "the neighborhood" reaches when framing the globe around home. */
const REGION_KM = 2200;
const EUROPE = ["lisbon", "dublin", "stockholm", "athens", "rome"];

interface Options {
  home: City | null;
  wishlist?: WishlistItem[];
  trips?: Trip[];
  /** Window whose trip is in focus. */
  selectedWindowId?: string | null;
  /** City in focus when there is no trip for it (e.g. picking a home base). */
  selectedCityId?: string | null;
  /** Show every catalog city as a small tappable dot. */
  showCandidates?: boolean;
  /** Show every catalog city as a quiet dot with no label: the map's backdrop. */
  showDots?: boolean;
  /** Number the wishlist cities. */
  showRanks?: boolean;
  /**
   * Price glow: a fare per city for one window. Cities brighten the cheaper
   * they are, and their labels show the fare.
   */
  fareOf?: (city: City) => number | null;
  /** Friends' names by the city they are in right now. */
  friendsByCity?: Map<string, string[]>;
}

/** Turns semester data into what the globe draws: pins, name labels, arcs and a camera framing. */
export function buildGlobe({
  home,
  wishlist = [],
  trips = [],
  selectedWindowId = null,
  selectedCityId = null,
  showCandidates = false,
  showDots = false,
  showRanks = false,
  fareOf,
  friendsByCity,
}: Options) {
  const pins: PinSpec[] = [];
  const labels: GlobeLabel[] = [];
  const arcs: ArcSpec[] = [];
  const seen = new Set<string>();
  const anchor = home ?? { lat: 49, lon: 6 };

  if (home) {
    seen.add(home.id);
    pins.push({ id: home.id, lat: home.lat, lon: home.lon, accent: home.accent, kind: "home", sticker: false, selected: false });
    labels.push({ id: home.id, name: home.name, lat: home.lat, lon: home.lon, kind: "home", side: "left", selected: false });
  }

  const rankOf = new Map(wishlist.map((w) => [w.cityId, w.rank]));

  for (const t of trips) {
    if (!home) continue;
    const selected = t.windowId === selectedWindowId;
    // Home to the main city, then on to each nearby city on the same weekend.
    let from = home;
    for (const id of tripCityIds(t)) {
      const c = CITIES[id];
      if (!c) continue;
      arcs.push({ id: `${t.windowId}-${c.id}`, from, to: c, status: t.status, selected });
      from = c;
      if (seen.has(c.id)) continue;
      seen.add(c.id);
      // Pins take the trip's color, the same as its line and its row on the board.
      pins.push({ id: c.id, lat: c.lat, lon: c.lon, accent: c.accent, kind: "city", sticker: false, status: t.status, selected });
      labels.push({
        id: c.id,
        name: c.name,
        lat: c.lat,
        lon: c.lon,
        kind: "city",
        side: labelSideFor(anchor, c),
        selected,
        statusLabel: STATUS_LABEL[t.status],
        rank: showRanks ? rankOf.get(c.id) : undefined,
      });
    }
  }

  for (const w of [...wishlist].sort((a, b) => a.rank - b.rank)) {
    const c = CITIES[w.cityId];
    if (!c || seen.has(c.id)) continue;
    seen.add(c.id);
    const selected = c.id === selectedCityId;
    pins.push({ id: c.id, lat: c.lat, lon: c.lon, accent: c.accent, kind: "city", sticker: false, selected });
    labels.push({
      id: c.id,
      name: c.name,
      lat: c.lat,
      lon: c.lon,
      kind: "city",
      side: labelSideFor(anchor, c),
      selected,
      rank: showRanks ? w.rank : undefined,
    });
  }

  if (showCandidates) {
    for (const c of CITY_LIST) {
      if (seen.has(c.id)) continue;
      const selected = c.id === selectedCityId;
      pins.push({ id: c.id, lat: c.lat, lon: c.lon, accent: c.accent, kind: "candidate", sticker: false, selected });
      labels.push({ id: c.id, name: c.name, lat: c.lat, lon: c.lon, kind: "candidate", side: labelSideFor(anchor, c), selected });
    }
  }

  // Price glow: spread the fares across 0 to 1, cheapest brightest.
  if (fareOf) {
    const fares = new Map<string, number>();
    for (const p of pins) {
      const fare = p.kind === "home" ? null : fareOf(CITIES[p.id]);
      if (fare !== null) fares.set(p.id, fare);
    }
    const values = [...fares.values()];
    const min = Math.min(...values);
    const max = Math.max(...values);
    for (const p of pins) {
      const fare = fares.get(p.id);
      if (fare !== undefined) p.glow = max > min ? 0.12 + 0.88 * ((max - fare) / (max - min)) ** 1.6 : 0.6;
    }
    for (const l of labels) {
      const fare = fares.get(l.id);
      if (fare !== undefined) l.price = `€${fare}`;
    }
  }

  // Friends: their names go under the name of the city they are in. A city
  // with no label yet (nobody's trip, not on the wishlist) gets a quiet one.
  if (friendsByCity) {
    for (const [cityId, names] of friendsByCity) {
      const c = CITIES[cityId];
      if (!c || names.length === 0) continue;
      let label = labels.find((l) => l.id === c.id);
      if (!label) {
        seen.add(c.id);
        pins.push({ id: c.id, lat: c.lat, lon: c.lon, accent: c.accent, kind: "candidate", sticker: false, selected: false, friend: true });
        label = { id: c.id, name: c.name, lat: c.lat, lon: c.lon, kind: "candidate", side: labelSideFor(anchor, c), selected: false };
        labels.push(label);
      }
      label.friends = names;
    }
  }

  // Backdrop dots go in last so they never take a label or a price.
  if (showDots && !showCandidates) {
    for (const c of CITY_LIST) {
      if (seen.has(c.id)) continue;
      pins.push({ id: c.id, lat: c.lat, lon: c.lon, accent: c.accent, kind: "candidate", sticker: false, selected: false, quiet: true });
    }
  }

  // Frame what matters: home and the places in play. While picking from the
  // whole catalog, keep most of Europe in view.
  const focusPoints = labels.filter((l) => l.kind === "home" || l.kind === "city");
  // The catalog spans the world, so the wide view is the home region: cities
  // within a short flight, or western Europe before a home is picked.
  const region = home ? CITY_LIST.filter((c) => distanceKm(home, c) < REGION_KM) : EUROPE.map((id) => CITIES[id]);
  const wide = home ? [home, ...region, ...focusPoints.filter((l) => distanceKm(home, l) < REGION_KM * 2)] : region;
  const overview: Overview = showCandidates || focusPoints.length < 2 ? frameFor(wide, 30) : frameFor(focusPoints);

  return { pins, labels, arcs, overview };
}
