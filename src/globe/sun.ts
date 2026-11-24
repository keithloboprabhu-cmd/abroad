import { Vector3 } from "three";
import { latLonToVec3 } from "./geo";

/**
 * Where the sun is directly overhead right now, in degrees.
 * Good to about a degree, which is plenty for soft day/night shading.
 */
export function subsolarPoint(date: Date) {
  const start = Date.UTC(date.getUTCFullYear(), 0, 0);
  const dayOfYear = (date.getTime() - start) / 86400000;
  const lat = -23.44 * Math.cos(((2 * Math.PI) / 365) * (dayOfYear + 10));
  const hours = date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600;
  let lon = -15 * (hours - 12);
  if (lon < -180) lon += 360;
  if (lon > 180) lon -= 360;
  return { lat, lon };
}

/** Unit vector from the globe's center toward the sun, in globe space. */
export function sunDirection(date: Date, out = new Vector3()): Vector3 {
  const p = subsolarPoint(date);
  return latLonToVec3(p.lat, p.lon, 1, out);
}
