/**
 * Copies MapLibre's web worker into public/vendor. MapLibre 6 loads its
 * worker from a URL it builds at runtime, which bundlers cannot follow, so
 * the app serves the file itself and points MapLibre at it (setWorkerUrl).
 *
 *   node scripts/copy-vendor.mjs
 */
import { copyFileSync, mkdirSync } from "node:fs";

const out = new URL("../public/vendor/", import.meta.url);
mkdirSync(out, { recursive: true });
copyFileSync(new URL("../node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url), new URL("maplibre-gl-worker.mjs", out));
