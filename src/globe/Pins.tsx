"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  CanvasTexture,
  CircleGeometry,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  MeshBasicMaterial,
  PlaneGeometry,
  ShaderMaterial,
  Quaternion,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
} from "three";
import { accent, airmail, arc, type AccentName } from "@/design/tokens";
import { RELIEF } from "./ClayGlobe";
import type { GlobeController } from "./controller";
import { latLonToVec3 } from "./geo";
import { makeMatte, vec3FromHex } from "./materials";
import { drawSticker } from "./stickerArt";
import type { TripStatus } from "@/lib/model";

export interface PinSpec {
  id: string;
  lat: number;
  lon: number;
  accent: AccentName;
  /** "candidate" is a city you could pick but have not: a small grey dot. */
  kind: "home" | "city" | "candidate";
  /** Done cities wear their sticker instead of a pin. */
  sticker: boolean;
  selected: boolean;
  /** Price glow, 0 to 1: the cheaper the city is for the chosen window, the brighter. */
  glow?: number;
  /** A trip's state colors its pin: grey idea, blue planned, red booked, gold done. */
  status?: TripStatus;
  /** A backdrop dot: tiny and faint, there for a sense of place, never to compete. */
  quiet?: boolean;
  /** Only friends are here: a small lilac dot, the same as the dot by their names. */
  friend?: boolean;
}

/** Pin colors by trip state, matching the lines and the board. */
const STATUS_COLOR: Record<TripStatus, string> = { idea: "#56617D", planned: arc.day.line, booked: arc.day.booked, done: accent.sunflower };

const bead = new SphereGeometry(1, 24, 16);
const collar = new CircleGeometry(1, 32);
const stickerPlane = new PlaneGeometry(2, 2);
const UP = new Vector3(0, 1, 0);

