import { motion } from "@/design/tokens";
import { DEG, wrapAngle } from "./geo";

const phys = motion.globe;

export const FOV = 35;
const TAN_HALF_FOV = Math.tan((FOV / 2) * DEG);
const MAX_LAT = 78 * DEG;
const MIN_DIST = 1.42;
const MAX_DIST = 5.4;

interface Pointer {
  x: number;
  y: number;
}

/**
 * Spin, momentum, bounce and zoom for the globe.
 * Plain numbers and no React, so it is cheap to run every frame and easy to test.
 *
 * `lon`/`lat` are the point facing the camera, in radians. `dist` is the
 * camera's distance from the globe's center (the globe has radius 1).
 */
export class GlobeController {
  lon = -40 * DEG;
  lat = 18 * DEG;
  dist = 4.8;

  vLon = 0;
  vLat = 0;
  vDist = 0;
  targetDist = 4.8;

  /** Distance that counts as "normal" zoom; arcs and pins scale against it. */
  refDist = 2.4;
  viewportH = 800;
  reducedMotion = false;
  /** True once the person has zoomed by hand; after that we stop re-framing for them. */
  userZoomed = false;

  private fly: { lon: number; lat: number } | null = null;
  private pointers = new Map<number, Pointer>();
  private lastMove = 0;
  private pinchStart = 0;
  private pinchDist = 0;

  get dragging() {
    return this.pointers.size > 0;
  }

  /** How much to scale arcs and pins so they keep a steady size on screen. */
  get zoomScale() {
    return Math.min(2.6, Math.max(0.6, (this.dist - 1) / (this.refDist - 1)));
  }

  /** Radians of globe surface under one screen pixel, at the center. */
  private radPerPx() {
    return (2 * TAN_HALF_FOV * (this.dist - 1)) / this.viewportH;
  }

  jumpTo(lonDeg: number, latDeg: number, dist?: number) {
    this.lon = lonDeg * DEG;
    this.lat = latDeg * DEG;
    this.vLon = this.vLat = 0;
    this.fly = null;
    if (dist !== undefined) {
      this.dist = this.targetDist = dist;
      this.vDist = 0;
    }
  }

  flyTo(lonDeg: number, latDeg: number, dist?: number) {
    if (this.reducedMotion) {
      this.jumpTo(lonDeg, latDeg, dist);
      return;
    }
    const target = lonDeg * DEG;
    this.fly = { lon: this.lon + wrapAngle(target - this.lon), lat: latDeg * DEG };
    if (dist !== undefined) this.targetDist = dist;
  }

