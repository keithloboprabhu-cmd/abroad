"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, invalidate, useFrame, useThree } from "@react-three/fiber";
import { Group, PerspectiveCamera, Vector3 } from "three";
import type { ThemeName } from "@/design/tokens";
import type { LabelSide } from "@/data/seed";
import { Arcs, type ArcSpec } from "./Arcs";
import { CityLights } from "./CityLights";
import { ClayGlobe, RELIEF } from "./ClayGlobe";
import { FOV, GlobeController, distanceForSpan } from "./controller";
import { DEG, latLonToVec3 } from "./geo";
import { Pins, type PinSpec } from "./Pins";
import "./globe.css";

export interface GlobeLabel {
  id: string;
  name: string;
  lat: number;
  lon: number;
  kind: "home" | "city";
  side: LabelSide;
  selected: boolean;
  /** The city wears a sticker, which is bigger than a pin, so the label sits further out. */
  sticker: boolean;
  /** Shown next to the name while the trip is selected, e.g. "Planned". */
  statusLabel?: string;
}

/** Screen space covered by other UI, in px. The globe centers in what is left. */
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface Overview {
  lat: number;
  lon: number;
  /** How many degrees of globe should fit across the free space. */
  spanDeg: number;
}

interface Props {
  theme: ThemeName;
  arcs: ArcSpec[];
  pins: PinSpec[];
  labels: GlobeLabel[];
  insets: Insets;
  overview: Overview;
  /** Change `key` to fly to a new point. */
  focus: { lat: number; lon: number; key: number } | null;
  reducedMotion: boolean;
  onSelect: (id: string) => void;
  onReady?: () => void;
}

function Scene({
  controller,
  theme,
  arcs,
  pins,
  labels,
  labelEls,
  insets,
  overview,
  reducedMotion,
  onReady,
}: Omit<Props, "focus" | "onSelect"> & {
  controller: GlobeController;
  labelEls: React.RefObject<Map<string, HTMLElement>>;
}) {
  const tilt = useRef<Group>(null);
  const spin = useRef<Group>(null);
  const nightRef = useRef({ value: theme === "night" ? 1 : 0 });
  const { camera, size } = useThree();

  const anchors = useMemo(
    () => labels.map((l) => ({ id: l.id, local: latLonToVec3(l.lat, l.lon, 1 + RELIEF + 0.004) })),
    [labels],
  );

  // Center the view in the free space and pick a zoom that frames the trips.
  const homeDist = useMemo(() => {
    const freeW = Math.max(120, size.width - insets.left - insets.right);
    const freeH = Math.max(120, size.height - insets.top - insets.bottom);
    return distanceForSpan(overview.spanDeg * DEG, Math.min(freeW, freeH), size.height);
  }, [size.width, size.height, insets, overview.spanDeg]);

  useEffect(() => {
    const cam = camera as PerspectiveCamera;
    const cx = (insets.left + (size.width - insets.right)) / 2;
    const cy = (insets.top + (size.height - insets.bottom)) / 2;
    cam.setViewOffset(size.width, size.height, size.width / 2 - cx, size.height / 2 - cy, size.width, size.height);
    cam.updateProjectionMatrix();
    controller.viewportH = size.height;
    controller.refDist = homeDist;
    // Re-frame on resize or rotation, unless the person has set their own zoom.
    if (!controller.userZoomed && controller.targetDist < 4.5) controller.targetDist = homeDist;
    invalidate();
  }, [camera, size.width, size.height, insets, controller, homeDist]);

  const world = useMemo(() => new Vector3(), []);
  const toCamera = useMemo(() => new Vector3(), []);

  useFrame((state, delta) => {
    const moving = controller.update(delta);
    if (!tilt.current || !spin.current) return;
    tilt.current.rotation.x = controller.lat;
    spin.current.rotation.y = -Math.PI / 2 - controller.lon;
    state.camera.position.set(0, 0, controller.dist);
    state.camera.updateMatrixWorld();
    tilt.current.updateMatrixWorld(true);

    // Pin the DOM labels to their cities.
    const els = labelEls.current;
    for (const a of anchors) {
      const el = els.get(a.id);
      if (!el) continue;
      world.copy(a.local).applyMatrix4(spin.current.matrixWorld);
      toCamera.copy(state.camera.position).sub(world).normalize();
      const facing = world.clone().normalize().dot(toCamera);
      world.project(state.camera);
      const x = (world.x * 0.5 + 0.5) * state.size.width;
      const y = (-world.y * 0.5 + 0.5) * state.size.height;
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      const visible = facing > 0.12;
      el.style.opacity = visible ? "1" : "0";
      el.style.pointerEvents = visible ? "auto" : "none";
    }

    if (moving) state.invalidate();
  });

  return (
    <group ref={tilt}>
      <group ref={spin}>
        <Suspense fallback={null}>
          <ClayGlobe theme={theme} nightRef={nightRef} controller={controller} reducedMotion={reducedMotion} />
          <CityLights nightRef={nightRef} controller={controller} />
          <Arcs arcs={arcs} theme={theme} controller={controller} reducedMotion={reducedMotion} />
          <Pins pins={pins} controller={controller} reducedMotion={reducedMotion} />
          <Intro controller={controller} overview={overview} homeDist={homeDist} onReady={onReady} />
        </Suspense>
      </group>
    </group>
  );
}

