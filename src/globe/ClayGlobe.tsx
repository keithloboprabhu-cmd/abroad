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
  Vector2,
  Vector3,
} from "three";
import { globe as globeTokens, type ThemeName } from "@/design/tokens";
import { vec3FromHex } from "./materials";
import { clayFragment, clayVertex } from "./shaders/clay";
import { sunDirection } from "./sun";

/** How far land stands proud of the water, in globe radii. */
export const RELIEF = 0.012;

const COLOR_KEYS = ["ocean", "shallow", "land", "shore", "rim", "shade"] as const;
const UNIFORM_FOR = {
  ocean: "uOcean",
  shallow: "uShallow",
  land: "uLand",
  shore: "uShore",
  rim: "uRim",
  shade: "uShade",
} as const;

const palettes = {
  day: Object.fromEntries(COLOR_KEYS.map((k) => [k, vec3FromHex(globeTokens.day[k])])),
  night: Object.fromEntries(COLOR_KEYS.map((k) => [k, vec3FromHex(globeTokens.night[k])])),
} as Record<ThemeName, Record<(typeof COLOR_KEYS)[number], Vector3>>;

const TERMINATOR = { day: 0.2, night: 0.42 };

interface Props {
  theme: ThemeName;
  /** 0 = day, 1 = night. Shared with the city lights so they fade together. */
  nightRef: React.RefObject<{ value: number }>;
  reducedMotion: boolean;
}

export function ClayGlobe({ theme, nightRef, reducedMotion }: Props) {
  const sdf = useLoader(TextureLoader, "/globe/land-sdf.png");

  const geometry = useMemo(() => new SphereGeometry(1, 320, 160), []);

  const material = useMemo(() => {
    sdf.wrapS = RepeatWrapping;
    sdf.wrapT = ClampToEdgeWrapping;
    sdf.minFilter = LinearMipmapLinearFilter;
    sdf.magFilter = LinearFilter;
    sdf.colorSpace = NoColorSpace;
    sdf.anisotropy = 4;
    sdf.needsUpdate = true;
    const { width, height } = sdf.image as { width: number; height: number };
    return new ShaderMaterial({
      vertexShader: clayVertex,
      fragmentShader: clayFragment,
      uniforms: {
        uSdf: { value: sdf },
        uTexel: { value: new Vector2(1 / width, 1 / height) },
        uRelief: { value: RELIEF },
        uBump: { value: 0.017 },
        uShadowLen: { value: 0.0058 },
        uOcean: { value: palettes.day.ocean.clone() },
        uShallow: { value: palettes.day.shallow.clone() },
        uLand: { value: palettes.day.land.clone() },
        uShore: { value: palettes.day.shore.clone() },
        uRim: { value: palettes.day.rim.clone() },
        uShade: { value: palettes.day.shade.clone() },
        uSunDir: { value: sunDirection(new Date()) },
        uTerminator: { value: TERMINATOR.day },
      },
    });
  }, [sdf]);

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
    const target = theme === "night" ? 1 : 0;
    const night = nightRef.current;
    // A fresh material starts on the day palette; bring it up to date once.
    const fresh = painted.current !== material;
    if (night.value === target && !fresh) return;
    painted.current = material;
    const step = reducedMotion ? 1 : Math.min(1, delta * 3.2);
    night.value += (target - night.value) * step;
    if (Math.abs(target - night.value) < 0.004) night.value = target;
    const u = material.uniforms;
    for (const k of COLOR_KEYS) {
      (u[UNIFORM_FOR[k]].value as Vector3).lerpVectors(palettes.day[k], palettes.night[k], night.value);
    }
    u.uTerminator.value = TERMINATOR.day + (TERMINATOR.night - TERMINATOR.day) * night.value;
    state.invalidate();
  });

  return <mesh name="clay" geometry={geometry} material={material} />;
}
