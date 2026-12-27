/** One board, one hash, however it was laid. Real placements carry a little drift, so these boards are laid through the game's own snapping. */
import { expect, it } from "vitest";
import { SETS, loadSet, mk, refTile, snaps, spreadFrom, type Tile } from "../src/game/engine";
import { tileHash } from "../src/game/receipt";
import { prng, shuffled } from "../src/game/seed";

/** Lay the first `size` tiles of a set in a shuffled order, each against tiles already down. */
function laid(ix: number, size: number, order: number): Tile[] {
  const set = loadSet(ix), want = spreadFrom(set, 0, size).map((i) => refTile(set, i)), out = [mk(want[0]!)];
  let todo = shuffled(want.slice(1), prng(order * 97 + ix));
  while (todo.length) {
    let next: Tile | undefined;
    for (const t of todo) {
      if (!out.some((o) => Math.hypot(o.x - t.x, o.y - t.y) < 160)) continue;
      const p = snaps(set, out, { proto: t.proto, deg: t.deg, flip: t.flip }, { near: [t.x, t.y], limit: 6, edges: 12 }).find((q) => Math.hypot(q.x - t.x, q.y - t.y) < 0.2 && Math.abs(((q.deg - t.deg + 540) % 360) - 180) < 0.2);
      if (p) { out.push(mk(p)); next = t; break; }
    }
    if (!next) throw new Error(`${SETS[ix - 1]!.name}: ${todo.length} tiles have no place`);
    todo = todo.filter((t) => t !== next);
  }
  return out;
}
const hashes = (ix: number, size: number, orders: number) => new Set([tileHash(spreadFrom(loadSet(ix), 0, size).map((i) => refTile(loadSet(ix), i))), ...Array.from({ length: orders }, (_, o) => tileHash(laid(ix, size, o)))]).size;

it.each(SETS.map((s) => [s.index, s.name] as const))("%i %s: 14 tiles laid in four orders give the hash of the reference board", (ix) => { expect(hashes(ix, 14, 4)).toBe(1); });
// These two drift most. In hundredths of a unit, full boards of both had more than one hash.
it.each([[9, "Heptagonal"], [38, "Hendecagonal"]] as [number, string][])("%i %s: so do full boards of 128", (ix) => { expect(hashes(ix, 128, 3)).toBe(1); }, 60000);
