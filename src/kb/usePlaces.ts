"use client";

/**
 * A city's places for the map and the planner: the guide's attractions,
 * gems, markets, cafés and venues that could be placed on OpenStreetMap
 * (public/kb/places, built from data/places), else the hand-seeded list.
 */
import { useEffect, useState } from "react";
import { placesFor } from "@/data/places";
import type { City, Place, PlaceCategory } from "@/lib/model";

interface RawPlace {
  id: string;
  name: string;
  /** The guide's own wording, when the map name was shortened. */
  raw?: string;
  from: string;
  category: PlaceCategory;
  lat: number;
  lng: number;
  osm: string;
  minutes: number;
  opening_hours?: string;
  website?: string;
  wikidata?: string;
  why?: string;
  price_note?: string;
  booking?: string;
}

export type PlacesState = { status: "loading" | "ready"; places: Place[]; source: "osm" | "seeded" | "none" };

const cache = new Map<string, Promise<Place[] | null>>();

const linkFor = (p: RawPlace) =>
  p.osm.startsWith("wikidata/") ? `https://www.wikidata.org/wiki/${p.osm.slice(9)}` : `https://www.openstreetmap.org/${p.osm}`;

function load(city: City): Promise<Place[] | null> {
  let hit = cache.get(city.id);
  if (!hit) {
    hit = fetch(`/kb/places/${city.id}.json`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { places: RawPlace[] } | null) =>
        data
          ? data.places.map(
              (p): Place => ({
                id: `${city.id}:${p.id}`,
                cityId: city.id,
                name: p.name,
                category: p.category,
                lat: p.lat,
                lon: p.lng,
                minutes: p.minutes,
                source: p.osm.startsWith("wikidata/") ? "Wikidata" : "OpenStreetMap",
                link: linkFor(p),
                why: p.why,
                priceNote: p.price_note,
                booking: p.booking,
                hours: p.opening_hours,
                website: p.website,
                from: p.from,
                guideName: p.raw ?? p.name,
              }),
            )
          : null,
      )
      .catch(() => null);
    cache.set(city.id, hit);
  }
  return hit;
}

export function useCityPlaces(city: City | null): PlacesState {
  const [state, setState] = useState<{ id: string | null; value: PlacesState }>({ id: null, value: { status: "loading", places: [], source: "none" } });
  useEffect(() => {
    if (!city) return;
    let live = true;
    load(city).then((places) => {
      if (!live) return;
      const seeded = placesFor(city);
      setState({
        id: city.id,
        value: places && places.length ? { status: "ready", places, source: "osm" } : { status: "ready", places: seeded, source: seeded.length ? "seeded" : "none" },
      });
    });
    return () => {
      live = false;
    };
  }, [city]);
  if (!city) return { status: "ready", places: [], source: "none" };
  return state.id === city.id ? state.value : { status: "loading", places: [], source: "none" };
}

/** Places you can visit, as opposed to neighborhoods (areas). */
export const isVisit = (p: Place) => p.category !== "area";

/** Order places for a first pass: top sights first, then gems, then the rest. */
const PRIORITY: Record<string, number> = { top_attractions: 0, hidden_gems: 1, free_and_cheap: 2, markets: 3, coffee: 5, cheap_eats: 5, venues: 6 };
export const byPriority = (a: Place, b: Place) => (PRIORITY[a.from ?? ""] ?? 4) - (PRIORITY[b.from ?? ""] ?? 4);
