import { accent, airmail, surface, type AccentName } from "@/design/tokens";

/**
 * Draws a die-cut city sticker: bold flat shapes, thick white border.
 * The motif and second color are picked from the city's name, so every city
 * gets its own sticker and always the same one.
 */
export function drawSticker(ctx: CanvasRenderingContext2D, size: number, cityId: string, main: AccentName) {
  const c = size / 2;
  const seed = hashInt(cityId);
  const names = Object.keys(accent) as AccentName[];
  const others = names.filter((n) => n !== main);
  const second = accent[others[seed % others.length]];
  const ink = surface.day.ink;

  ctx.clearRect(0, 0, size, size);

  // Die-cut border with a hairline edge so it reads on pale land.
  ctx.fillStyle = "rgba(23, 32, 51, 0.16)";
  disc(ctx, c, c + size * 0.012, size * 0.485);
  ctx.fillStyle = airmail.white;
  disc(ctx, c, c, size * 0.48);

  ctx.save();
  ctx.beginPath();
  ctx.arc(c, c, size * 0.39, 0, Math.PI * 2);
  ctx.clip();

  ctx.fillStyle = accent[main];
  ctx.fillRect(0, 0, size, size);

  const u = size / 100; // draw in a 100-unit box
  ctx.fillStyle = second;
  ctx.strokeStyle = ink;
  ctx.lineJoin = "round";

  switch (seed % 5) {
    case 0: {
      // Castle on a hill
      ctx.beginPath();
      ctx.ellipse(c, 92 * u, 52 * u, 30 * u, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = ink;
      ctx.fillRect(34 * u, 40 * u, 32 * u, 26 * u);
      for (const x of [30, 44, 58]) ctx.fillRect(x * u, 30 * u, 10 * u, 14 * u);
      ctx.fillStyle = accent[main];
      arch(ctx, 50 * u, 66 * u, 6 * u, 12 * u);
      break;
    }
    case 1: {
      // Sun over water
      disc(ctx, c, 44 * u, 19 * u);
      ctx.fillStyle = ink;
      for (let i = 0; i < 3; i++) wave(ctx, 66 * u + i * 9 * u, u, size);
      break;
    }
    case 2: {
      // Arches
      ctx.fillRect(0, 64 * u, size, 40 * u);
      ctx.fillStyle = ink;
      for (const x of [28, 50, 72]) arch(ctx, x * u, 66 * u, 8 * u, 26 * u);
      break;
    }
    case 3: {
      // Peaks
      ctx.fillStyle = ink;
      tri(ctx, 20 * u, 80 * u, 44 * u, 34 * u, 68 * u, 80 * u);
      ctx.fillStyle = second;
      tri(ctx, 44 * u, 80 * u, 64 * u, 46 * u, 86 * u, 80 * u);
      break;
    }
    default: {
      // Tower and moon
      disc(ctx, 68 * u, 36 * u, 10 * u);
      ctx.fillStyle = ink;
      ctx.fillRect(40 * u, 34 * u, 14 * u, 50 * u);
      tri(ctx, 36 * u, 36 * u, 47 * u, 20 * u, 58 * u, 36 * u);
    }
  }
  ctx.restore();
}

function disc(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function arch(ctx: CanvasRenderingContext2D, x: number, base: number, halfW: number, h: number) {
  ctx.beginPath();
  ctx.moveTo(x - halfW, base);
  ctx.lineTo(x - halfW, base - h + halfW);
  ctx.arc(x, base - h + halfW, halfW, Math.PI, 0);
  ctx.lineTo(x + halfW, base);
  ctx.closePath();
  ctx.fill();
}

function tri(ctx: CanvasRenderingContext2D, ...p: number[]) {
  ctx.beginPath();
  ctx.moveTo(p[0], p[1]);
  ctx.lineTo(p[2], p[3]);
  ctx.lineTo(p[4], p[5]);
  ctx.closePath();
  ctx.fill();
}

function wave(ctx: CanvasRenderingContext2D, y: number, u: number, size: number) {
  ctx.beginPath();
  ctx.moveTo(0, y);
  for (let x = 0; x <= size; x += 2 * u) ctx.lineTo(x, y + Math.sin(x / (5 * u)) * 2.2 * u);
  ctx.lineTo(size, y + 4.5 * u);
  for (let x = size; x >= 0; x -= 2 * u) ctx.lineTo(x, y + 4.5 * u + Math.sin(x / (5 * u)) * 2.2 * u);
  ctx.closePath();
  ctx.fill();
}

function hashInt(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
