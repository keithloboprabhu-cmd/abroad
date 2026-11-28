/**
 * Sunset times and local clock conversions, computed on the device: no
 * lookups. The sunrise equation below is good to a couple of minutes, which
 * is plenty for planning where to be.
 */
import type { ISODate } from "./model";

const rad = Math.PI / 180;
const JD_UNIX = 2440587.5;
const J2000 = 2451545;

/** The UTC instant of sunset, or null where the sun does not set (or rise) that day. */
export function sunsetUtc(date: ISODate, lat: number, lon: number): Date | null {
  const noon = Date.parse(`${date}T12:00:00Z`);
  const n = Math.round(noon / 86400000 + JD_UNIX - J2000 + 0.0008);
  const jStar = n - lon / 360;
  const m = (357.5291 + 0.98560028 * jStar) % 360;
  const c = 1.9148 * Math.sin(m * rad) + 0.02 * Math.sin(2 * m * rad) + 0.0003 * Math.sin(3 * m * rad);
  const lambda = (m + c + 180 + 102.9372) % 360;
  const transit = J2000 + jStar + 0.0053 * Math.sin(m * rad) - 0.0069 * Math.sin(2 * lambda * rad);
  const sinDec = Math.sin(lambda * rad) * Math.sin(23.4397 * rad);
  const cosDec = Math.cos(Math.asin(sinDec));
  const cosW = (Math.sin(-0.833 * rad) - Math.sin(lat * rad) * sinDec) / (Math.cos(lat * rad) * cosDec);
  if (cosW < -1 || cosW > 1) return null;
  const set = transit + Math.acos(cosW) / rad / 360;
  return new Date((set - JD_UNIX) * 86400000);
}

/** Minutes past local midnight for an instant, in an IANA zone. */
export function localMinutes(at: Date, tz: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(at);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return get("hour") * 60 + get("minute");
}

/** Sunset on a date, in minutes past local midnight, or null. */
export function sunsetLocal(date: ISODate, lat: number, lon: number, tz: string): number | null {
  const at = sunsetUtc(date, lat, lon);
  return at ? localMinutes(at, tz) : null;
}

/** How far a zone is ahead of UTC at an instant, in minutes. */
function offsetAt(at: Date, tz: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return Math.round((asUtc - at.getTime()) / 60000);
}

/**
 * The UTC instant of a local wall-clock time. `minutes` may run past
 * midnight (a late night out ending at 25:30 is 01:30 the next day).
 */
export function localToUtc(date: ISODate, minutes: number, tz: string): Date {
  const wall = Date.parse(`${date}T00:00:00Z`) + minutes * 60000;
  // Two passes settle the offset across a daylight-saving change.
  let guess = wall - offsetAt(new Date(wall), tz) * 60000;
  guess = wall - offsetAt(new Date(guess), tz) * 60000;
  return new Date(guess);
}
