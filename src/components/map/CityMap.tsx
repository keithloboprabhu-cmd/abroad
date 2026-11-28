"use client";

/**
 * A real street map of a city (MapLibre with OpenFreeMap tiles) with the
 * guide's places as pins, the trip's days as routes and where you sleep.
 * Pins are buttons, so the map works from the keyboard; the list beside it
 * is always the full alternative.
 *
 * MapLibre is loaded only when a map is on screen.
 */
import { useEffect, useRef, useState } from "react";
import type { GeoJSONSource, Map as MapLibre, Marker } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { accent } from "@/design/tokens";
import type { PlaceCategory } from "@/lib/model";
import { useTheme } from "@/lib/theme";
import { CATEGORY_LABEL, dayAccent, glyphSvg } from "./glyphs";
import { mapStyle } from "./style";
import "./map.css";

const CHECK_SVG = `<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="m3.5 8.5 3 3 6-7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

export interface MapPin {
  id: string;
  lat: number;
  lon: number;
  name: string;
  category: PlaceCategory;
  /** On the plan: which day, and its stop number on that day (0-based). */
  day?: number;
  order?: number;
  /** Pins for days other than the one in focus fade back. */
  dim?: boolean;
  custom?: boolean;
  /** Picked to do, but not on a day yet. */
  picked?: boolean;
}

export interface MapLeg {
  day: number;
  from: [lon: number, lat: number];
  to: [lon: number, lat: number];
  mode: "walk" | "transit";
}

interface Props {
  center: { lat: number; lon: number };
  pins: MapPin[];
  legs?: MapLeg[];
  base?: { lat: number; lon: number; name: string } | null;
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
  /** While true, a click on the map drops a pin there. */
  dropping?: boolean;
  onDrop?: (at: { lat: number; lon: number }) => void;
  /** Routes for other days fade back when one day is in focus. */
  focusDay?: number | null;
  /** The map refits to its pins whenever this changes. */
  fitKey?: string;
  label: string;
  className?: string;
}

const EMPTY = { type: "FeatureCollection" as const, features: [] };

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

export function CityMap({ center, pins, legs = [], base, selectedId, onSelect, dropping, onDrop, focusDay, fitKey, label, className }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibre | null>(null);
  const lib = useRef<typeof import("maplibre-gl") | null>(null);
  const markers = useRef(new Map<string, Marker>());
  const baseMarker = useRef<Marker | null>(null);
  const [ready, setReady] = useState(false);
  const [styleTick, setStyleTick] = useState(0);
  const [failed, setFailed] = useState(false);
  const theme = useTheme((s) => s.theme);
  const handlers = useRef({ onSelect, onDrop, dropping });
  useEffect(() => {
    handlers.current = { onSelect, onDrop, dropping };
  }, [onSelect, onDrop, dropping]);

  // Create the map once.
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const maplibre = await import("maplibre-gl");
        if (!live || !box.current) return;
        maplibre.setWorkerUrl("/vendor/maplibre-gl-worker.mjs");
        lib.current = maplibre;
        const m = new maplibre.Map({
          container: box.current,
          style: mapStyle(useTheme.getState().theme),
          center: [center.lon, center.lat],
          zoom: 13.5,
          minZoom: 9,
          maxZoom: 18,
          attributionControl: { compact: true },
          dragRotate: false,
          pitchWithRotate: false,
          cooperativeGestures: false,
        });
        m.touchZoomRotate.disableRotation();
        m.addControl(new maplibre.NavigationControl({ showCompass: false }), "top-right");
        m.on("style.load", () => setStyleTick((t) => t + 1));
        m.on("load", () => live && setReady(true));
        m.on("click", (e) => {
          const h = handlers.current;
          if (h.dropping && h.onDrop) h.onDrop({ lat: e.lngLat.lat, lon: e.lngLat.lng });
          else h.onSelect?.(null);
        });
        m.on("error", (e) => {
          // A missing tile is normal at the edges; only a dead style means no map.
          if (String(e.error?.message ?? "").includes("style")) setFailed(true);
        });
        map.current = m;
      } catch {
        if (live) setFailed(true);
      }
    })();
    const current = markers.current;
    return () => {
      live = false;
      current.forEach((mk) => mk.remove());
      current.clear();
      map.current?.remove();
      map.current = null;
    };
    // The map is created once; later props are applied by the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Follow the app's day and night theme.
  useEffect(() => {
    if (ready) map.current?.setStyle(mapStyle(theme));
  }, [theme, ready]);

  // Routes: one line per leg, colored by day, dotted when walking.
  useEffect(() => {
    const m = map.current;
    if (!ready || !m || !m.isStyleLoaded()) return;
    const data = {
      type: "FeatureCollection" as const,
      features: legs.map((l) => ({
        type: "Feature" as const,
        properties: { day: l.day, mode: l.mode, color: accent[dayAccent(l.day)], faded: focusDay != null && focusDay !== l.day ? 1 : 0 },
        geometry: { type: "LineString" as const, coordinates: [l.from, l.to] },
      })),
    };
    const src = m.getSource("legs") as GeoJSONSource | undefined;
    if (src) {
      src.setData(data);
      return;
    }
    m.addSource("legs", { type: "geojson", data: legs.length ? data : EMPTY });
    const opacity = ["case", ["==", ["get", "faded"], 1], 0.25, 1] as never;
    m.addLayer({
      id: "legs-case",
      type: "line",
      source: "legs",
      layout: { "line-cap": "round" },
      paint: { "line-color": theme === "night" ? "#0D1630" : "#FFFFFF", "line-width": 7, "line-opacity": opacity },
    });
    m.addLayer({
      id: "legs-walk",
      type: "line",
      source: "legs",
      filter: ["==", ["get", "mode"], "walk"],
      layout: { "line-cap": "round" },
      paint: { "line-color": ["get", "color"], "line-width": 4, "line-dasharray": [0.1, 1.8], "line-opacity": opacity },
    });
    m.addLayer({
      id: "legs-transit",
      type: "line",
      source: "legs",
      filter: ["==", ["get", "mode"], "transit"],
      layout: { "line-cap": "round" },
      paint: { "line-color": ["get", "color"], "line-width": 4, "line-opacity": opacity },
    });
  }, [legs, focusDay, ready, styleTick, theme]);

  // Pins: kept as HTML buttons and updated in place.
  useEffect(() => {
    const m = map.current;
    const maplibre = lib.current;
    if (!ready || !m || !maplibre) return;
    const seen = new Set<string>();
    for (const pin of pins) {
      seen.add(pin.id);
      let mk = markers.current.get(pin.id);
      if (!mk) {
        const el = document.createElement("button");
        el.type = "button";
        el.className = "pin";
        el.addEventListener("click", (e) => {
          e.stopPropagation();
          handlers.current.onSelect?.(el.dataset.id ?? null);
        });
        mk = new maplibre.Marker({ element: el, anchor: "bottom" }).setLngLat([pin.lon, pin.lat]).addTo(m);
        markers.current.set(pin.id, mk);
      }
      const el = mk.getElement() as HTMLButtonElement;
      const planned = pin.day != null && pin.order != null;
      el.dataset.id = pin.id;
      el.dataset.cat = pin.category;
      el.dataset.state = planned ? "planned" : pin.picked ? "picked" : "idle";
      el.dataset.accent = planned ? dayAccent(pin.day!) : "";
      el.dataset.dim = pin.dim ? "true" : "false";
      el.dataset.custom = pin.custom ? "true" : "false";
      el.setAttribute("aria-pressed", String(pin.id === selectedId));
      el.setAttribute(
        "aria-label",
        `${pin.name}, ${CATEGORY_LABEL[pin.category].toLowerCase()}${planned ? `, day ${pin.day}, stop ${pin.order! + 1}` : pin.picked ? ", picked" : ""}`,
      );
      el.innerHTML = `<span class="pin-head">${planned ? `<b>${pin.order! + 1}</b>` : pin.picked ? CHECK_SVG : glyphSvg(pin.category)}</span>`;
      el.style.zIndex = pin.id === selectedId ? "30" : planned || pin.picked ? "20" : "10";
      mk.setLngLat([pin.lon, pin.lat]);
    }
    for (const [id, mk] of markers.current) {
      if (!seen.has(id)) {
        mk.remove();
        markers.current.delete(id);
      }
    }
  }, [pins, selectedId, ready]);

  // Where you sleep.
  useEffect(() => {
    const m = map.current;
    const maplibre = lib.current;
    if (!ready || !m || !maplibre) return;
    baseMarker.current?.remove();
    baseMarker.current = null;
    if (!base) return;
    const el = document.createElement("div");
    el.className = "pin-base";
    el.setAttribute("role", "img");
    el.setAttribute("aria-label", `Where you are staying: ${base.name}`);
    el.innerHTML = `<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M8 1.8 1.5 7.2v1.3h1.6V14h3.6v-3.6h2.6V14h3.6V8.5h1.6V7.2z" fill="currentColor"/></svg>`;
    baseMarker.current = new maplibre.Marker({ element: el }).setLngLat([base.lon, base.lat]).addTo(m);
  }, [base, ready]);

  // Fit the map to what matters: the planned stops if any, else every pin.
  useEffect(() => {
    const m = map.current;
    const maplibre = lib.current;
    if (!ready || !m || !maplibre) return;
    const planned = pins.filter((p) => p.day != null && (focusDay == null || p.day === focusDay));
    let pts: { lat: number; lon: number }[] = (planned.length ? planned : pins).filter((p) => p.category !== "area" || pins.length < 4);
    // With nothing planned, frame the heart of the city: leave out far-flung places (a hilltop town, an airport-side sight).
    if (!planned.length && pts.length > 4) {
      const mid = { lat: median(pts.map((p) => p.lat)), lon: median(pts.map((p) => p.lon)) };
      const dist = pts.map((p) => Math.hypot(p.lat - mid.lat, (p.lon - mid.lon) * Math.cos((mid.lat * Math.PI) / 180)));
      const limit = Math.max(0.018, median(dist) * 2.5);
      pts = pts.filter((_, i) => dist[i] <= limit);
    }
    if (base) pts.push(base);
    if (pts.length === 0) return;
    const bounds = new maplibre.LngLatBounds();
    pts.forEach((p) => bounds.extend([p.lon, p.lat]));
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    m.fitBounds(bounds, { padding: { top: 56, bottom: 40, left: 40, right: 40 }, maxZoom: 15.5, duration: reduce ? 0 : 600 });
    // Only refit when asked to (a new day in focus, a new trip), not on every pin change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey, focusDay, ready]);

  // Bring the selected pin into view.
  useEffect(() => {
    const m = map.current;
    if (!ready || !m || !selectedId) return;
    const pin = pins.find((p) => p.id === selectedId);
    if (!pin) return;
    const pt = m.project([pin.lon, pin.lat]);
    const { clientWidth: w, clientHeight: h } = m.getContainer();
    if (pt.x < 40 || pt.y < 60 || pt.x > w - 40 || pt.y > h - 40) {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      m.easeTo({ center: [pin.lon, pin.lat], duration: reduce ? 0 : 500 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, ready]);

  return (
    <div className={`citymap ${className ?? ""}`} data-dropping={dropping || undefined}>
      <div ref={box} className="citymap-canvas" role="region" aria-label={label} />
      {!ready && !failed && <div className="citymap-wait" aria-hidden="true" />}
      {failed && <p className="citymap-failed">The map could not load. Check your connection; the list still has every place.</p>}
    </div>
  );
}
