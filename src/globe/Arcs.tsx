"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Curve, TubeGeometry, Vector3 } from "three";
import { airmail, arc as arcTokens, type ThemeName } from "@/design/tokens";
import type { TripStatus } from "@/data/seed";
import { RELIEF } from "./ClayGlobe";
import type { GlobeController } from "./controller";
import { angleBetween, latLonToVec3, slerpUnit } from "./geo";
import { RIBBON_MODE, makeMatte, vec3FromHex } from "./materials";

export interface ArcSpec {
  id: string;
  from: { lat: number; lon: number };
  to: { lat: number; lon: number };
  status: TripStatus;
  selected: boolean;
}

type DrawnStatus = Exclude<TripStatus, "done">;

const SURFACE = 1 + RELIEF + 0.003;

/**
 * Tube radius per state, in globe radii at normal zoom. The more committed
 * the trip, the heavier the line: pencil dots, an inked line, a full ribbon.
 * Done trips have no arc at all; the sticker on the city says it.
 */
const RADIUS: Record<DrawnStatus, number> = {
  idea: 0.0017,
  planned: 0.0026,
  booked: 0.0044,
};

/** A great-circle path that lifts off the surface in the middle. */
class RibbonCurve extends Curve<Vector3> {
  constructor(
    private a: Vector3,
    private b: Vector3,
    private lift: number,
  ) {
    super();
  }
  override getPoint(t: number, target = new Vector3()): Vector3 {
    slerpUnit(this.a, this.b, t, target);
    return target.multiplyScalar(SURFACE + this.lift * Math.sin(Math.PI * t));
  }
}

function Arc({
  spec,
  status,
  order,
  theme,
  dimmed,
  controller,
  reducedMotion,
}: {
  spec: ArcSpec;
  status: DrawnStatus;
  order: number;
  theme: ThemeName;
  /** Another trip is in focus, so this one steps back. */
  dimmed: boolean;
  controller: GlobeController;
  reducedMotion: boolean;
}) {
  const { from, to } = spec;

  const built = useMemo(() => {
    const a = latLonToVec3(from.lat, from.lon);
    const b = latLonToVec3(to.lat, to.lon);
    const angle = angleBetween(a, b);
    const lift = Math.min(0.42, Math.max(0.018, angle * 0.16));
    const radius = RADIUS[status];

    const curve = new RibbonCurve(a, b, lift);
    const segments = Math.max(24, Math.round(angle * 180));
    const geometry = new TubeGeometry(curve, segments, radius, 8, false);
    const material = makeMatte({
      color: airmail.blue,
      colorB: airmail.blue,
      colorC: airmail.white,
      mode: RIBBON_MODE[status],
      baseRadius: radius,
      length: curve.getLength(),
    });

    // Only committed trips cast a shadow; ideas stay light on the page.
    const shadow =
      status === "idea"
        ? null
        : {
            geometry: new TubeGeometry(new RibbonCurve(a, b, 0), segments, radius * 0.8, 5, false),
            material: makeMatte({
              color: arcTokens.day.shadow,
              mode: RIBBON_MODE.planned,
              baseRadius: radius * 0.8,
              alpha: 0.14,
            }),
          };
    return { geometry, material, shadow };
  }, [from.lat, from.lon, to.lat, to.lon, status]);

  useEffect(
    () => () => {
      built.geometry.dispose();
      built.material.dispose();
      built.shadow?.geometry.dispose();
      built.shadow?.material.dispose();
    },
    [built],
  );

  // Colors follow the theme without redrawing the arc.
  useEffect(() => {
    const u = built.material.uniforms;
    const t = arcTokens[theme];
    if (status === "booked") {
      u.uColorA.value = vec3FromHex(airmail.red);
      u.uColorB.value = vec3FromHex(t.line);
    } else {
      u.uColorA.value = vec3FromHex(status === "idea" ? t.idea : t.line);
    }
    u.uFade.value = vec3FromHex(t.fade);
    if (built.shadow) {
      built.shadow.material.uniforms.uColorA.value = vec3FromHex(t.shadow);
      built.shadow.material.uniforms.uAlpha.value = theme === "night" ? 0.3 : 0.14;
    }
  }, [built, theme, status]);

  // Draw-on: the ribbon grows from home toward the city.
  const anim = useRef({ built: null as unknown, wait: 0, progress: 0, dim: 0 });
  useFrame((state, delta) => {
    const a = anim.current;
    if (a.built !== built) {
      a.built = built;
      a.wait = reducedMotion ? 0 : 0.25 + order * 0.11;
      a.progress = reducedMotion ? 1 : 0;
    }
    let moving = false;
    if (a.progress < 1) {
      if (a.wait > 0) a.wait -= delta;
      else a.progress = Math.min(1, a.progress + delta / 0.65);
      moving = true;
    }
    const dimTarget = dimmed ? 0.62 : 0;
    if (a.dim !== dimTarget) {
      a.dim = reducedMotion ? dimTarget : a.dim + (dimTarget - a.dim) * Math.min(1, delta * 10);
      if (Math.abs(a.dim - dimTarget) < 0.01) a.dim = dimTarget;
      moving = true;
    }
    if (moving) state.invalidate();

    const eased = 1 - Math.pow(1 - a.progress, 3);
    const scale = controller.zoomScale * (spec.selected ? 1.35 : 1);
    const u = built.material.uniforms;
    u.uProgress.value = eased;
    u.uThick.value = scale;
    u.uDash.value = (status === "idea" ? 0.0092 : 0.0125) * controller.zoomScale;
    u.uDim.value = a.dim;
    if (built.shadow) {
      const su = built.shadow.material.uniforms;
      su.uProgress.value = eased;
      su.uThick.value = scale;
      su.uDim.value = a.dim;
    }
  });

  return (
    <>
      {built.shadow && <mesh geometry={built.shadow.geometry} material={built.shadow.material} renderOrder={1} />}
      <mesh geometry={built.geometry} material={built.material} renderOrder={2} />
    </>
  );
}

export function Arcs({
  arcs,
  theme,
  controller,
  reducedMotion,
}: {
  arcs: ArcSpec[];
  theme: ThemeName;
  controller: GlobeController;
  reducedMotion: boolean;
}) {
  const anySelected = arcs.some((a) => a.selected);
  return (
    <>
      {arcs.map((spec, i) =>
        spec.status === "done" ? null : (
          <Arc
            key={spec.id}
            spec={spec}
            status={spec.status}
            order={i}
            theme={theme}
            dimmed={anySelected && !spec.selected}
            controller={controller}
            reducedMotion={reducedMotion}
          />
        ),
      )}
    </>
  );
}
