// Bakes Natural Earth data into the one texture the globe needs.
//   Red   = signed distance from the coast: 0.5 is the coastline, above is
//           inland, below is out at sea, full range is +/- 2 degrees.
//   Green = distance from the nearest country border: 0 on the border,
//           1 at 0.5 degrees or more away.
// Storing distances instead of a picture is what keeps coasts and borders
// razor sharp at any zoom: the shader draws the edge itself.
//
// Run once with: npm run heightmap. The PNG is committed, so this never runs on a phone.
import { writeFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { feature, mesh } from "topojson-client";
import { PNG } from "pngjs";
import { geoEquirectangular, geoPath } from "d3-geo";

const require = createRequire(import.meta.url);
const landTopo = require("world-atlas/land-50m.json");
const countryTopo = require("world-atlas/countries-50m.json");
const land = feature(landTopo, landTopo.objects.land);
// Only borders shared by two countries; coastlines are already in the red channel.
const borders = mesh(countryTopo, countryTopo.objects.countries, (a, b) => a !== b);

const OUT_W = 4096;
const OUT_H = 2048;
const SS = 2; // supersample for smooth sub-pixel edges
const W = OUT_W * SS;
const H = OUT_H * SS;
const COAST_RANGE_DEG = 2;
const BORDER_RANGE_DEG = 0.5;
const PAD = Math.ceil((COAST_RANGE_DEG / 360) * W) + 8; // wrap padding across the antimeridian

// world-atlas stitches shapes across the antimeridian, so let d3-geo do the
// spherical clipping and hand back flat paths.
const projection = geoEquirectangular()
  .scale(W / (2 * Math.PI))
  .translate([W / 2, H / 2])
  .precision(0.2);

function flatPaths(geo) {
  const paths = [];
  let current = null;
  geoPath(projection, {
    beginPath() {},
    moveTo(x, y) {
      current = [[x, y]];
      paths.push(current);
    },
    lineTo(x, y) {
      current.push([x, y]);
    },
    closePath() {
      current.push(current[0]);
    },
    arc() {},
  })(geo);
  return paths;
}

console.time("rasterize");

// Land: even-odd scanline fill.
const landMask = new Uint8Array(W * H);
{
  const crossings = Array.from({ length: H }, () => []);
  for (const r of flatPaths(land)) {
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
      if (c1 >= c0) landMask.fill(1, row * W + c0, row * W + c1 + 1);
    }
  }
  if (odd) console.warn(`warning: ${odd} rows had an odd number of crossings`);
}

// Borders: one-pixel lines.
const borderMask = new Uint8Array(W * H);
for (const line of flatPaths(borders)) {
  for (let i = 0; i < line.length - 1; i++) {
    const [xa, ya] = line[i];
    const [xb, yb] = line[i + 1];
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(xb - xa), Math.abs(yb - ya))));
    for (let s = 0; s <= steps; s++) {
      const x = Math.min(W - 1, Math.max(0, Math.floor(xa + ((xb - xa) * s) / steps)));
      const y = Math.min(H - 1, Math.max(0, Math.floor(ya + ((yb - ya) * s) / steps)));
      borderMask[y * W + x] = 1;
    }
  }
}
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
function distanceTo(mask, target) {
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

const degPerPx = 360 / W;
const out = Buffer.alloc(OUT_W * OUT_H * 3);
const byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));

console.time("coast distance");
{
  const toLand = distanceTo(landMask, 1);
  const toSea = distanceTo(landMask, 0);
  for (let y = 0; y < OUT_H; y++) {
    for (let x = 0; x < OUT_W; x++) {
      let sum = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const i = (y * SS + sy) * W + x * SS + sx;
          sum += landMask[i] ? toSea[i] - 0.5 : -(toLand[i] - 0.5);
        }
      }
      const deg = (sum / (SS * SS)) * degPerPx;
      out[(y * OUT_W + x) * 3] = byte(0.5 + deg / (2 * COAST_RANGE_DEG));
    }
  }
}
console.timeEnd("coast distance");

console.time("border distance");
{
  const toBorder = distanceTo(borderMask, 1);
  for (let y = 0; y < OUT_H; y++) {
    for (let x = 0; x < OUT_W; x++) {
      let sum = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) sum += toBorder[(y * SS + sy) * W + x * SS + sx];
      }
      const deg = (sum / (SS * SS)) * degPerPx;
      out[(y * OUT_W + x) * 3 + 1] = byte(deg / BORDER_RANGE_DEG);
    }
  }
}
console.timeEnd("border distance");

const png = new PNG({ width: OUT_W, height: OUT_H, colorType: 2, inputColorType: 2, bitDepth: 8 });
png.data = out;
const dir = fileURLToPath(new URL("../public/globe/", import.meta.url));
mkdirSync(dir, { recursive: true });
const buf = PNG.sync.write(png, { colorType: 2, inputColorType: 2, inputHasAlpha: false, deflateLevel: 9 });
writeFileSync(`${dir}earth.png`, buf);
console.log(`earth.png written: ${OUT_W}x${OUT_H}, ${(buf.length / 1024).toFixed(0)} KB`);
