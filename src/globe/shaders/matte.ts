/**
 * Matte shader for everything that sits on the globe: trip ribbons, their
 * ground shadows and city pins. Same studio key light as the clay.
 *
 * Ribbon modes:
 *   0 idea     dotted
 *   1 planned  solid
 *   2 booked   airmail stripes (red, white, blue, white)
 *
 * uDim fades a ribbon toward uFade (the water color) when another trip is in
 * focus, without the sorting problems real transparency would bring.
 */

export const matteVertex = /* glsl */ `
uniform float uBaseRadius;
uniform float uThick;

varying vec2 vUv;
varying vec3 vNormal;

void main() {
  vUv = uv;
  vNormal = normalMatrix * normal;
  // Tubes carry their radius in the normal, so we can fatten or thin them
  // with zoom without rebuilding geometry.
  vec3 p = position + normal * uBaseRadius * (uThick - 1.0);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

export const matteFragment = /* glsl */ `
precision highp float;

uniform vec3 uColorA;
uniform vec3 uColorB;
uniform vec3 uColorC;
uniform int uMode;
uniform float uLength;
uniform float uDash;
uniform float uProgress;
uniform float uAlpha;
uniform vec3 uFade;
uniform float uDim;

varying vec2 vUv;
varying vec3 vNormal;

const vec3 KEY = vec3(-0.5145, 0.6860, 0.5145);

void main() {
  if (vUv.x > uProgress) discard;

  float along = vUv.x * uLength;
  vec3 col = uColorA;

  if (uMode == 0) {
    if (fract(along / uDash) > 0.42) discard;
  } else if (uMode == 2) {
    float t = fract(along / (uDash * 2.6));
    col = t < 0.3 ? uColorA : t < 0.5 ? uColorC : t < 0.8 ? uColorB : uColorC;
  }

  float wrap = clamp((dot(normalize(vNormal), KEY) + 0.6) / 1.6, 0.0, 1.0);
  col *= mix(0.86, 1.04, wrap);
  col = mix(col, uFade, uDim);

  gl_FragColor = vec4(col, uAlpha);
}
`;
