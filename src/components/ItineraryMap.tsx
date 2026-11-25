"use client";

import { useState } from "react";
import { distanceKm } from "@/lib/draftPlan";
import type { DayPlan } from "@/lib/itinerary";
import type { Place } from "@/lib/model";

interface Props {
  plans: DayPlan[];
  /** Every place for the city, so unplanned ones can show as hollow dots. */
  places: Place[];
  cityName: string;
}

const W = 520;
const H = 300;
const PAD = 34;

/**
 * A to-scale sketch of one day: stops numbered in order, joined by dotted
 * lines for walks and solid lines for transit. There are no streets yet; a
 * real city map takes over here once map tiles are connected.
 */
export function ItineraryMap({ plans, places, cityName }: Props) {
  const firstBusy = plans.find((p) => p.items.length > 0)?.day ?? 1;
  const [day, setDay] = useState(firstBusy);
  const plan = plans.find((p) => p.day === day) ?? plans[0];
  if (!plan || places.length === 0) return null;

  // Fit every place for the city, so the frame does not jump between days.
  const lats = places.map((p) => p.lat);
  const lons = places.map((p) => p.lon);
  const midLat = (Math.min(...lats) + Math.max(...lats)) / 2;
  const kx = Math.cos((midLat * Math.PI) / 180);
  const minX = Math.min(...lons) * kx;
  const maxX = Math.max(...lons) * kx;
  const minY = Math.min(...lats);
  const maxY = Math.max(...lats);
  const scale = Math.min((W - 2 * PAD) / Math.max(1e-6, maxX - minX), (H - 2 * PAD) / Math.max(1e-6, maxY - minY));
  const ox = (W - (maxX - minX) * scale) / 2;
  const oy = (H - (maxY - minY) * scale) / 2;
  const x = (p: { lon: number }) => ox + (p.lon * kx - minX) * scale;
  const y = (p: { lat: number }) => H - oy - (p.lat - minY) * scale;

  // A scale bar: how many pixels is one kilometre?
  const pxPerKm = scale / 111.32;
  const barKm = pxPerKm * 1 > 120 ? 0.5 : pxPerKm * 1 < 30 ? 2 : 1;

  const today = new Set(plan.items.map((i) => i.place.id));
  const others = places.filter((p) => !today.has(p.id));
  const farthest = plan.items.length > 1 ? Math.max(...plan.items.slice(1).map((it, i) => distanceKm(plan.items[i].place, it.place))) : 0;

  return (
    <figure className="imap">
      <div className="chips" role="radiogroup" aria-label="Day to show on the map">
        {plans.map((p) => (
          <button key={p.day} type="button" role="radio" className="chip" aria-checked={p.day === day} onClick={() => setDay(p.day)}>
            Day {p.day}
          </button>
        ))}
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={
          plan.items.length
            ? `Day ${plan.day} in ${cityName}: ${plan.items.map((i) => i.place.name).join(", then ")}.`
            : `Day ${plan.day} in ${cityName}: nothing planned.`
        }
      >
        <rect width={W} height={H} rx="16" className="imap-bg" />
        {others.map((p) => (
          <circle key={p.id} cx={x(p)} cy={y(p)} r="5" className="imap-other">
            <title>{p.name}</title>
          </circle>
        ))}
        {plan.items.map((it, i) =>
          i === 0 ? null : (
            <line
              key={`leg-${it.place.id}`}
              x1={x(plan.items[i - 1].place)}
              y1={y(plan.items[i - 1].place)}
              x2={x(it.place)}
              y2={y(it.place)}
              className="imap-leg"
              data-mode={it.leg?.mode}
            />
          ),
        )}
        {plan.items.map((it, i) => (
          <g key={it.place.id} transform={`translate(${x(it.place)} ${y(it.place)})`}>
            <circle r="13" className="imap-stop" />
            <text className="imap-num" dy="0.36em" textAnchor="middle">
              {i + 1}
            </text>
            {/* Names go under the marker (above it near the bottom edge), clear of the lines between stops. */}
            <text className="imap-name" y={y(it.place) > H - 56 ? -22 : 28} textAnchor={x(it.place) < 70 ? "start" : x(it.place) > W - 70 ? "end" : "middle"}>
              {it.place.name}
            </text>
          </g>
        ))}
        <g transform={`translate(${PAD - 14} ${H - 16})`}>
          <line x1="0" x2={barKm * pxPerKm} y1="0" y2="0" className="imap-scale" />
          <text className="imap-scale-text" x={barKm * pxPerKm + 8} dy="0.34em">
            {barKm} km
          </text>
        </g>
      </svg>
      <figcaption className="panel-note">
        {plan.items.length === 0
          ? "Nothing planned this day. Hollow dots are places you have not added."
          : `Stops in order. Dotted is a walk, solid is transit${farthest > 0 ? `; the longest hop is about ${farthest.toFixed(1)} km` : ""}. To scale, without streets.`}
      </figcaption>
    </figure>
  );
}
