/**
 * Clay globe shader.
 *
 * One texture drives everything: `uSdf` stores distance from the coast
 * (0.5 = coastline, 1 unit = 4 degrees). From it we get raised land, a soft
 * bevel at the shore, a drop shadow on the water and a pale shallow band.
 * Lighting is a fixed studio key light (wrapped diffuse, no specular) so the
 * globe always looks softly lit from the upper left, plus a gentle day/night
 * wash from the real sun position. Colors come in as plain sRGB from tokens.
 */

export const clayVertex = /* glsl */ `
uniform sampler2D uSdf;
uniform float uRelief;

varying vec2 vUv;
varying vec3 vObjNormal;
varying vec3 vViewPos;

void main() {
  vUv = uv;
  vObjNormal = normalize(position);
  float s = texture2D(uSdf, uv).r;
  float h = smoothstep(0.5, 0.6, s);
  vec3 p = position * (1.0 + h * uRelief);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vViewPos = mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;

export const clayFragment = /* glsl */ `
precision highp float;

uniform sampler2D uSdf;
uniform vec2 uTexel;
uniform vec3 uOcean;
uniform vec3 uShallow;
uniform vec3 uLand;
uniform vec3 uShore;
uniform vec3 uRim;
uniform vec3 uShade;
uniform vec3 uSunDir;
uniform float uTerminator;
uniform float uBump;
uniform float uShadowLen;
uniform mat3 normalMatrix;

varying vec2 vUv;
varying vec3 vObjNormal;
varying vec3 vViewPos;

const float PI = 3.141592653589793;
const vec3 KEY = vec3(-0.5145, 0.6860, 0.5145);

float relief(float s) {
  return smoothstep(0.5, 0.6, s);
}

float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}

float vnoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash13(i), hash13(i + vec3(1, 0, 0)), f.x),
        mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), f.x),
        mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}

void main() {
  vec3 n = normalize(vObjNormal);
  float cosLat = max(0.08, sqrt(max(0.0, 1.0 - n.y * n.y)));
  vec3 east = normalize(cross(vec3(0.0, 1.0, 0.0), n));
  vec3 north = cross(n, east);

  float s = texture2D(uSdf, vUv).r;

  // Slope of the land's bevel, from four neighbours.
  vec2 e = uTexel * 1.5;
  float hE = relief(texture2D(uSdf, vUv + vec2(e.x, 0.0)).r);
  float hW = relief(texture2D(uSdf, vUv - vec2(e.x, 0.0)).r);
  float hN = relief(texture2D(uSdf, vUv + vec2(0.0, e.y)).r);
  float hS = relief(texture2D(uSdf, vUv - vec2(0.0, e.y)).r);
  float dEast = (hE - hW) / (2.0 * e.x * 2.0 * PI * cosLat);
  float dNorth = (hN - hS) / (2.0 * e.y * PI);
  vec3 nObj = normalize(n - uBump * (dEast * east + dNorth * north));

  vec3 nView = normalize(normalMatrix * nObj);
  vec3 nViewSmooth = normalize(normalMatrix * n);

  float aa = max(fwidth(s) * 0.8, 0.0015);
  float landMask = smoothstep(0.5 - aa, 0.5 + aa, s);

  vec3 ocean = mix(uOcean, uShallow, smoothstep(0.34, 0.5, s));
  vec3 land = mix(uShore, uLand, smoothstep(0.5, 0.62, s));
  vec3 col = mix(ocean, land, landMask);

  // Wrapped diffuse: soft, matte, no hard terminator.
  float wrap = clamp((dot(nView, KEY) + 0.55) / 1.55, 0.0, 1.0);
  col *= mix(0.72, 1.07, wrap);

  // Land casts a short, soft shadow onto the water, away from the key light.
  vec3 keyObj = KEY * normalMatrix;
  vec2 toLight = vec2(dot(keyObj, east) / (2.0 * PI * cosLat), dot(keyObj, north) / PI);
  float sh = texture2D(uSdf, vUv + toLight * uShadowLen).r;
  float drop = smoothstep(0.5, 0.56, sh) * (1.0 - landMask);
  float contact = smoothstep(0.45, 0.5, s) * (1.0 - landMask);
  col *= mix(vec3(1.0), vec3(0.74, 0.81, 0.90), max(drop, contact * 0.35));

  // Day and night from the real sun.
  float day = smoothstep(-0.15, 0.25, dot(n, uSunDir));
  col *= mix(mix(vec3(1.0), uShade, uTerminator), vec3(1.0), day);

  // Powdery rim, like light catching unglazed clay.
  float facing = clamp(dot(nViewSmooth, normalize(-vViewPos)), 0.0, 1.0);
  col = mix(col, uRim, pow(1.0 - facing, 2.6) * 0.24);

  // Fine grain so it reads as a material, not a flat fill.
  col += (vnoise(n * 420.0) - 0.5) * 0.014;
  col += (hash13(floor(n * 1500.0)) - 0.5) * 0.012;

  gl_FragColor = vec4(col, 1.0);
}
`;
