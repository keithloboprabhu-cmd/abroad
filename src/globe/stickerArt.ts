import { accent, airmail, surface, type AccentName } from "@/design/tokens";

type Ctx = CanvasRenderingContext2D;

const INK = surface.day.ink;
const WHITE = airmail.white;

/**
 * City sticker art. Each city gets a landmark people know it by, drawn in
 * bold flat shapes on a 100-unit canvas (the visible circle is about 22..78).
 * Add a city here when it joins the seed list; unknown cities get a star.
 */
const ICONS: Record<string, (c: Ctx, second: string) => void> = {
  // Edinburgh Castle on its rock
  edinburgh(c, second) {
    c.fillStyle = second;
    blob(c, [14, 90, 22, 68, 40, 62, 62, 64, 80, 70, 88, 90]);
    c.fillStyle = INK;
    c.fillRect(33, 44, 34, 22);
    c.fillRect(28, 36, 12, 30);
    c.fillRect(60, 36, 12, 30);
    for (const x of [28, 36]) c.fillRect(x, 31, 4, 6);
    for (const x of [60, 68]) c.fillRect(x, 31, 4, 6);
    for (const x of [43, 49.5, 56]) c.fillRect(x, 40, 4, 5);
    c.fillStyle = WHITE;
    arch(c, 50, 66, 5, 12);
    // flag
    c.fillStyle = INK;
    c.fillRect(33.2, 20, 1.8, 12);
    c.fillStyle = WHITE;
    poly(c, [35, 20, 44, 23, 35, 26]);
  },

  // Dublin: a shamrock
  dublin(c) {
    c.fillStyle = WHITE;
    for (const a of [-90, 30, 150]) {
      const r = (a * Math.PI) / 180;
      const x = 50 + Math.cos(r) * 13;
      const y = 46 + Math.sin(r) * 13;
      const px = Math.cos(r + Math.PI / 2) * 6.5;
      const py = Math.sin(r + Math.PI / 2) * 6.5;
      disc(c, x + px, y + py, 8.6);
      disc(c, x - px, y - py, 8.6);
      poly(c, [50, 46, x + px * 2.1, y + py * 2.1, x - px * 2.1, y - py * 2.1]);
    }
    c.strokeStyle = WHITE;
    c.lineWidth = 4.5;
    c.lineCap = "round";
    c.beginPath();
    c.moveTo(50, 50);
    c.quadraticCurveTo(51, 68, 60, 78);
    c.stroke();
  },

  // Amsterdam: canal houses over the water
  amsterdam(c, second) {
    c.fillStyle = second;
    c.fillRect(0, 76, 100, 30);
    house(c, 26, 16, 40, WHITE, "step");
    house(c, 42, 16, 30, accent.coral, "bell");
    house(c, 58, 16, 36, INK, "point");
    c.fillStyle = INK;
    for (const [x, y] of [[30, 50], [36, 50], [30, 60], [36, 60], [46, 46], [52, 46], [46, 57], [52, 57]]) {
      c.fillRect(x, y, 3.4, 5.5);
    }
    c.fillStyle = WHITE;
    for (const [x, y] of [[62, 50], [68, 50], [62, 61], [68, 61]]) c.fillRect(x, y, 3.4, 5.5);
  },

  // Paris: the Eiffel Tower
  paris(c) {
    c.fillStyle = INK;
    c.beginPath();
    c.moveTo(48.4, 18);
    c.lineTo(51.6, 18);
    c.quadraticCurveTo(53.5, 56, 72, 84);
    c.lineTo(62, 84);
    c.quadraticCurveTo(50, 60, 38, 84);
    c.lineTo(28, 84);
    c.quadraticCurveTo(46.5, 56, 48.4, 18);
    c.closePath();
    c.fill();
    c.fillRect(42.5, 42, 15, 4.2);
    c.fillRect(37.5, 58, 25, 4.6);
    c.fillRect(49.2, 11, 1.6, 8);
  },

  // Rome: the Colosseum, with its broken outer wall
  rome(c) {
    c.fillStyle = WHITE;
    poly(c, [20, 80, 20, 36, 52, 36, 52, 47, 80, 47, 80, 80]);
    c.fillStyle = INK;
    for (const x of [27, 39]) arch(c, x, 46.5, 3.6, 7.5);
    for (const x of [27, 39, 51, 63, 73.5]) arch(c, x, 62, 3.6, 9);
    for (const x of [27, 39, 51, 63, 73.5]) arch(c, x, 80, 3.6, 11);
  },

  // Lisbon: the yellow tram
  lisbon(c) {
    c.strokeStyle = INK;
    c.lineWidth = 2.2;
    c.lineCap = "round";
    c.beginPath();
    c.moveTo(10, 24);
    c.lineTo(90, 24);
    c.moveTo(50, 38);
    c.lineTo(60, 24);
    c.stroke();
    c.fillStyle = WHITE;
    roundRect(c, 24, 36, 52, 9, 4);
    c.fillStyle = accent.sunflower;
    roundRect(c, 24, 42, 52, 30, 5);
    c.fillStyle = WHITE;
    c.fillRect(24, 61, 52, 4);
    c.fillStyle = INK;
    for (const x of [29, 44.5, 60]) roundRect(c, x, 47, 11, 10.5, 2);
    disc(c, 37, 75, 5.2);
    disc(c, 63, 75, 5.2);
  },

  // Barcelona: the spires of the Sagrada Familia
  barcelona(c) {
    c.fillStyle = INK;
    spire(c, 33, 34, 5.6);
    spire(c, 44.4, 22, 5.6);
    spire(c, 55.6, 22, 5.6);
    spire(c, 67, 34, 5.6);
    c.fillRect(27, 64, 46, 20);
    c.fillStyle = accent.coral;
    for (const [x, y] of [[33, 30], [44.4, 18], [55.6, 18], [67, 30]]) disc(c, x, y, 2.6);
    c.fillStyle = WHITE;
    arch(c, 50, 84, 5, 13);
  },

  // London: the clock tower
  london(c) {
    c.fillStyle = INK;
    c.fillRect(40, 34, 20, 52);
    poly(c, [38, 34, 50, 12, 62, 34]);
    c.fillRect(49.1, 6, 1.8, 8);
    c.fillStyle = WHITE;
    disc(c, 50, 46, 7.2);
    c.strokeStyle = INK;
    c.lineWidth = 1.8;
    c.lineCap = "round";
    c.beginPath();
    c.moveTo(50, 46);
    c.lineTo(50, 41.5);
    c.moveTo(50, 46);
    c.lineTo(53.4, 47.6);
    c.stroke();
    c.fillStyle = WHITE;
    for (const y of [60, 68, 76]) {
      c.fillRect(44, y, 2.4, 5);
      c.fillRect(48.8, y, 2.4, 5);
      c.fillRect(53.6, y, 2.4, 5);
    }
  },
};

