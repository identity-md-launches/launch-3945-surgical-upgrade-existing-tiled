// scoring/bloom.mjs
// Bloom rule: the turn's score is how far the board's bloom potential rose above the
// potential it was opened with. Potential comes from scoring/geometry.mjs (closed corners
// grouped by kind, V = [0,30,40,50,55,60,65], flat after 6).
// No time, ledger, joint or per-tap bonus. Usage:
//   const B0 = bloomRule.open(tiles);
//   const { total, P, kinds } = bloomRule.evaluate(tiles, B0);

import { bloomPotential } from './geometry.mjs';

export const bloomRule = Object.freeze({
  /** Baseline B0 for an imported or newly opened board. */
  open(tiles) {
    return bloomPotential(tiles).P;
  },
  /** total = max(0, P - B0). */
  evaluate(tiles, B0) {
    if (typeof B0 !== 'number' || !Number.isFinite(B0)) throw new TypeError('bloomRule.evaluate: B0 must be a finite number');
    const { P, kinds } = bloomPotential(tiles);
    return { total: Math.max(0, P - B0), P, kinds };
  },
});
