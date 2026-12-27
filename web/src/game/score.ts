/** Corner Bloom for the calm modes, and the scripted Bound ladder. Untimed, and worked out only when somebody looks. */
import { ringOf, type Mode, type Tile, type TileSet } from "./engine";
import { LADDER, bloomRule } from "./scoring/index.mjs";

export const CALM: readonly Mode[] = ["Free-Lay", "Grow", "Bound", "Locked"];
export const scored = (m: Mode) => m === "Shatter" || CALM.includes(m);
/** What the board looked like when it opened, and the total once a silhouette is solved. */
export interface Bloom { opening: Tile[]; frozen: number | null }
export interface BloomView { total: number; kinds: [string, number][]; frozen: boolean }

const parts = (set: TileSet, tiles: Tile[]) => tiles.map((t) => ({ id: t.id, polygon: ringOf(set, t) }));
const baselines = new WeakMap<Tile[], number>(), views = new WeakMap<Tile[], { opening: Tile[]; total: number; kinds: [string, number][] }>();
export function bloomView(set: TileSet, tiles: Tile[], b: Bloom): BloomView {
  let v = views.get(tiles);
  if (!v || v.opening !== b.opening) {
    let base = baselines.get(b.opening);
    if (base === undefined) { base = bloomRule.open(parts(set, b.opening)); baselines.set(b.opening, base); }
    const { total, kinds } = bloomRule.evaluate(parts(set, tiles), base);
    v = { opening: b.opening, total, kinds: Object.entries(kinds).sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1)) };
    views.set(tiles, v);
  }
  return { total: b.frozen ?? v.total, kinds: v.kinds, frozen: b.frozen !== null };
}
/** A solved silhouette keeps its bloom, raised by the set's ladder factor. */
export const solvedTotal = (set: TileSet, tiles: Tile[], b: Bloom) => Math.floor((bloomView(set, tiles, { ...b, frozen: null }).total * ladder(set.index).factorPermille) / 1000);

export const ladder = (setIndex: number) => LADDER[setIndex]!;
/** The brief's five sleepers. Four measured tier 4. Truncated hexagonal (23) has no benchmark run yet, so it is marked but not given a tier. */
export const SLEEPERS: readonly number[] = [28, 39, 24, 22, 23];
export function tierLabel(setIndex: number): string | null {
  const { tier } = ladder(setIndex), sleeper = SLEEPERS.includes(setIndex);
  return tier === null ? (sleeper ? "Sleeper, no tier yet" : null) : sleeper ? `Tier ${tier} sleeper` : `Tier ${tier}`;
}
