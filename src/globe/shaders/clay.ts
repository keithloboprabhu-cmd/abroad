/**
 * Globe surface shader: crisp, flat land sitting one layer above the water,
 * like cut paper on a matte ball.
 *
 * One texture drives everything (see scripts/build-heightmap.mjs):
 *   r = distance from the coast (0.5 = coastline)
 *   g = distance from the nearest country border (0 = on the border)
 * Because these are distances, not pictures, the shader draws every edge
 * itself and they stay sharp at any zoom.
 *
 * Depth comes from two things only: a hard-edged "wall" on the side of the
 * land facing away from the light, and a short soft shadow on the water
 * beyond it. No bevels, no grain. Colors come in as plain sRGB from tokens.
 */

export const clayVertex = /* glsl */ `
varying vec2 vUv;
varying vec3 vObjNormal;
varying vec3 vViewPos;

void main() {
  vUv = uv;
  vObjNormal = normalize(position);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vViewPos = mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;

export const clayFragment = /* glsl */ `
precision highp float;

uniform sampler2D uMap;
uniform vec3 uOcean;
uniform vec3 uLand;
uniform vec3 uWall;
uniform vec3 uBorder;
uniform vec3 uShadow;
uniform vec3 uShade;
uniform vec3 uSunDir;
uniform float uTerminator;
uniform float uDepth;
uniform mat3 normalMatrix;

varying vec2 vUv;
varying vec3 vObjNormal;
varying vec3 vViewPos;

const float PI = 3.141592653589793;
const vec3 KEY = vec3(-0.5145, 0.6860, 0.5145);

void main() {
  vec3 n = normalize(vObjNormal);
  float cosLat = max(0.08, sqrt(max(0.0, 1.0 - n.y * n.y)));
  vec3 east = normalize(cross(vec3(0.0, 1.0, 0.0), n));
  vec3 north = cross(n, east);

  vec2 here = texture2D(uMap, vUv).rg;
  float coast = here.r;
  float aa = max(fwidth(coast) * 0.7, 0.0006);
  float land = smoothstep(0.5 - aa, 0.5 + aa, coast);

  // Step toward the light: if that spot is land and this one is not, we are
  // looking at the side of the land layer.
  vec3 keyObj = KEY * normalMatrix;
  vec2 toLight = vec2(dot(keyObj, east) / (2.0 * PI * cosLat), dot(keyObj, north) / PI);
  float nearCoast = texture2D(uMap, vUv + toLight * uDepth).r;
  float wall = smoothstep(0.5 - aa, 0.5 + aa, nearCoast) * (1.0 - land);
  float farCoast = texture2D(uMap, vUv + toLight * uDepth * 2.7).r;
  float shadow = smoothstep(0.455, 0.53, farCoast) * (1.0 - land);

  vec3 col = mix(uOcean, uShadow, shadow * 0.75);
  col = mix(col, uWall, wall);

  // Country borders: a hairline that keeps its width at any zoom.
  // (The baked distance bottoms out near 0.07 on a border, not 0.)
  float bw = max(fwidth(here.g), 0.0005);
  float border = 1.0 - smoothstep(0.07 + bw * 0.35, 0.07 + bw * 1.25, here.g);
  vec3 landCol = mix(uLand, uBorder, border);
  col = mix(col, landCol, land);

  // The roundness of the ball: one soft light, gentle falloff toward the edge.
  vec3 nView = normalize(normalMatrix * n);
  float wrap = clamp((dot(nView, KEY) + 0.75) / 1.75, 0.0, 1.0);
  float facing = clamp(dot(nView, normalize(-vViewPos)), 0.0, 1.0);
  col *= mix(0.9, 1.035, wrap) * mix(0.9, 1.0, smoothstep(0.0, 0.55, facing));

  // Day and night from the real sun.
  float day = smoothstep(-0.15, 0.25, dot(n, uSunDir));
  col *= mix(mix(vec3(1.0), uShade, uTerminator), vec3(1.0), day);

  gl_FragColor = vec4(col, 1.0);
}
`;