/** A soft sunflower halo under a pin. Brighter and wider means cheaper. */
function makeGlow(): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uColor: { value: vec3FromHex(accent.sunflower) }, uStrength: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform vec3 uColor;
      uniform float uStrength;
      varying vec2 vUv;
      void main() {
        float d = length(vUv - 0.5) * 2.0;
        float a = (1.0 - smoothstep(0.35, 1.0, d)) * uStrength;
        if (a < 0.01) discard;
        gl_FragColor = vec4(uColor, a);
      }`,
  });
}

/** Position and orientation for something lying flat on the globe, north up. */
function surfaceFrame(lat: number, lon: number, height: number) {
  const normal = latLonToVec3(lat, lon);
  const east = new Vector3().crossVectors(UP, normal).normalize();
  const north = new Vector3().crossVectors(normal, east);
  const quaternion = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(east, north, normal));
  return { position: normal.clone().multiplyScalar(1 + RELIEF + height), quaternion };
}

/** Tiny spring used for selection and sticker bounces. */
class Spring {
  v = 0;
  constructor(
    public x: number,
    public target: number,
    private k: number,
    private c: number,
  ) {}
  step(dt: number): boolean {
    const h = Math.min(dt, 1 / 30);
    this.v += (-this.k * (this.x - this.target) - this.c * this.v) * h;
    this.x += this.v * h;
    if (Math.abs(this.x - this.target) < 1e-3 && Math.abs(this.v) < 1e-2) {
      this.x = this.target;
      this.v = 0;
      return false;
    }
    return true;
  }
}

function Bead({ spec, controller, reducedMotion }: { spec: PinSpec; controller: GlobeController; reducedMotion: boolean }) {
  const group = useRef<Group>(null);
  const frame = useMemo(() => surfaceFrame(spec.lat, spec.lon, 0.0012), [spec.lat, spec.lon]);
  const candidate = spec.kind === "candidate";
  const quiet = Boolean(spec.quiet);
  const material = useMemo(
    () =>
      quiet
        ? makeMatte({ color: "#9AA5BC", alpha: 0.45 })
        : makeMatte({ color: spec.friend ? accent.lilac : candidate ? arc.day.idea : spec.status ? STATUS_COLOR[spec.status] : accent[spec.accent] }),
    [spec.accent, spec.status, spec.friend, candidate, quiet],
  );
  const collarMaterial = useMemo(() => makeMatte({ color: airmail.white }), []);
  const glowMaterial = useMemo(() => makeGlow(), []);
  useEffect(
    () => () => {
      material.dispose();
      collarMaterial.dispose();
      glowMaterial.dispose();
    },
    [material, collarMaterial, glowMaterial],
  );

  const spring = useRef(new Spring(1, 1, 320, 15));
  const glow = useRef(new Spring(0, 0, 90, 16));
  const size = quiet ? 0.0026 : candidate ? 0.0046 : 0.0066;

  useFrame((state, delta) => {
    const s = spring.current;
    s.target = spec.selected ? 1.32 : 1;
    if (reducedMotion) s.x = s.target;
    else if (s.step(delta)) state.invalidate();
    group.current?.scale.setScalar(size * controller.zoomScale * s.x);

    const g = glow.current;
    g.target = spec.glow ?? 0;
    if (reducedMotion) g.x = g.target;
    else if (g.step(delta)) state.invalidate();
    glowMaterial.uniforms.uStrength.value = Math.max(0, g.x) * 0.9;
  });

  // Sized in world units so cheap cities read as bigger halos whatever the pin size.
  const glowScale = (0.012 + 0.03 * (spec.glow ?? 0)) / size;

  return (
    <group ref={group} position={frame.position} quaternion={frame.quaternion}>
      <mesh geometry={stickerPlane} material={glowMaterial} scale={glowScale} position={[0, 0, -0.05]} renderOrder={1} />
      {!quiet && <mesh geometry={collar} material={collarMaterial} scale={1.55} />}
      <mesh geometry={bead} material={material} position={[0, 0, 0.42]} />
    </group>
  );
}

function Sticker({ spec, controller, reducedMotion }: { spec: PinSpec; controller: GlobeController; reducedMotion: boolean }) {
  const group = useRef<Group>(null);
  const frame = useMemo(() => {
    const f = surfaceFrame(spec.lat, spec.lon, 0.0022);
    // Stickers never go on perfectly straight.
    f.quaternion.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -0.16));
    return f;
  }, [spec.lat, spec.lon]);

  const material = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 384;
    drawSticker(canvas.getContext("2d")!, 384, spec.id, spec.accent);
    const map = new CanvasTexture(canvas);
    map.colorSpace = SRGBColorSpace;
    map.minFilter = LinearMipmapLinearFilter;
    map.magFilter = LinearFilter;
    map.anisotropy = 4;
    return new MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false });
  }, [spec.id, spec.accent]);
  useEffect(
    () => () => {
      material.map?.dispose();
      material.dispose();
    },
    [material],
  );

  // The slap: lands big, squashes, settles.
  const slap = useRef(new Spring(reducedMotion ? 1 : 2.1, 1, 300, 13));
  const select = useRef(new Spring(1, 1, 320, 15));

  useFrame((state, delta) => {
    const a = slap.current;
    const b = select.current;
    b.target = spec.selected ? 1.25 : 1;
    let moving = false;
    if (reducedMotion) {
      a.x = 1;
      b.x = b.target;
    } else {
      moving = a.step(delta) || moving;
      moving = b.step(delta) || moving;
    }
    if (moving) state.invalidate();
    const base = 0.027 * controller.zoomScale * b.x;
    const squash = Math.max(0.6, 2 - a.x);
    group.current?.scale.set(base * a.x, base * squash, base);
    material.opacity = Math.min(1, Math.max(0, (2.2 - a.x) / 0.6));
  });

  return (
    <group ref={group} position={frame.position} quaternion={frame.quaternion}>
      <mesh geometry={stickerPlane} material={material} renderOrder={3} />
    </group>
  );
}

export function Pins({
  pins,
  controller,
  reducedMotion,
}: {
  pins: PinSpec[];
  controller: GlobeController;
  reducedMotion: boolean;
}) {
  return (
    <>
      {pins.map((p) =>
        // Home base is drawn as a house in the label layer, so it gets no pin here.
        p.kind === "home" ? null : p.sticker ? (
          <Sticker key={`${p.id}-sticker`} spec={p} controller={controller} reducedMotion={reducedMotion} />
        ) : (
          <Bead key={p.id} spec={p} controller={controller} reducedMotion={reducedMotion} />
        ),
      )}
    </>
  );
}
