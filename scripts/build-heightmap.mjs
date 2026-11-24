// Bakes Natural Earth land outlines into a signed-distance texture for the
// clay globe. Each pixel stores how far it is from the nearest coast:
//   0.5 = coastline, above = inland, below = out at sea, full range = +/- 2 degrees.
// The globe shader turns that into raised land, bevelled coasts and soft shadows.
//
// Run once with: npm run heightmap. The PNG is committed, so this never runs on a phone.
import { writeFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { feature } from "topojson-client";
import { PNG } from "pngjs";
import { geoEquirectangular, geoPath } from "d3-geo";

const require = createRequire(import.meta.url);
const topo = require("world-atlas/land-50m.json");
const land = feature(topo, topo.objects.land);

const OUT_W = 4096;
const OUT_H = 2048;
const SS = 2; // supersample for smooth sub-pixel coastlines
const W = OUT_W * SS;
const H = OUT_H * SS;
const RANGE_DEG = 2; // encoded distance range on each side of the coast
const PAD = Math.ceil((RANGE_DEG / 360) * W) + 8; // wrap padding across the antimeridian

console.time("rasterize");
const mask = new Uint8Array(W * H);

// world-atlas stitches shapes across the antimeridian, so let d3-geo do the
// spherical clipping and hand back flat rings we can scanline-fill (even-odd).
const projection = geoEquirectangular()
  .scale(W / (2 * Math.PI))
  .translate([W / 2, H / 2])
  .precision(0.2);
const rings = [];
let ring = null;
const collector = {
  beginPath() {},
  moveTo(x, y) {
    ring = [[x, y]];
    rings.push(ring);
  },
  lineTo(x, y) {
    ring.push([x, y]);
  },
  closePath() {
    ring.push(ring[0]);
  },
  arc() {},
};
geoPath(projection, collector)(land);

const crossings = Array.from({ length: H }, () => []);
for (const r of rings) {
  for (let i = 0; i < r.length - 1; i++) {
    const [xa, ya] = r[i];
    const [xb, yb] = r[i + 1];
    if (ya === yb) continue;
    const lo = Math.min(ya, yb);
    const hi = Math.max(ya, yb);
    const from = Math.max(0, Math.ceil(lo - 0.5));
    const to = Math.min(H - 1, Math.ceil(hi - 0.5) - 1);
    for (let row = from; row <= to; row++) {
      crossings[row].push(xa + ((row + 0.5 - ya) * (xb - xa)) / (yb - ya));
    }
  }
}
let odd = 0;
for (let row = 0; row < H; row++) {
  const xs = crossings[row];
  if (xs.length % 2) odd++;
  xs.sort((a, b) => a - b);
  for (let i = 0; i + 1 < xs.length; i += 2) {
    const c0 = Math.max(0, Math.ceil(xs[i] - 0.5));
    const c1 = Math.min(W - 1, Math.ceil(xs[i + 1] - 0.5) - 1);
    if (c1 >= c0) mask.fill(1, row * W + c0, row * W + c1 + 1);
  }
}
if (odd) console.warn(`warning: ${odd} rows had an odd number of crossings`);
console.timeEnd("rasterize");

// Exact Euclidean distance transform (Felzenszwalb & Huttenlocher).
const INF = 1e20;
function dt1d(f, n, d, v, z) {
  let k = 0;
  v[0] = 0;
  z[0] = -INF;
  z[1] = INF;
  for (let q = 1; q < n; q++) {
    let p = v[k];
    let s = (f[q] + q * q - (f[p] + p * p)) / (2 * q - 2 * p);
    while (s <= z[k]) {
      k--;
      p = v[k];
      s = (f[q] + q * q - (f[p] + p * p)) / (2 * q - 2 * p);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = INF;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const p = v[k];
    d[q] = (q - p) * (q - p) + f[p];
  }
}

/** Distance in pixels from every pixel to the nearest pixel where mask === target. */
function distanceTo(target) {
  const grid = new Float32Array(W * H);
  const n = Math.max(H, W + 2 * PAD);
  const f = new Float64Array(n);
  const d = new Float64Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);

  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) f[y] = mask[y * W + x] === target ? 0 : INF;
    dt1d(f, H, d, v, z);
    for (let y = 0; y < H; y++) grid[y * W + x] = Math.min(d[y], 1e12);
  }
  const PW = W + 2 * PAD;
  for (let y = 0; y < H; y++) {
    const row = y * W;
    for (let x = 0; x < PW; x++) f[x] = grid[row + ((x - PAD + W) % W)];
    dt1d(f, PW, d, v, z);
    for (let x = 0; x < W; x++) grid[row + x] = Math.sqrt(d[x + PAD]);
  }
  return grid;
}

console.time("distance");
const toLand = distanceTo(1);
const toSea = distanceTo(0);
console.timeEnd("distance");

const degPerPx = 360 / W;
const png = new PNG({ width: OUT_W, height: OUT_H, colorType: 0, inputColorType: 0, bitDepth: 8 });
const out = Buffer.alloc(OUT_W * OUT_H);
for (let y = 0; y < OUT_H; y++) {
  for (let x = 0; x < OUT_W; x++) {
    let sum = 0;
    for (let sy = 0; sy < SS; sy++) {
      for (let sx = 0; sx < SS; sx++) {
        const i = (y * SS + sy) * W + x * SS + sx;
        sum += mask[i] ? toSea[i] - 0.5 : -(toLand[i] - 0.5);
      }
    }
    const deg = (sum / (SS * SS)) * degPerPx;
    const v = 0.5 + deg / (2 * RANGE_DEG);
    out[y * OUT_W + x] = Math.max(0, Math.min(255, Math.round(v * 255)));
  }
}
png.data = out;

const dir = fileURLToPath(new URL("../public/globe/", import.meta.url));
mkdirSync(dir, { recursive: true });
const buf = PNG.sync.write(png, { colorType: 0, inputColorType: 0, inputHasAlpha: false, deflateLevel: 9 });
writeFileSync(`${dir}land-sdf.png`, buf);
console.log(`land-sdf.png written: ${OUT_W}x${OUT_H}, ${(buf.length / 1024).toFixed(0)} KB`);
