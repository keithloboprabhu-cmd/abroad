"use client";

import { useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import { BufferAttribute, BufferGeometry, ShaderMaterial, Vector3 } from "three";
import { globe as globeTokens } from "@/design/tokens";
import { RELIEF } from "./ClayGlobe";
import type { GlobeController } from "./controller";
import { latLonToVec3 } from "./geo";
import { vec3FromHex } from "./materials";

// Big cities as [lat, lon]. Enough to hint at where people live.
const CITIES: [number, number][] = [
  [51.5, -0.1], [48.9, 2.4], [52.5, 13.4], [40.4, -3.7], [41.9, 12.5], [52.4, 4.9], [50.8, 4.4],
  [48.2, 16.4], [50.1, 14.4], [47.5, 19.0], [52.2, 21.0], [59.3, 18.1], [59.9, 10.8], [55.7, 12.6],
  [60.2, 24.9], [53.3, -6.3], [55.9, -3.2], [53.5, -2.2], [38.7, -9.1], [41.4, 2.2], [45.5, 9.2],
  [40.8, 14.3], [38.0, 23.7], [41.0, 29.0], [44.4, 26.1], [50.5, 30.5], [55.8, 37.6], [59.9, 30.3],
  [45.8, 16.0], [47.4, 8.5], [48.1, 11.6], [50.9, 6.9], [53.6, 10.0], [43.3, 5.4], [45.8, 4.8],
  [37.4, -6.0], [39.5, -0.4], [43.7, 7.3], [30.0, 31.2], [33.6, -7.6], [36.8, 10.2], [6.5, 3.4],
  [-1.3, 36.8], [-26.2, 28.0], [-33.9, 18.4], [9.0, 38.7], [5.6, -0.2], [14.7, -17.4], [24.7, 46.7],
  [25.2, 55.3], [35.7, 51.4], [33.3, 44.4], [32.1, 34.8], [28.6, 77.2], [19.1, 72.9], [13.1, 80.3],
  [12.9, 77.6], [22.6, 88.4], [23.8, 90.4], [24.9, 67.0], [31.5, 74.3], [39.9, 116.4], [31.2, 121.5],
  [23.1, 113.3], [22.3, 114.2], [30.6, 104.1], [35.7, 139.7], [34.7, 135.5], [37.6, 127.0],
  [25.0, 121.5], [14.6, 121.0], [13.8, 100.5], [21.0, 105.8], [10.8, 106.7], [3.1, 101.7],
  [1.35, 103.8], [-6.2, 106.8], [-33.9, 151.2], [-37.8, 145.0], [-27.5, 153.0], [-31.9, 115.9],
  [-36.8, 174.8], [40.7, -74.0], [42.4, -71.1], [38.9, -77.0], [39.9, -75.2], [41.9, -87.6],
  [43.7, -79.4], [45.5, -73.6], [33.7, -84.4], [25.8, -80.2], [29.8, -95.4], [32.8, -96.8],
  [39.7, -105.0], [33.4, -112.1], [34.1, -118.2], [37.8, -122.4], [47.6, -122.3], [49.3, -123.1],
  [19.4, -99.1], [20.7, -103.3], [23.1, -82.4], [4.7, -74.1], [10.5, -66.9], [-12.0, -77.0],
  [-0.2, -78.5], [-23.5, -46.6], [-22.9, -43.2], [-34.6, -58.4], [-33.4, -70.7], [-15.8, -47.9],
];

const vertex = /* glsl */ `
uniform vec3 uSunDir;
uniform float uNight;
uniform float uSize;
attribute float aSeed;
varying float vAlpha;

void main() {
  vec3 n = normalize(position);
  float dark = 1.0 - smoothstep(-0.2, 0.1, dot(n, uSunDir));
  vAlpha = uNight * dark * (0.7 + 0.3 * aSeed);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = uSize * (0.75 + 0.5 * aSeed) / -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;

const fragment = /* glsl */ `
precision highp float;
uniform vec3 uColor;
varying float vAlpha;

void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = (1.0 - smoothstep(0.55, 1.0, d)) * vAlpha;
  if (a < 0.01) discard;
  gl_FragColor = vec4(uColor, a);
}
`;

/** Small warm lights on the dark side of the globe. Night mode only. */
export function CityLights({
  nightRef,
  controller,
}: {
  nightRef: React.RefObject<{ value: number }>;
  controller: GlobeController;
}) {
  const geometry = useMemo(() => {
    const g = new BufferGeometry();
    const pos = new Float32Array(CITIES.length * 3);
    const seed = new Float32Array(CITIES.length);
    const v = new Vector3();
    CITIES.forEach(([lat, lon], i) => {
      latLonToVec3(lat, lon, 1 + RELIEF + 0.0015, v).toArray(pos, i * 3);
      seed[i] = (Math.sin(lat * 12.9898 + lon * 78.233) * 43758.5453) % 1;
      if (seed[i] < 0) seed[i] += 1;
    });
    g.setAttribute("position", new BufferAttribute(pos, 3));
    g.setAttribute("aSeed", new BufferAttribute(seed, 1));
    return g;
  }, []);

  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: fragment,
        transparent: true,
        depthWrite: false,
        uniforms: {
          uSunDir: { value: new Vector3(1, 0, 0) },
          uNight: { value: 0 },
          uSize: { value: 10 },
          uColor: { value: vec3FromHex(globeTokens.night.lights) },
        },
      }),
    [],
  );

  useFrame((state) => {
    material.uniforms.uNight.value = nightRef.current.value;
    // Follow the sun the clay uses.
    const clay = state.scene.getObjectByName("clay") as { material?: ShaderMaterial } | undefined;
    const sun = clay?.material?.uniforms?.uSunDir?.value as Vector3 | undefined;
    if (sun) material.uniforms.uSunDir.value.copy(sun);
    material.uniforms.uSize.value = 0.0095 * state.size.height * state.viewport.dpr * (1 + controller.zoomScale) * 0.5;
  });

  return <points geometry={geometry} material={material} renderOrder={1} />;
}