/** Fallback for a city without its own art yet. */
function star(c: Ctx) {
  c.fillStyle = WHITE;
  const pts: number[] = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 11 : 26;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    pts.push(50 + Math.cos(a) * r, 52 + Math.sin(a) * r);
  }
  poly(c, pts);
}

/**
 * Draws a die-cut city sticker: thick white border, the city's accent color,
 * and its landmark.
 */
export function drawSticker(ctx: Ctx, size: number, cityId: string, main: AccentName) {
  const names = Object.keys(accent) as AccentName[];
  const others = names.filter((n) => n !== main);
  const second = accent[others[hashInt(cityId) % others.length]];

  ctx.save();
  ctx.clearRect(0, 0, size, size);
  ctx.scale(size / 100, size / 100);

  // Die-cut border with a hairline edge so it reads on pale land.
  ctx.fillStyle = "rgba(23, 32, 51, 0.2)";
  disc(ctx, 50, 51.2, 48.4);
  ctx.fillStyle = WHITE;
  disc(ctx, 50, 50, 48);

  ctx.beginPath();
  ctx.arc(50, 50, 40, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = accent[main];
  ctx.fillRect(0, 0, 100, 100);

  (ICONS[cityId] ?? star)(ctx, second);
  ctx.restore();
}

function disc(c: Ctx, x: number, y: number, r: number) {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
}

function poly(c: Ctx, p: number[]) {
  c.beginPath();
  c.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
  c.closePath();
  c.fill();
}

/** A closed shape through the points with rounded corners. */
function blob(c: Ctx, p: number[]) {
  c.beginPath();
  c.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length - 2; i += 2) {
    c.quadraticCurveTo(p[i], p[i + 1], (p[i] + p[i + 2]) / 2, (p[i + 1] + p[i + 3]) / 2);
  }
  c.lineTo(p[p.length - 2], p[p.length - 1]);
  c.closePath();
  c.fill();
}

function arch(c: Ctx, x: number, base: number, halfW: number, h: number) {
  c.beginPath();
  c.moveTo(x - halfW, base);
  c.lineTo(x - halfW, base - h + halfW);
  c.arc(x, base - h + halfW, halfW, Math.PI, 0);
  c.lineTo(x + halfW, base);
  c.closePath();
  c.fill();
}

function roundRect(c: Ctx, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fill();
}

function spire(c: Ctx, x: number, top: number, halfW: number) {
  c.beginPath();
  c.moveTo(x - halfW, 84);
  c.lineTo(x - halfW, top + 18);
  c.quadraticCurveTo(x, top - 10, x + halfW, top + 18);
  c.lineTo(x + halfW, 84);
  c.closePath();
  c.fill();
}

/** A narrow canal house with a decorative gable. */
function house(c: Ctx, x: number, w: number, top: number, fill: string, gable: "step" | "bell" | "point") {
  c.fillStyle = fill;
  c.fillRect(x, top + 8, w, 78 - top - 8);
  const mid = x + w / 2;
  if (gable === "step") {
    c.fillRect(x + 2.5, top + 4, w - 5, 5);
    c.fillRect(x + 5, top, w - 10, 5);
  } else if (gable === "bell") {
    c.beginPath();
    c.moveTo(x, top + 8.5);
    c.quadraticCurveTo(x + 2, top + 2, mid - 3, top + 1);
    c.quadraticCurveTo(mid, top - 4, mid + 3, top + 1);
    c.quadraticCurveTo(x + w - 2, top + 2, x + w, top + 8.5);
    c.closePath();
    c.fill();
  } else {
    poly(c, [x, top + 8.5, mid, top - 3, x + w, top + 8.5]);
  }
}

function hashInt(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
