"use client";

import { Component, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Canvas, invalidate, useFrame, useThree } from "@react-three/fiber";
import { Group, PerspectiveCamera, Vector3 } from "three";
import type { ThemeName } from "@/design/tokens";
import { Arcs, type ArcSpec } from "./Arcs";
import { CityLights } from "./CityLights";
import { ClayGlobe, RELIEF } from "./ClayGlobe";
import { FOV, GlobeController, distanceForSpan } from "./controller";
import { DEG, latLonToVec3, type LabelSide } from "./geo";
import { Pins, type PinSpec } from "./Pins";
import "./globe.css";

export interface GlobeLabel {
  id: string;
  name: string;
  lat: number;
  lon: number;
  /** "candidate" cities are quiet and give way to everything else. */
  kind: "home" | "city" | "candidate";
  /** Friends who are in this city right now. Their names sit under the city's name. */
  friends?: string[];
  /** Preferred side for the name; it moves if that side is taken. */
  side: LabelSide;
  selected: boolean;
  /** The city wears a sticker, which is bigger than a pin, so the label sits further out. */
  sticker?: boolean;
  /** Shown next to the name while selected, e.g. "Planned". */
  statusLabel?: string;
  /** Wishlist rank, shown as a numbered badge. */
  rank?: number;
  /** A price to show beside the name, e.g. "€43". */
  price?: string;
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

interface LabelEl {
  anchor: HTMLElement;
  chip: HTMLElement;
  w: number;
  h: number;
  side: string;
  hidden: boolean;
}

const SIDES: LabelSide[] = ["right", "left", "bottom", "top"];
const PRIORITY = { home: 0, city: 1, candidate: 3 } as const;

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
  labelEls: React.RefObject<Map<string, LabelEl>>;
}) {
  const tilt = useRef<Group>(null);
  const spin = useRef<Group>(null);
  const nightRef = useRef({ value: theme === "night" ? 1 : 0 });
  const introDone = useRef(false);
  const { camera, size } = useThree();

  // Labels in the order they claim space: home, selected, wishlist rank, then the rest.
  const anchors = useMemo(
    () =>
      labels
        .map((l) => ({
          id: l.id,
          local: latLonToVec3(l.lat, l.lon, 1 + RELIEF + 0.004),
          side: l.side,
          offset: l.sticker ? 36 : l.kind === "home" ? 22 : l.kind === "candidate" ? 9 : 14,
          // A city with friends in it outranks an ordinary candidate, so its name stays visible.
          order: l.selected
            ? 0.5
            : l.kind === "candidate"
              ? l.friends?.length
                ? 2
                : 3
              : PRIORITY[l.kind] + (l.rank ? l.rank / 100 : 0.5),
        }))
        .sort((a, b) => a.order - b.order),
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
    if (!controller.userZoomed && introDone.current) controller.targetDist = homeDist;
    invalidate();
  }, [camera, size.width, size.height, insets, controller, homeDist]);

  // When what we are framing changes (new home, longer wishlist), glide to it.
  useEffect(() => {
    if (!introDone.current) return;
    controller.flyTo(overview.lon, overview.lat, controller.userZoomed ? undefined : homeDist);
    invalidate();
    // homeDist is read fresh; only a new framing should trigger a flight.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [controller, overview.lat, overview.lon, overview.spanDeg]);

  const world = useMemo(() => new Vector3(), []);
  const toCamera = useMemo(() => new Vector3(), []);
  const placed = useRef<number[]>([]);

  useFrame((state, delta) => {
    const moving = controller.update(delta);
    if (!tilt.current || !spin.current) return;
    tilt.current.rotation.x = controller.lat;
    spin.current.rotation.y = -Math.PI / 2 - controller.lon;
    state.camera.position.set(0, 0, controller.dist);
    state.camera.updateMatrixWorld();
    tilt.current.updateMatrixWorld(true);

    // Pin the DOM labels to their cities, and keep names from piling up:
    // each name tries its preferred side, then the others, then hides (the
    // dot stays tappable, and zooming in makes room).
    const els = labelEls.current;
    const boxes = placed.current;
    boxes.length = 0;
    for (const a of anchors) {
      const el = els.get(a.id);
      if (!el) continue;
      world.copy(a.local).applyMatrix4(spin.current.matrixWorld);
      toCamera.copy(state.camera.position).sub(world).normalize();
      const facing = world.clone().normalize().dot(toCamera);
      world.project(state.camera);
      const x = (world.x * 0.5 + 0.5) * state.size.width;
      const y = (-world.y * 0.5 + 0.5) * state.size.height;
      const onScreen = facing > 0.12 && x > -40 && y > -40 && x < state.size.width + 40 && y < state.size.height + 40;

      el.anchor.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      el.anchor.style.opacity = onScreen ? "1" : "0";
      el.anchor.style.pointerEvents = onScreen ? "auto" : "none";
      if (!onScreen) continue;

      let side = "";
      const start = SIDES.indexOf(a.side);
      for (let i = 0; i < SIDES.length && !side; i++) {
        const s = SIDES[(start + i) % SIDES.length];
        const x0 = s === "right" ? x + a.offset : s === "left" ? x - a.offset - el.w : x - el.w / 2;
        const y0 = s === "bottom" ? y + a.offset : s === "top" ? y - a.offset - el.h : y - el.h / 2;
        let clear = true;
        for (let b = 0; b < boxes.length; b += 4) {
          if (x0 < boxes[b + 2] + 4 && x0 + el.w > boxes[b] - 4 && y0 < boxes[b + 3] + 3 && y0 + el.h > boxes[b + 1] - 3) {
            clear = false;
            break;
          }
        }
        if (clear) {
          side = s;
          boxes.push(x0, y0, x0 + el.w, y0 + el.h);
        }
      }
      const hidden = side === "";
      if (hidden !== el.hidden) {
        el.hidden = hidden;
        el.chip.dataset.hidden = hidden ? "true" : "false";
      }
      if (side && side !== el.side) {
        el.side = side;
        el.chip.dataset.side = side;
      }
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
          <Intro
            controller={controller}
            overview={overview}
            homeDist={homeDist}
            onStart={() => {
              introDone.current = true;
            }}
            onReady={onReady}
          />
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
  onStart,
  onReady,
}: {
  controller: GlobeController;
  overview: Overview;
  homeDist: number;
  onStart: () => void;
  onReady?: () => void;
}) {
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    controller.flyTo(overview.lon, overview.lat, homeDist);
    onStart();
    invalidate();
    onReady?.();
  }, [controller, overview, homeDist, onStart, onReady]);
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

/**
 * If WebGL is missing or the graphics context dies, drop the globe rather
 * than the whole screen. City buttons, the board and the forms keep working.
 */
class GlobeBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.warn("Globe could not render:", error);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export default function GlobeCanvas(props: Props) {
  const { focus, onSelect, labels, reducedMotion } = props;
  const [controller] = useState(() => new GlobeController());
  const labelEls = useRef(new Map<string, LabelEl>());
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

  // Name sizes feed the declutter pass, so re-measure when names change or fonts arrive.
  useEffect(() => {
    const measure = () => {
      for (const el of labelEls.current.values()) {
        el.w = el.chip.offsetWidth;
        el.h = el.chip.offsetHeight;
      }
      invalidate();
    };
    measure();
    void document.fonts?.ready.then(measure);
  }, [labels]);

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
    if (e.target !== e.currentTarget) return;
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
      <GlobeBoundary>
      <Canvas
        frameloop="demand"
        dpr={[1, 2]}
        camera={{ fov: FOV, near: 0.05, far: 30, position: [0, 0, controller.dist] }}
        gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      >
        <Scene {...props} controller={controller} labelEls={labelEls} />
        {showPerf && <PerfMeter target={perf} />}
      </Canvas>
      </GlobeBoundary>

      <div className="globe-labels">
        {labels.map((l) => (
          <button
            key={l.id}
            type="button"
            className="globe-anchor"
            data-kind={l.kind}
            aria-pressed={l.kind === "home" ? undefined : l.selected}
            aria-label={[
              l.name,
              l.price,
              l.kind === "home" ? "home" : "",
              l.rank ? `number ${l.rank} on your wishlist` : "",
              l.statusLabel,
              l.friends?.length ? `${l.friends.join(", ")} ${l.friends.length === 1 ? "is" : "are"} here` : "",
            ]
              .filter(Boolean)
              .join(", ")}
            onClick={() => onSelect(l.id)}
            ref={(el) => {
              if (!el) {
                labelEls.current.delete(l.id);
                return;
              }
              const chip = el.firstElementChild as HTMLElement;
              const prev = labelEls.current.get(l.id);
              labelEls.current.set(l.id, {
                anchor: el,
                chip,
                w: prev?.w ?? chip.offsetWidth,
                h: prev?.h ?? chip.offsetHeight,
                side: chip.dataset.side ?? l.side,
                hidden: chip.dataset.hidden === "true",
              });
            }}
          >
            <span
              className="globe-label"
              data-side={l.side}
              data-kind={l.kind}
              data-selected={l.selected || undefined}
              data-sticker={l.sticker || undefined}
              data-friends={l.friends?.length ? true : undefined}
            >
              <span className="globe-label-row">
                {l.rank !== undefined && <span className="globe-label-rank">{l.rank}</span>}
                {l.name}
                {l.price && <span className="globe-label-price">{l.price}</span>}
                {l.selected && l.statusLabel && <span className="globe-label-status">{l.statusLabel}</span>}
              </span>
              {l.friends && l.friends.length > 0 && (
                <span className="globe-label-friends">
                  {l.friends.length <= 2 ? l.friends.join(", ") : `${l.friends[0]}, ${l.friends[1]} +${l.friends.length - 2}`}
                </span>
              )}
            </span>
            {/* Home base is a house on the map, not a pin. */}
            {l.kind === "home" && (
              <svg className="globe-home" viewBox="0 0 28 28" aria-hidden="true">
                <path d="M4 13.2 14 4l10 9.2V22a2 2 0 0 1-2 2h-4.5v-6.5h-7V24H6a2 2 0 0 1-2-2Z" />
              </svg>
            )}
          </button>
        ))}
      </div>

      {showPerf && <div ref={perf} className="globe-perf" />}
    </div>
  );
}
