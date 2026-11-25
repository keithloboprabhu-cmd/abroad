// Records the README's hero GIF: the globe arriving, arcs drawing, and the
// timeline moving through the semester.
//
// Needs a production server running (npm run build && npx next start -p 3100)
// and ffmpeg on the PATH. Run with: node scripts/record-hero.mjs [baseUrl]
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const base = process.argv[2] ?? "http://localhost:3100";
const frames = join(tmpdir(), `abroad-hero-${Date.now()}`);
mkdirSync(frames, { recursive: true });

const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1180, height: 760 } });

let n = 0;
let recording = false;
const loop = (async () => {
  for (;;) {
    if (recording) await page.screenshot({ path: join(frames, `f${String(n++).padStart(4, "0")}.png`) }).catch(() => {});
    else await new Promise((r) => setTimeout(r, 20));
    if (recording === null) return;
  }
})();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Load the demo, then reload so the recording starts on the map's intro.
await page.goto(`${base}/onboarding`);
await page.getByRole("button", { name: "Try the demo" }).click();
await page.getByRole("slider", { name: "Semester timeline" }).waitFor();
await page.reload();

recording = true;
await wait(5200); // the globe sweeps in, arcs draw, the board flips

// Drag the timeline across the semester: the globe follows you and your friends.
const track = await page.getByRole("slider", { name: "Semester timeline" }).boundingBox();
const y = track.y + 20;
await page.mouse.move(track.x + 4, y);
await page.mouse.down();
for (let i = 0; i <= 60; i++) {
  await page.mouse.move(track.x + 4 + ((track.width - 8) * i) / 60, y);
  await wait(70);
}
await page.mouse.up();
await wait(900);

// Pick a trip from the board.
await page.getByRole("button", { name: /^March 12 to 15, / }).click();
await wait(2200);

recording = null;
await loop;
await browser.close();

const out = fileURLToPath(new URL("../docs/hero.gif", import.meta.url));
const filter = "fps=9,scale=820:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96[p];[b][p]paletteuse=dither=bayer:bayer_scale=4";
// Frames are captured as fast as the browser allows; the input rate sets playback speed.
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", "12", "-i", join(frames, "f%04d.png"), "-vf", filter, out], { stdio: "inherit" });
rmSync(frames, { recursive: true, force: true });
console.log(`hero.gif written from ${n} frames`);
