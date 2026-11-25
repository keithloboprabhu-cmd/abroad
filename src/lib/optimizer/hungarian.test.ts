import { describe, expect, it } from "vitest";
import { assignMax, hungarian } from "./hungarian";

/** Tries every pairing. Only usable for tiny inputs, which is all a test needs. */
function bruteForceMin(cost: number[][]): number {
  const n = cost.length;
  const m = cost[0].length;
  let best = Infinity;
  const used = new Array(m).fill(false);
  const go = (row: number, sum: number) => {
    if (sum >= best) return;
    if (row === n) {
      best = sum;
      return;
    }
    for (let c = 0; c < m; c++) {
      if (used[c]) continue;
      used[c] = true;
      go(row + 1, sum + cost[row][c]);
      used[c] = false;
    }
  };
  go(0, 0);
  return best;
}

/** Small deterministic random generator so failures can be reproduced. */
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

describe("hungarian", () => {
  it("solves a known 3x3", () => {
    const cost = [
      [4, 1, 3],
      [2, 0, 5],
      [3, 2, 2],
    ];
    const pick = hungarian(cost);
    expect(pick).toEqual([1, 0, 2]);
    expect(pick.reduce((s, c, r) => s + cost[r][c], 0)).toBe(5);
  });

  it("gives each row a different column", () => {
    const rand = rng(7);
    const cost = Array.from({ length: 6 }, () => Array.from({ length: 9 }, () => rand() * 100));
    const pick = hungarian(cost);
    expect(new Set(pick).size).toBe(6);
    expect(pick.every((c) => c >= 0 && c < 9)).toBe(true);
  });

  it("matches brute force on random square and wide matrices", () => {
    const rand = rng(42);
    for (let trial = 0; trial < 200; trial++) {
      const n = 1 + Math.floor(rand() * 5);
      const m = n + Math.floor(rand() * 3);
      const cost = Array.from({ length: n }, () => Array.from({ length: m }, () => Math.round(rand() * 50)));
      const pick = hungarian(cost);
      const total = pick.reduce((s, c, r) => s + cost[r][c], 0);
      expect(total).toBe(bruteForceMin(cost));
    }
  });

  it("handles empty input and rejects too few columns", () => {
    expect(hungarian([])).toEqual([]);
    expect(() => hungarian([[1], [2]])).toThrow();
  });
});

describe("assignMax", () => {
  it("maximizes the total score", () => {
    const score = [
      [0.9, 0.8],
      [0.85, 0.1],
    ];
    // Greedy would take 0.9 then 0.1 (total 1.0); the best is 0.8 + 0.85.
    expect(assignMax(score)).toEqual([1, 0]);
  });

  it("never uses a forbidden pairing and leaves the row empty instead", () => {
    expect(assignMax([[null, 0.5], [null, 0.9]])).toEqual([-1, 1]);
    expect(assignMax([[null], [null]])).toEqual([-1, -1]);
  });

  it("copes with more rows than columns", () => {
    const pick = assignMax([[0.2], [0.9], [0.5]]);
    expect(pick).toEqual([-1, 0, -1]);
  });

  it("copes with no columns at all", () => {
    expect(assignMax([[], []])).toEqual([-1, -1]);
  });
});
