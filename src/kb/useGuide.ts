"use client";

import { useEffect, useState } from "react";
import type { CityRecord, CountriesFile, CountryRecord } from "@kb/schema";

export interface DestinationStub {
  id: string;
  name: string;
  tagline: string;
  top_3: string[];
  how_to_get_there: string;
  nearest_city_id: string;
}

export interface GuideData {
  record: CityRecord;
  country: CountryRecord | null;
  schengen: CountriesFile["schengen_area"] | null;
  stubs: DestinationStub[];
}

export type GuideState = { status: "loading" } | { status: "ready"; data: GuideData } | { status: "stub" } | { status: "error" };

// Guides are served by the app itself (public/kb, later Supabase), never fetched
// from a third party. One copy of each is kept for the session.
const cache = new Map<string, Promise<unknown>>();

function getJson<T>(url: string): Promise<T> {
  let hit = cache.get(url);
  if (!hit) {
    hit = fetch(url).then((res) => {
      if (!res.ok) throw new Error(String(res.status));
      return res.json();
    });
    hit.catch(() => cache.delete(url));
    cache.set(url, hit);
  }
  return hit as Promise<T>;
}

export const guideUrl = (id: string) => `/kb/cities/${id}.json`;

/** Loads a city's full guide. `hasGuide` comes from the bundled index. */
export function useGuide(id: string | null, hasGuide: boolean): GuideState {
  const [state, setState] = useState<{ key: string | null; value: GuideState }>({ key: null, value: { status: "loading" } });

  useEffect(() => {
    if (!id || !hasGuide) return;
    let live = true;
    Promise.all([
      getJson<CityRecord>(guideUrl(id)),
      getJson<CountriesFile>("/kb/countries.json").catch(() => null),
      getJson<DestinationStub[]>("/kb/stubs.json").catch(() => []),
    ])
      .then(([record, countries, stubs]) => {
        if (!live) return;
        const country = countries?.countries.find((c) => c.code === record.country_code) ?? null;
        setState({ key: id, value: { status: "ready", data: { record, country, schengen: country?.schengen ? (countries?.schengen_area ?? null) : null, stubs } } });
      })
      .catch(() => live && setState({ key: id, value: { status: "error" } }));
    return () => {
      live = false;
    };
  }, [id, hasGuide]);

  if (!id || !hasGuide) return { status: "stub" };
  return state.key === id ? state.value : { status: "loading" };
}
