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

const SURFACE = 1 + RELIEF + 0.003;

/** Tube radius per state, in globe radii at normal zoom. */
const RADIUS: Record<TripStatus, number> = {
  idea: 0.0024,
  planned: 0.0029,
  booked: 0.0042,
  done: 0.0015,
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
  order,
  theme,
  controller,
  reducedMotion,
}: {
  spec: ArcSpec;
  order: number;
  theme: ThemeName;
  controller: GlobeController;
  reducedMotion: boolean;
}) {
  const { from, to, status } = spec;

  const built = useMemo(() => {
    const a = latLonToVec3(from.lat, from.lon);
    const b = latLonToVec3(to.lat, to.lon);
    const angle = angleBetween(a, b);
    const lift = Math.min(0.42, Math.max(0.018, angle * 0.16));
    const radius = RADIUS[status];

    const curve = new RibbonCurve(a, b, lift);
    const ground = new RibbonCurve(a, b, 0);
    const segments = Math.max(24, Math.round(angle * 180));
    const geometry = new TubeGeometry(curve, segments, radius, 8, false);
    const shadowGeometry = new TubeGeometry(ground, segments, radius * 0.8, 5, false);

    const material = makeMatte({
      color: airmail.blue,
      colorB: airmail.blue,
      colorC: airmail.white,
      mode: RIBBON_MODE[status],
      baseRadius: radius,
      length: curve.getLength(),
      alpha: status === "done" ? 0.6 : 1,
    });
    const shadowMaterial = makeMatte({
      color: arcTokens.day.shadow,
      mode: RIBBON_MODE.planned,
      baseRadius: radius * 0.8,
      alpha: 0.14,
    });
    return { geometry, shadowGeometry, material, shadowMaterial };
  }, [from.lat, from.lon, to.lat, to.lon, status]);

  useEffect(
    () => () => {
      built.geometry.dispose();
      built.shadowGeometry.dispose();
      built.material.dispose();
      built.shadowMaterial.dispose();
    },
    [built],
  );

  // Colors follow the theme without redrawing the arc.
  useEffect(() => {
    const u = built.material.uniforms;
    const t = arcTokens[theme];
    if (status === "booked") {
      u.uColorA.value = vec3FromHex(airmail.red);
      u.uColorB.value = vec3FromHex(theme === "night" ? t.line : airmail.blue);
    } else {
      u.uColorA.value = vec3FromHex(status === "done" ? t.done : t.line);
    }
    built.shadowMaterial.uniforms.uColorA.value = vec3FromHex(t.shadow);
    built.shadowMaterial.uniforms.uAlpha.value = theme === "night" ? 0.3 : 0.14;
  }, [built, theme, status]);

  // Draw-on: the ribbon grows from home toward the city.
  const anim = useRef({ built: null as unknown, wait: 0, progress: 0 });
  useFrame((state, delta) => {
    const a = anim.current;
    if (a.built !== built) {
      a.built = built;
      a.wait = reducedMotion ? 0 : 0.25 + order * 0.11;
      a.progress = reducedMotion ? 1 : 0;
    }
    if (a.progress < 1) {
      if (a.wait > 0) a.wait -= delta;
      else a.progress = Math.min(1, a.progress + delta / 0.65);
      state.invalidate();
    }
    const eased = 1 - Math.pow(1 - a.progress, 3);
    const scale = controller.zoomScale * (spec.selected ? 1.3 : 1);
    const u = built.material.uniforms;
    u.uProgress.value = eased;
    u.uThick.value = scale;
    u.uDash.value = 0.0125 * controller.zoomScale;
    const su = built.shadowMaterial.uniforms;
    su.uProgress.value = eased;
    su.uThick.value = scale;
  });

  return (
    <>
      <mesh geometry={built.shadowGeometry} material={built.shadowMaterial} renderOrder={1} />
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
  return (
    <>
      {arcs.map((spec, i) => (
        <Arc
          key={spec.id}
          spec={spec}
          order={i}
          theme={theme}
          controller={controller}
          reducedMotion={reducedMotion}
        />
      ))}
    </>
  );
}
