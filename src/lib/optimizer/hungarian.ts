/**
 * Hungarian algorithm (Kuhn-Munkres with potentials), O(rows^2 * cols).
 *
 * Given a cost for every row/column pair, finds the one-to-one pairing with
 * the lowest total cost. Needs at least as many columns as rows.
 * Returns, for each row, the column it was paired with.
 */
export function hungarian(cost: number[][]): number[] {
  const n = cost.length;
  if (n === 0) return [];
  const m = cost[0].length;
  if (m < n) throw new Error("hungarian: needs at least as many columns as rows");

  // 1-indexed, with a virtual row and column 0, as in the classic formulation.
  const u = new Float64Array(n + 1);
  const v = new Float64Array(m + 1);
  const pair = new Int32Array(m + 1); // row matched to each column
  const way = new Int32Array(m + 1);

  for (let i = 1; i <= n; i++) {
    pair[0] = i;
    let j0 = 0;
    const minv = new Float64Array(m + 1).fill(Infinity);
    const used = new Uint8Array(m + 1);
    do {
      used[j0] = 1;
      const i0 = pair[j0];
      let delta = Infinity;
      let j1 = 0;
      for (let j = 1; j <= m; j++) {
        if (used[j]) continue;
        const cur = cost[i0 - 1][j - 1] - u[i0] - v[j];
        if (cur < minv[j]) {
          minv[j] = cur;
          way[j] = j0;
        }
        if (minv[j] < delta) {
          delta = minv[j];
          j1 = j;
        }
      }
      for (let j = 0; j <= m; j++) {
        if (used[j]) {
          u[pair[j]] += delta;
          v[j] -= delta;
        } else {
          minv[j] -= delta;
        }
      }
      j0 = j1;
    } while (pair[j0] !== 0);
    do {
      const j1 = way[j0];
      pair[j0] = pair[j1];
      j0 = j1;
    } while (j0 !== 0);
  }

  const result = new Array<number>(n).fill(-1);
  for (let j = 1; j <= m; j++) if (pair[j] !== 0) result[pair[j] - 1] = j - 1;
  return result;
}

/** Stands in for "this pairing is not allowed". Far above any real score. */
const FORBIDDEN = 1e6;

/**
 * Picks the pairing with the highest total score.
 * `score[row][col]` is how good that pairing is, or null if it is not allowed.
 * A row may stay unpaired (returned as -1) when nothing allowed is left for it;
 * any allowed pairing with a positive score beats leaving a row empty.
 */
export function assignMax(score: (number | null)[][]): number[] {
  const n = score.length;
  if (n === 0) return [];
  const m = score[0].length;
  // One spare "leave it empty" column per row, so a solution always exists.
  const cost = score.map((row) => [
    ...row.map((s) => (s === null ? FORBIDDEN : -s)),
    ...new Array<number>(n).fill(0),
  ]);
  return hungarian(cost).map((col, row) => (col < m && score[row][col] !== null ? col : -1));
}
