/**
 * The city map's look: OpenFreeMap vector tiles (OpenStreetMap data, no key)
 * drawn in the app's own paper, ocean and ink. One style per theme. Only the
 * layers a walker needs: water, parks, buildings, streets, rail and names.
 */
import type { StyleSpecification } from "maplibre-gl";
import { globe, surface, type ThemeName } from "@/design/tokens";

const PALETTE: Record<ThemeName, Record<string, string>> = {
  day: {
    land: "#F7F1E4",
    water: globe.day.ocean,
    park: "#E2EFD9",
    building: "#EDE3CF",
    road: "#FFFFFF",
    roadCase: "#E2D6BE",
    minor: "#FFFDF8",
    path: "#D8CAB0",
    rail: "#BFB39B",
    label: surface.day.inkSoft,
    labelStrong: surface.day.ink,
    halo: "#FBF7EE",
  },
  night: {
    land: "#1A2756",
    water: globe.night.shadow,
    park: "#1B3150",
    building: "#1F2C5C",
    road: "#33457F",
    roadCase: "#111A3C",
    minor: "#26366B",
    path: "#2C3B70",
    rail: "#3B4C86",
    label: surface.night.inkSoft,
    labelStrong: surface.night.ink,
    halo: "#0D1630",
  },
};

const lines = ["match", ["geometry-type"], ["LineString", "MultiLineString"], true, false] as const;
const polys = ["match", ["geometry-type"], ["Polygon", "MultiPolygon"], true, false] as const;

export const MAP_ATTRIBUTION = '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';

export function mapStyle(theme: ThemeName): StyleSpecification {
  const c = PALETTE[theme];
  return {
    version: 8,
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    sources: {
      omt: { type: "vector", url: "https://tiles.openfreemap.org/planet", attribution: MAP_ATTRIBUTION },
    },
    layers: [
      { id: "land", type: "background", paint: { "background-color": c.land } },
      { id: "park", type: "fill", source: "omt", "source-layer": "park", filter: polys as never, paint: { "fill-color": c.park } },
      {
        id: "green",
        type: "fill",
        source: "omt",
        "source-layer": "landcover",
        filter: ["match", ["get", "class"], ["grass", "wood"], true, false],
        paint: { "fill-color": c.park, "fill-opacity": 0.8 },
      },
      { id: "water", type: "fill", source: "omt", "source-layer": "water", filter: ["all", polys, ["!=", ["get", "brunnel"], "tunnel"]] as never, paint: { "fill-color": c.water } },
      { id: "river", type: "line", source: "omt", "source-layer": "waterway", paint: { "line-color": c.water, "line-width": ["interpolate", ["linear"], ["zoom"], 10, 1, 16, 4] } },
      { id: "building", type: "fill", source: "omt", "source-layer": "building", minzoom: 14, paint: { "fill-color": c.building } },
      {
        id: "path",
        type: "line",
        source: "omt",
        "source-layer": "transportation",
        minzoom: 14,
        filter: ["all", lines, ["match", ["get", "class"], ["path", "track"], true, false]] as never,
        paint: { "line-color": c.path, "line-width": 1, "line-dasharray": [2, 2] },
      },
      {
        id: "minor",
        type: "line",
        source: "omt",
        "source-layer": "transportation",
        filter: ["all", lines, ["match", ["get", "class"], ["minor", "service", "pedestrian"], true, false]] as never,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": c.minor, "line-width": ["interpolate", ["exponential", 1.5], ["zoom"], 13, 0.5, 18, 10] },
      },
      {
        id: "major-case",
        type: "line",
        source: "omt",
        "source-layer": "transportation",
        filter: ["all", lines, ["match", ["get", "class"], ["primary", "secondary", "tertiary", "trunk", "motorway"], true, false]] as never,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": c.roadCase, "line-width": ["interpolate", ["exponential", 1.5], ["zoom"], 10, 1, 18, 22] },
      },
      {
        id: "major",
        type: "line",
        source: "omt",
        "source-layer": "transportation",
        filter: ["all", lines, ["match", ["get", "class"], ["primary", "secondary", "tertiary", "trunk", "motorway"], true, false]] as never,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": c.road, "line-width": ["interpolate", ["exponential", 1.5], ["zoom"], 10, 0.5, 18, 18] },
      },
      {
        id: "rail",
        type: "line",
        source: "omt",
        "source-layer": "transportation",
        filter: ["all", lines, ["match", ["get", "class"], ["rail", "transit"], true, false], ["!=", ["get", "brunnel"], "tunnel"]] as never,
        paint: { "line-color": c.rail, "line-width": 1.2, "line-dasharray": [3, 2] },
      },
      {
        id: "street-names",
        type: "symbol",
        source: "omt",
        "source-layer": "transportation_name",
        minzoom: 15,
        layout: { "symbol-placement": "line", "text-field": ["coalesce", ["get", "name:en"], ["get", "name"]], "text-font": ["Noto Sans Regular"], "text-size": 11 },
        paint: { "text-color": c.label, "text-halo-color": c.halo, "text-halo-width": 1.5 },
      },
      {
        id: "water-names",
        type: "symbol",
        source: "omt",
        "source-layer": "water_name",
        layout: { "text-field": ["coalesce", ["get", "name:en"], ["get", "name"]], "text-font": ["Noto Sans Italic"], "text-size": 12 },
        paint: { "text-color": c.label, "text-halo-color": c.halo, "text-halo-width": 1.5 },
      },
      {
        id: "places",
        type: "symbol",
        source: "omt",
        "source-layer": "place",
        filter: ["match", ["get", "class"], ["suburb", "quarter", "neighbourhood", "town", "village"], true, false],
        layout: {
          "text-field": ["coalesce", ["get", "name:en"], ["get", "name"]],
          "text-font": ["Noto Sans Bold"],
          "text-size": ["interpolate", ["linear"], ["zoom"], 11, 10, 16, 13],
          "text-transform": "uppercase",
          "text-letter-spacing": 0.08,
          "text-max-width": 8,
        },
        paint: { "text-color": c.label, "text-halo-color": c.halo, "text-halo-width": 2, "text-opacity": 0.8 },
      },
    ],
  };
}
