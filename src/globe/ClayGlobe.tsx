"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useLoader } from "@react-three/fiber";
import {
  ClampToEdgeWrapping,
  LinearFilter,
  LinearMipmapLinearFilter,
  NoColorSpace,
  RepeatWrapping,
  ShaderMaterial,
  SphereGeometry,
  TextureLoader,
  Vector3,
} from "three";
import { globe as globeTokens, type ThemeName } from "@/design/tokens";
import type { GlobeController } from "./controller";
import { vec3FromHex } from "./materials";
import { clayFragment, clayVertex } from "./shaders/clay";
import { sunDirection } from "./sun";

/** How far pins, arcs and stickers float above the surface, in globe radii. */
export const RELIEF = 0.004;

const COLOR_KEYS = ["ocean", "land", "wall", "border", "shadow", "shade"] as const;
const UNIFORM_FOR = {
  ocean: "uOcean",
  land: "uLand",
  wall: "uWall",
  border: "uBorder",
  shadow: "uShadow",
  shade: "uShade",
} as const;

const palettes = {
  day: Object.fromEntries(COLOR_KEYS.map((k) => [k, vec3FromHex(globeTokens.day[k])])),
  night: Object.fromEntries(COLOR_KEYS.map((k) => [k, vec3FromHex(globeTokens.night[k])])),
} as Record<ThemeName, Record<(typeof COLOR_KEYS)[number], Vector3>>;

/** How strongly the night side of the planet is tinted, per theme. */
const TERMINATOR = { day: 0.14, night: 0.32 };

/** Thickness of the land layer's visible edge, in radians at normal zoom. */
const DEPTH = 0.0034;

interface Props {
  theme: ThemeName;
  /** 0 = day, 1 = night. Shared with the city lights so they fade together. */
  nightRef: React.RefObject<{ value: number }>;
  controller: GlobeController;
  reducedMotion: boolean;
}

export function ClayGlobe({ theme, nightRef, controller, reducedMotion }: Props) {
  const map = useLoader(TextureLoader, "/globe/earth.png");

  const geometry = useMemo(() => new SphereGeometry(1, 128, 64), []);

  const material = useMemo(() => {
    map.wrapS = RepeatWrapping;
    map.wrapT = ClampToEdgeWrapping;
    map.minFilter = LinearMipmapLinearFilter;
    map.magFilter = LinearFilter;
    map.colorSpace = NoColorSpace;
    map.anisotropy = 8;
    map.needsUpdate = true;
    return new ShaderMaterial({
      vertexShader: clayVertex,
      fragmentShader: clayFragment,
      uniforms: {
        uMap: { value: map },
        uDepth: { value: DEPTH },
        uOcean: { value: palettes.day.ocean.clone() },
        uLand: { value: palettes.day.land.clone() },
        uWall: { value: palettes.day.wall.clone() },
        uBorder: { value: palettes.day.border.clone() },
        uShadow: { value: palettes.day.shadow.clone() },
        uShade: { value: palettes.day.shade.clone() },
        uSunDir: { value: sunDirection(new Date()) },
        uTerminator: { value: TERMINATOR.day },
      },
    });
  }, [map]);

  // Keep the day/night line honest: move the sun once a minute.
  const invalidateRef = useRef<() => void>(() => {});
  const painted = useRef<ShaderMaterial | null>(null);
  useEffect(() => {
    const id = window.setInterval(() => {
      sunDirection(new Date(), material.uniforms.uSunDir.value);
      invalidateRef.current();
    }, 60_000);
    return () => window.clearInterval(id);
  }, [material]);

  useEffect(() => {
    invalidateRef.current();
  }, [theme]);

  useFrame((state, delta) => {
    invalidateRef.current = state.invalidate;
    const u = material.uniforms;
    // Keep the land's edge about the same thickness on screen at any zoom.
    u.uDepth.value = DEPTH * Math.min(1.8, Math.max(0.75, controller.zoomScale));

    const target = theme === "night" ? 1 : 0;
    const night = nightRef.current;
    // A fresh material starts on the day palette; bring it up to date once.
    const fresh = painted.current !== material;
    if (night.value === target && !fresh) return;
    painted.current = material;
    const step = reducedMotion ? 1 : Math.min(1, delta * 3.2);
    night.value += (target - night.value) * step;
    if (Math.abs(target - night.value) < 0.004) night.value = target;
    for (const k of COLOR_KEYS) {
      (u[UNIFORM_FOR[k]].value as Vector3).lerpVectors(palettes.day[k], palettes.night[k], night.value);
    }
    u.uTerminator.value = TERMINATOR.day + (TERMINATOR.night - TERMINATOR.day) * night.value;
    state.invalidate();
  });

  return <mesh name="clay" geometry={geometry} material={material} />;
}
