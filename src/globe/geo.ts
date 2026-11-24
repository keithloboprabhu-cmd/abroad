import { Vector3 } from "three";

export const DEG = Math.PI / 180;

/**
 * Latitude/longitude in degrees to a point on the globe.
 * Matches the baked texture: longitude 0 faces +X, north is +Y.
 */
export function latLonToVec3(lat: number, lon: number, r = 1, out = new Vector3()): Vector3 {
  const la = lat * DEG;
  const lo = lon * DEG;
  const c = Math.cos(la);
  return out.set(c * Math.cos(lo) * r, Math.sin(la) * r, -c * Math.sin(lo) * r);
}

/** Angle in radians between two unit vectors. */
export function angleBetween(a: Vector3, b: Vector3): number {
  return Math.acos(Math.min(1, Math.max(-1, a.dot(b))));
}

/** Spherical interpolation between two unit vectors. */
export function slerpUnit(a: Vector3, b: Vector3, t: number, out = new Vector3()): Vector3 {
  const omega = angleBetween(a, b);
  if (omega < 1e-6) return out.copy(a);
  const s = Math.sin(omega);
  const ka = Math.sin((1 - t) * omega) / s;
  const kb = Math.sin(t * omega) / s;
  return out.set(a.x * ka + b.x * kb, a.y * ka + b.y * kb, a.z * ka + b.z * kb);
}

/** Great-circle midpoint, in degrees. */
export function midpoint(lat1: number, lon1: number, lat2: number, lon2: number) {
  const m = slerpUnit(latLonToVec3(lat1, lon1), latLonToVec3(lat2, lon2), 0.5).normalize();
  return {
    lat: Math.asin(m.y) / DEG,
    lon: Math.atan2(-m.z, m.x) / DEG,
  };
}

/** Wraps an angle in radians to (-PI, PI]. */
export function wrapAngle(a: number): number {
  const t = (a + Math.PI) % (2 * Math.PI);
  return (t < 0 ? t + 2 * Math.PI : t) - Math.PI;
}

/**
 * A camera framing that fits all the points: where to look, and how many
 * degrees of globe need to fit on screen.
 */
export function frameFor(points: { lat: number; lon: number }[], minSpanDeg = 16) {
  if (points.length === 0) return { lat: 48, lon: 8, spanDeg: 34 };
  const sum = new Vector3();
  const vs = points.map((p) => latLonToVec3(p.lat, p.lon));
  for (const v of vs) sum.add(v);
  const center = sum.lengthSq() > 1e-9 ? sum.normalize() : vs[0].clone();
  let reach = 0;
  for (const v of vs) reach = Math.max(reach, angleBetween(center, v));
  return {
    lat: Math.asin(center.y) / DEG,
    lon: Math.atan2(-center.z, center.x) / DEG,
    spanDeg: Math.min(120, Math.max(minSpanDeg, (2 * reach) / DEG + 7)),
  };
}

export type LabelSide = "left" | "right" | "top" | "bottom";

/** Puts a city's label on the side facing away from home, so labels fan outward. */
export function labelSideFor(home: { lat: number; lon: number }, city: { lat: number; lon: number }): LabelSide {
  const dLon = (city.lon - home.lon) * Math.cos(city.lat * DEG);
  const dLat = city.lat - home.lat;
  if (Math.abs(dLon) < 2.2) return dLat >= 0 ? "top" : "bottom";
  return dLon > 0 ? "right" : "left";
}
