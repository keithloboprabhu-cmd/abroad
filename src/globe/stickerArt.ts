import { accent, airmail, surface, type AccentName } from "@/design/tokens";

type Ctx = CanvasRenderingContext2D;

const INK = surface.day.ink;
const WHITE = airmail.white;

/**
 * City sticker art. Each city gets a landmark people know it by, drawn in
 * bold flat shapes on a 100-unit canvas (the visible circle is about 22..78).
 * Add a city here when it joins the catalog; unknown cities get a star.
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

  // Madrid: the Puerta de Alcalá
  madrid(c) {
    c.fillStyle = WHITE;
    c.fillRect(22, 44, 56, 38);
    c.fillRect(19, 40, 62, 5);
    c.fillRect(40, 31, 20, 10);
    c.fillStyle = INK;
    arch(c, 50, 82, 7, 27);
    arch(c, 32, 82, 5, 20);
    arch(c, 68, 82, 5, 20);
  },

  // Florence: the cathedral dome
  florence(c, second) {
    c.fillStyle = second;
    c.beginPath();
    c.moveTo(26, 62);
    c.quadraticCurveTo(28, 26, 50, 20);
    c.quadraticCurveTo(72, 26, 74, 62);
    c.closePath();
    c.fill();
    c.strokeStyle = WHITE;
    c.lineWidth = 2.4;
    for (const x of [38, 50, 62]) line(c, 50, 20, x, 62);
    c.fillStyle = WHITE;
    c.fillRect(46.5, 10, 7, 11);
    c.fillRect(22, 62, 56, 9);
    c.fillStyle = INK;
    c.fillRect(18, 71, 64, 14);
    c.fillStyle = WHITE;
    for (const x of [28, 39, 50, 61, 72]) disc(c, x, 78, 2.4);
  },

  // Berlin: the Brandenburg Gate
  berlin(c) {
    c.fillStyle = INK;
    c.fillRect(19, 36, 62, 9);
    for (const x of [21, 31.8, 42.6, 53.4, 64.2, 75]) c.fillRect(x - 1, 45, 6, 34);
    c.fillRect(16, 79, 68, 5);
    c.fillRect(42, 27, 16, 9);
    c.fillStyle = WHITE;
    poly(c, [44, 27, 50, 18, 56, 27]);
  },

  // Prague: the twin spires of Týn Church
  prague(c, second) {
    c.fillStyle = WHITE;
    c.fillRect(30, 44, 14, 40);
    c.fillRect(56, 44, 14, 40);
    poly(c, [44, 84, 44, 60, 50, 50, 56, 60, 56, 84]);
    c.fillStyle = INK;
    poly(c, [28, 45, 37, 12, 46, 45]);
    poly(c, [54, 45, 63, 12, 72, 45]);
    for (const x of [29, 45, 55, 71]) poly(c, [x - 2.5, 45, x, 32, x + 2.5, 45]);
    arch(c, 50, 84, 3.6, 12);
    c.fillStyle = second;
    disc(c, 50, 64, 3.2);
  },

  // Vienna: the Riesenrad
  vienna(c, second) {
    c.strokeStyle = INK;
    c.lineWidth = 3.4;
    c.beginPath();
    c.arc(50, 46, 25, 0, Math.PI * 2);
    c.stroke();
    c.lineWidth = 1.8;
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      line(c, 50, 46, 50 + Math.cos(a) * 25, 46 + Math.sin(a) * 25);
    }
    c.lineWidth = 3.4;
    line(c, 50, 46, 36, 85);
    line(c, 50, 46, 64, 85);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + Math.PI / 8;
      c.fillStyle = i % 2 ? WHITE : second;
      roundRect(c, 50 + Math.cos(a) * 25 - 3.6, 46 + Math.sin(a) * 25 - 3, 7.2, 6, 1.5);
    }
    c.fillStyle = INK;
    disc(c, 50, 46, 4.2);
  },

  // Copenhagen: the harbour houses of Nyhavn, with a boat
  copenhagen(c, second) {
    c.fillStyle = second;
    c.fillRect(0, 74, 100, 30);
    house(c, 22, 14, 38, accent.coral, "point");
    house(c, 36, 14, 30, WHITE, "point");
    house(c, 50, 14, 36, INK, "point");
    house(c, 64, 14, 32, accent.sunflower, "point");
    c.fillStyle = INK;
    for (const [x, y] of [[26, 52], [31, 52], [40, 46], [45, 46], [68, 48], [73, 48]]) c.fillRect(x, y, 3, 5);
    c.fillStyle = WHITE;
    for (const [x, y] of [[54, 50], [59, 50]]) c.fillRect(x, y, 3, 5);
    c.fillStyle = INK;
    poly(c, [30, 78, 70, 78, 64, 86, 36, 86]);
    c.fillRect(49, 56, 2, 22);
  },

  // Athens: the Parthenon
  athens(c) {
    c.fillStyle = WHITE;
    poly(c, [17, 41, 50, 24, 83, 41]);
    c.fillRect(19, 41, 62, 6);
    for (const x of [22, 32.6, 43.2, 53.8, 64.4, 75]) c.fillRect(x - 1.5, 47, 6, 29);
    c.fillRect(15, 76, 70, 5);
    c.fillRect(11, 81, 78, 5);
  },

  // Budapest: the Parliament dome over the Danube
  budapest(c, second) {
    c.fillStyle = second;
    c.fillRect(0, 80, 100, 24);
    c.fillStyle = INK;
    c.fillRect(18, 60, 64, 21);
    poly(c, [23, 61, 27, 42, 31, 61]);
    poly(c, [69, 61, 73, 42, 77, 61]);
    c.fillRect(49, 14, 2, 18);
    c.fillStyle = accent.coral;
    c.beginPath();
    c.moveTo(38, 61);
    c.quadraticCurveTo(40, 34, 50, 28);
    c.quadraticCurveTo(60, 34, 62, 61);
    c.closePath();
    c.fill();
    c.fillStyle = WHITE;
    for (const x of [24, 32, 40, 50, 60, 68, 76]) arch(c, x, 78, 2.2, 9);
  },

  // Milan: the cathedral's spiky front
  milan(c) {
    c.fillStyle = WHITE;
    poly(c, [18, 85, 18, 62, 50, 32, 82, 62, 82, 85]);
    c.fillStyle = INK;
    for (const [x, base] of [[18, 62], [29, 52], [39.5, 42], [50, 32], [60.5, 42], [71, 52], [82, 62]]) {
      poly(c, [x - 2.6, base + 2, x, base - 17, x + 2.6, base + 2]);
    }
    arch(c, 50, 85, 5, 17);
    arch(c, 33, 85, 3.6, 12);
    arch(c, 67, 85, 3.6, 12);
    disc(c, 50, 57, 4.2);
  },

  // Venice: a gondola by a striped mooring pole
  venice(c, second) {
    c.fillStyle = second;
    c.fillRect(0, 66, 100, 40);
    c.fillStyle = WHITE;
    disc(c, 34, 36, 10);
    c.fillStyle = INK;
    c.beginPath();
    c.moveTo(13, 60);
    c.quadraticCurveTo(48, 88, 86, 58);
    c.lineTo(88, 51);
    c.quadraticCurveTo(50, 77, 16, 53);
    c.closePath();
    c.fill();
    c.fillRect(85, 44, 3, 9);
    c.fillStyle = WHITE;
    c.fillRect(68, 26, 6, 52);
    c.fillStyle = accent.coral;
    for (const y of [26, 38, 50, 62]) c.fillRect(68, y, 6, 6);
  },

  // Munich: the onion domes of the Frauenkirche
  munich(c, second) {
    c.fillStyle = INK;
    c.fillRect(31, 40, 13, 45);
    c.fillRect(56, 40, 13, 45);
    poly(c, [44, 85, 44, 64, 50, 56, 56, 64, 56, 85]);
    c.fillStyle = second;
    disc(c, 37.5, 35, 8);
    disc(c, 62.5, 35, 8);
    c.fillStyle = INK;
    c.fillRect(36.6, 20, 1.8, 9);
    c.fillRect(61.6, 20, 1.8, 9);
    c.fillStyle = WHITE;
    for (const x of [35.8, 60.8]) for (const y of [48, 60, 72]) c.fillRect(x, y, 3.4, 6);
  },

  // Brussels: the Atomium
  brussels(c) {
    const balls: [number, number][] = [[50, 20], [28, 35], [72, 35], [50, 50], [28, 65], [72, 65], [50, 80]];
    c.strokeStyle = INK;
    c.lineWidth = 3;
    for (const [x, y] of balls) line(c, 50, 50, x, y);
    for (const [a, b] of [[0, 1], [0, 2], [1, 4], [2, 5], [4, 6], [5, 6]]) line(c, balls[a][0], balls[a][1], balls[b][0], balls[b][1]);
    for (const [x, y] of balls) {
      c.fillStyle = INK;
      disc(c, x, y, 8);
      c.fillStyle = WHITE;
      disc(c, x, y, 5.6);
    }
  },

  // Stockholm: three crowns
  stockholm(c) {
    for (const [x, y] of [[34, 38], [66, 38], [50, 66]]) {
      c.fillStyle = WHITE;
      poly(c, [x - 13, y + 9, x - 13, y - 5, x - 6.5, y + 1, x, y - 10, x + 6.5, y + 1, x + 13, y - 5, x + 13, y + 9]);
      c.fillStyle = INK;
      c.fillRect(x - 13, y + 5, 26, 4);
      for (const dx of [-13, 0, 13]) disc(c, x + dx, y - (dx === 0 ? 11.5 : 6.5), 2.4);
    }
  },

  // Seville: the Giralda tower between orange trees
  seville(c, second) {
    c.fillStyle = WHITE;
    c.fillRect(41, 38, 18, 47);
    c.fillRect(44.5, 25, 11, 14);
    c.fillStyle = INK;
    poly(c, [45, 25, 50, 12, 55, 25]);
    for (const y of [46, 58, 70]) arch(c, 50, y + 7, 3, 9);
    arch(c, 50, 37, 2.2, 7);
    c.fillRect(25, 72, 2.4, 13);
    c.fillRect(72.6, 72, 2.4, 13);
    c.fillStyle = second;
    disc(c, 26.2, 66, 8);
    disc(c, 73.8, 66, 8);
  },

  // Porto: the Dom Luís I bridge over the Douro
  porto(c, second) {
    c.fillStyle = second;
    c.fillRect(0, 76, 100, 30);
    c.strokeStyle = INK;
    c.lineWidth = 4.2;
    c.beginPath();
    c.moveTo(13, 77);
    c.quadraticCurveTo(50, 22, 87, 77);
    c.stroke();
    c.fillStyle = INK;
    c.fillRect(8, 38, 84, 4.4);
    c.fillRect(8, 62, 84, 3);
    c.lineWidth = 1.8;
    for (const x of [22, 31, 40, 50, 60, 69, 78]) {
      // from the top deck down to the arch
      const t = (x - 13) / 74;
      const archY = 77 - 4 * 27.5 * t * (1 - t) * 1;
      line(c, x, 42, x, Math.max(42, archY));
    }
  },

  // Nice: a palm, the sun and the sea
  nice(c, second) {
    c.fillStyle = second;
    c.fillRect(0, 70, 100, 34);
    c.fillStyle = WHITE;
    disc(c, 68, 36, 10.5);
    c.strokeStyle = INK;
    c.lineCap = "round";
    c.lineWidth = 4.4;
    c.beginPath();
    c.moveTo(41, 85);
    c.quadraticCurveTo(46, 62, 38, 42);
    c.stroke();
    c.lineWidth = 4;
    for (const [x, y, cx, cy] of [[18, 40, 28, 30], [22, 56, 28, 42], [40, 22, 36, 30], [58, 34, 50, 32], [56, 52, 50, 40]]) {
      c.beginPath();
      c.moveTo(38, 42);
      c.quadraticCurveTo(cx, cy, x, y);
      c.stroke();
    }
  },

  // Kraków: the uneven towers of St. Mary's
  krakow(c, second) {
    c.fillStyle = INK;
    c.fillRect(30, 36, 13, 49);
    poly(c, [28, 37, 36.5, 9, 45, 37]);
    c.fillRect(57, 48, 13, 37);
    c.fillStyle = second;
    disc(c, 63.5, 44, 8);
    c.fillStyle = INK;
    c.fillRect(62.6, 28, 1.8, 10);
    c.fillStyle = WHITE;
    poly(c, [43, 85, 43, 62, 50, 54, 57, 62, 57, 85]);
    c.fillStyle = INK;
    arch(c, 50, 85, 3.4, 12);
    c.fillStyle = WHITE;
    for (const y of [46, 60]) c.fillRect(34.8, y, 3.4, 7);
    c.fillRect(61.8, 58, 3.4, 7);
  },

  // Zurich: the Grossmünster towers, the lake and the Alps
  zurich(c, second) {
    c.fillStyle = WHITE;
    poly(c, [8, 82, 30, 44, 46, 66, 66, 38, 92, 82]);
    c.fillStyle = second;
    c.fillRect(0, 80, 100, 24);
    c.fillStyle = INK;
    c.fillRect(37, 48, 10, 33);
    c.fillRect(53, 48, 10, 33);
    c.fillRect(47, 60, 6, 21);
    disc(c, 42, 46, 5.6);
    disc(c, 58, 46, 5.6);
    c.fillRect(41.2, 32, 1.6, 10);
    c.fillRect(57.2, 32, 1.6, 10);
    c.fillStyle = WHITE;
    for (const x of [40.4, 56.4]) c.fillRect(x, 56, 3.2, 6);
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

function line(c: Ctx, x1: number, y1: number, x2: number, y2: number) {
  c.beginPath();
  c.moveTo(x1, y1);
  c.lineTo(x2, y2);
  c.stroke();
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