  pointerDown(id: number, x: number, y: number) {
    this.pointers.set(id, { x, y });
    this.fly = null;
    this.vLon = this.vLat = 0;
    this.lastMove = performance.now();
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      this.pinchStart = Math.hypot(a.x - b.x, a.y - b.y);
      this.pinchDist = this.targetDist;
    }
  }

  pointerMove(id: number, x: number, y: number) {
    const p = this.pointers.get(id);
    if (!p) return;
    const dx = x - p.x;
    const dy = y - p.y;
    p.x = x;
    p.y = y;

    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (this.pinchStart > 0 && d > 0) {
        // Let a pinch push a little past the limits; it springs back on release.
        const want = 1 + (this.pinchDist - 1) * (this.pinchStart / d);
        this.userZoomed = true;
        this.targetDist = Math.min(MAX_DIST * 1.12, Math.max(MIN_DIST * 0.94, want));
      }
    }

    // With two fingers each one contributes half the pan.
    const share = 1 / this.pointers.size;
    const k = this.radPerPx() * share;
    const dLon = (-dx * k) / Math.max(0.25, Math.cos(this.lat));
    let dLat = dy * k;
    // Rubber band past the poles.
    if (Math.abs(this.lat + dLat) > MAX_LAT && Math.sign(dLat) === Math.sign(this.lat)) dLat *= 0.3;
    this.lon += dLon;
    this.lat += dLat;

    const now = performance.now();
    const dt = Math.max(1, now - this.lastMove) / 1000;
    this.lastMove = now;
    this.vLon = this.vLon * 0.4 + (dLon / dt) * 0.6;
    this.vLat = this.vLat * 0.4 + (dLat / dt) * 0.6;
  }

  pointerUp(id: number) {
    this.pointers.delete(id);
    if (this.pointers.size > 0) return;
    // A finger that rested before lifting means "stop here", not "fling".
    if (this.reducedMotion || performance.now() - this.lastMove > 90) {
      this.vLon = this.vLat = 0;
    }
    this.targetDist = Math.min(MAX_DIST, Math.max(MIN_DIST, this.targetDist));
  }

  /** Wheel or trackpad zoom. Positive delta zooms out. */
  zoomBy(delta: number) {
    this.userZoomed = true;
    const want = 1 + (this.targetDist - 1) * Math.exp(delta * 0.0016);
    this.targetDist = Math.min(MAX_DIST, Math.max(MIN_DIST, want));
  }

  /** Advances the physics. Returns true while anything is still moving. */
  update(dt: number): boolean {
    let moving = false;
    const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = Math.min(dt, 0.1) / steps;

    for (let i = 0; i < steps; i++) {
      if (!this.dragging) {
        if (this.fly) {
          const c = this.reducedMotion ? 2 * Math.sqrt(phys.flyStiffness) : phys.flyDamping;
          this.vLon += (-phys.flyStiffness * (this.lon - this.fly.lon) - c * this.vLon) * h;
          this.vLat += (-phys.flyStiffness * (this.lat - this.fly.lat) - c * this.vLat) * h;
        } else {
          const decay = Math.exp(-phys.friction * h);
          this.vLon *= decay;
          this.vLat *= decay;
          // Bounce softly off the polar limits.
          const over = Math.abs(this.lat) - MAX_LAT;
          if (over > 0) {
            const edge = Math.sign(this.lat) * MAX_LAT;
            this.vLat += (-phys.edgeStiffness * (this.lat - edge) - phys.edgeDamping * this.vLat) * h;
          }
        }
        this.lon += this.vLon * h;
        this.lat += this.vLat * h;
      }
      this.vDist += (-phys.zoomStiffness * (this.dist - this.targetDist) - phys.zoomDamping * this.vDist) * h;
      this.dist += this.vDist * h;
    }
    this.dist = Math.max(1.2, this.dist);

    if (this.fly) {
      const far = Math.abs(this.lon - this.fly.lon) + Math.abs(this.lat - this.fly.lat);
      const fast = Math.abs(this.vLon) + Math.abs(this.vLat);
      if (far < 2e-4 && fast < 2e-3) {
        this.lon = this.fly.lon;
        this.lat = this.fly.lat;
        this.vLon = this.vLat = 0;
        this.fly = null;
      } else {
        moving = true;
      }
    } else if (!this.dragging) {
      if (Math.abs(this.vLon) + Math.abs(this.vLat) < 4e-4 && Math.abs(this.lat) <= MAX_LAT + 1e-4) {
        this.vLon = this.vLat = 0;
      } else {
        moving = true;
      }
    }

    if (Math.abs(this.dist - this.targetDist) < 2e-4 && Math.abs(this.vDist) < 2e-3) {
      this.dist = this.targetDist;
      this.vDist = 0;
    } else {
      moving = true;
    }

    this.lon = wrapKeep(this.lon, this.fly);
    return moving || this.dragging;
  }
}

/** Keeps longitude from growing without bound, without breaking an active fly-to. */
function wrapKeep(lon: number, fly: { lon: number } | null): number {
  if (fly || Math.abs(lon) < 4 * Math.PI) return lon;
  return wrapAngle(lon);
}

/** Camera distance at which `arc` radians of globe span `px` pixels of a `viewportH`-tall view. */
export function distanceForSpan(arc: number, px: number, viewportH: number): number {
  const d = 1 + (arc * viewportH) / (px * 2 * TAN_HALF_FOV);
  return Math.min(4.2, Math.max(1.55, d));
}
