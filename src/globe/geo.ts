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