/** Runs once the globe texture has loaded: sweep in from space to the trips. */
function Intro({
  controller,
  overview,
  homeDist,
  onReady,
}: {
  controller: GlobeController;
  overview: Overview;
  homeDist: number;
  onReady?: () => void;
}) {
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    controller.flyTo(overview.lon, overview.lat, homeDist);
    invalidate();
    onReady?.();
  }, [controller, overview, homeDist, onReady]);
  return null;
}

/** Shows frame time while the globe is moving. Add ?perf=1 to the URL. */
function PerfMeter({ target }: { target: React.RefObject<HTMLDivElement | null> }) {
  const samples = useRef<number[]>([]);
  useFrame((_, delta) => {
    const s = samples.current;
    // The globe only renders while something moves, so a long gap is idle time, not a slow frame.
    if (delta > 0.1) return;
    s.push(delta * 1000);
    if (s.length > 90) s.shift();
    if (!target.current || s.length < 5) return;
    const avg = s.reduce((a, b) => a + b, 0) / s.length;
    const worst = Math.max(...s);
    target.current.textContent = `${(1000 / avg).toFixed(0)} fps  avg ${avg.toFixed(1)} ms  worst ${worst.toFixed(1)} ms`;
  });
  return null;
}

export default function GlobeCanvas(props: Props) {
  const { focus, onSelect, labels, reducedMotion } = props;
  const [controller] = useState(() => new GlobeController());
  const labelEls = useRef(new Map<string, HTMLElement>());
  const wrap = useRef<HTMLDivElement>(null);
  const perf = useRef<HTMLDivElement>(null);
  const [showPerf, setShowPerf] = useState(false);

  useEffect(() => {
    controller.reducedMotion = reducedMotion;
  }, [controller, reducedMotion]);

  useEffect(() => {
    const id = window.setTimeout(() => setShowPerf(new URLSearchParams(location.search).has("perf")), 0);
    return () => window.clearTimeout(id);
  }, []);

  const focusKey = focus?.key;
  useEffect(() => {
    if (!focus) return;
    controller.flyTo(focus.lon, focus.lat);
    invalidate();
    // Only a new key means "fly"; the object identity changes every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [controller, focusKey]);

  // Wheel needs a non-passive listener so the page does not scroll or zoom.
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      controller.zoomBy(e.deltaY * (e.ctrlKey ? 4 : 1));
      invalidate();
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [controller]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = 6;
    const lon = controller.lon / DEG;
    const lat = controller.lat / DEG;
    if (e.key === "ArrowLeft") controller.flyTo(lon - step, lat);
    else if (e.key === "ArrowRight") controller.flyTo(lon + step, lat);
    else if (e.key === "ArrowUp") controller.flyTo(lon, Math.min(78, lat + step));
    else if (e.key === "ArrowDown") controller.flyTo(lon, Math.max(-78, lat - step));
    else if (e.key === "+" || e.key === "=") controller.zoomBy(-220);
    else if (e.key === "-") controller.zoomBy(220);
    else return;
    e.preventDefault();
    invalidate();
  };

  return (
    <div
      ref={wrap}
      className="globe"
      tabIndex={0}
      role="application"
      aria-label="Globe. Drag or use arrow keys to spin, pinch or use plus and minus to zoom."
      onKeyDown={onKeyDown}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest("button")) return;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Capture is a nicety (keeps the drag alive off-canvas); the drag works without it.
        }
        controller.pointerDown(e.pointerId, e.clientX, e.clientY);
        invalidate();
      }}
      onPointerMove={(e) => {
        controller.pointerMove(e.pointerId, e.clientX, e.clientY);
        if (controller.dragging) invalidate();
      }}
      onPointerUp={(e) => {
        controller.pointerUp(e.pointerId);
        invalidate();
      }}
      onPointerCancel={(e) => {
        controller.pointerUp(e.pointerId);
        invalidate();
      }}
    >
      <Canvas
        frameloop="demand"
        dpr={[1, 2]}
        camera={{ fov: FOV, near: 0.05, far: 30, position: [0, 0, controller.dist] }}
        gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      >
        <Scene {...props} controller={controller} labelEls={labelEls} />
        {showPerf && <PerfMeter target={perf} />}
      </Canvas>

      <div className="globe-labels">
        {labels.map((l) => (
          <div
            key={l.id}
            className="globe-anchor"
            ref={(el) => {
              if (el) labelEls.current.set(l.id, el);
              else labelEls.current.delete(l.id);
            }}
          >
            <button
              type="button"
              className="globe-label"
              data-side={l.side}
              data-kind={l.kind}
              data-sticker={l.sticker || undefined}
              aria-pressed={l.kind === "city" ? l.selected : undefined}
              onClick={() => onSelect(l.id)}
            >
              {l.kind === "home" && (
                <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
                  <path d="M1.5 6 6 1.8 10.5 6v4.2a.6.6 0 0 1-.6.6H7.4V7.6H4.6v3.2H2.1a.6.6 0 0 1-.6-.6Z" fill="currentColor" />
                </svg>
              )}
              {l.name}
              {l.kind === "home" && <span className="sr-only"> (home)</span>}
              {l.selected && l.statusLabel && <span className="globe-label-status">{l.statusLabel}</span>}
            </button>
          </div>
        ))}
      </div>

      {showPerf && <div ref={perf} className="globe-perf" />}
    </div>
  );
}
