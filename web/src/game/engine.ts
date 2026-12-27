/** Placement rules shared by every plane mode. No React, no drawing. */
import { loadSet, SETS, TOL, type TileSet } from "../geo/catalog";
import { area, body, boundary, contained, dist, inside, norm360, overlaps, place, shared, silhouette, sub, type Body, type Pose, type Pt, type Ring } from "../geo/poly";
import { prng, shuffled } from "./seed";

export const MODES = ["Free-Lay", "Grow", "Fill", "Bound", "Stepped", "Clear", "Shatter", "Follow", "Locked"] as const;
export type Mode = (typeof MODES)[number];
export const MODE_HELP: Record<Mode, string> = {
  "Free-Lay": "Pick a piece, then tap a side to lay it. Pieces snap edge to edge.",
  Grow: "Tap an outline to lay the tile that belongs there.",
  Fill: "Tap the plane and tiles spread from that spot, up to 128.",
  Bound: "Fill the silhouette exactly, with nothing outside it.",
  Stepped: "Build the tiling one tile at a time, forward or back.",
  Clear: "Tap a tile to clear every joined tile with its number. Use few taps.",
  Shatter: "Tap a tile to break it and its neighbours. Big breaks that leave no islands score most.",
  Follow: "Watch the tiles light up, then tap them in the same order.",
  Locked: "Each piece arrives at a fixed angle. Find a side where it fits.",
};
export const BUILD_MODES: readonly Mode[] = ["Free-Lay", "Grow", "Fill", "Stepped"];
export interface Tile extends Pose { id: number; ref: number; c: number }
export interface Hand { proto: number; deg: number; flip: boolean }

/** How far a corner may sit from a minted level's rounded outline. */
const LOOSE = 1.2;
const bodies = new WeakMap<object, Body>(), loosened = new WeakMap<Body, Body>();
const looser = (b: Body) => { let l = loosened.get(b); if (!l) { l = body(b.ring, LOOSE); loosened.set(b, l); } return l; };
export const ringOf = (set: TileSet, p: Pose) => bodyOf(set, p).ring;
export function bodyOf(set: TileSet, p: Pose): Body {
  let b = bodies.get(p);
  if (!b) { b = body(place(set.outlines[p.proto]!, p), TOL); bodies.set(p, b); }
  return b;
}
let nextId = 1;
export const hash = (n: number) => { let x = ((n + 1) * 2654435761) >>> 0; x ^= x >>> 15; x = Math.imul(x, 2246822519) >>> 0; return (x ^ (x >>> 13)) >>> 0; };
export const mk = (p: Pose, ref = -1): Tile => ({ proto: p.proto, x: p.x, y: p.y, deg: p.deg, flip: p.flip, id: nextId++, ref, c: hash(ref < 0 ? nextId : ref) % 4 });
export const refTile = (set: TileSet, i: number) => mk(set.ref[i]!, i);
export const aligned = (tiles: Tile[]) => tiles.length > 0 && tiles.every((t) => t.ref >= 0);

/** Reference tiles that touch the laid ones, nearest to the middle first. */
export function openRef(set: TileSet, tiles: Tile[]): number[] {
  const have = new Set(tiles.map((t) => t.ref)), out = new Set<number>();
  for (const i of have) for (const n of set.near[i] ?? []) if (!have.has(n)) out.add(n);
  return [...out].sort((a, b) => a - b);
}
/** The first `n` reference tiles reached outward from one of them. */
export function spreadFrom(set: TileSet, from: number, n: number, have = new Set<number>()): number[] {
  const o = set.ref[from]!, heap = [from], seen = new Set(heap), out: number[] = [];
  while (heap.length && out.length < n) {
    heap.sort((a, b) => Math.hypot(set.ref[a]!.x - o.x, set.ref[a]!.y - o.y) - Math.hypot(set.ref[b]!.x - o.x, set.ref[b]!.y - o.y));
    const i = heap.shift()!;
    if (!have.has(i)) out.push(i);
    for (const k of set.near[i]!) if (!seen.has(k)) { seen.add(k); heap.push(k); }
  }
  return out;
}

const canonical = (set: TileSet, proto: number, deg: number, slack: number) => {
  const d = norm360(deg);
  for (const a of set.angles[proto]!) for (const s of [0, 180]) { const e = Math.abs(((d - a - s + 540) % 360) - 180); if (e < slack) return norm360(a + s); }
  return d;
};
/** `exact` marks a silhouette cut from this set's own tiling. A minted level is stored in whole units, so its fit needs some give. */
export interface Region { ring: Ring; area: number; exact?: boolean }
export interface SnapOptions { near?: Pt; region?: Region | null; fixed?: boolean; limit?: number; edges?: number }
/** Every way the piece meets an open side without overlapping, best first. */
export function snaps(set: TileSet, tiles: Tile[], hand: Hand, o: SnapOptions = {}): Pose[] {
  const loose = !!o.region && !o.region.exact, tol = loose ? LOOSE : TOL, proto = set.outlines[hand.proto]!;
  const laid = tiles.map((t) => bodyOf(set, t)), sides: { a: Pt; b: Pt; ends?: boolean }[] = [];
  for (const e of boundary(laid.map((b) => b.ring), loose ? 2.5 : 0.2).open.values()) sides.push({ a: e.b, b: e.a });
  if (o.region) o.region.ring.forEach((a, i, r) => sides.push({ a, b: r[(i + 1) % r.length]!, ends: true }));
  const mid = (s: { a: Pt; b: Pt }): Pt => [(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2];
  if (o.near) sides.sort((s, t) => dist(mid(s), o.near!) - dist(mid(t), o.near!));
  const base = place(proto, { proto: 0, x: 0, y: 0, deg: 0, flip: hand.flip }), out: { p: Pose; cost: number }[] = [], seen = new Set<string>();
  for (const s of sides.slice(0, o.edges ?? 28)) {
    const sd = sub(s.b, s.a), sl = Math.hypot(...sd);
    base.forEach((u, i) => {
      const v = base[(i + 1) % base.length]!, d = sub(v, u), l = Math.hypot(...d);
      if (s.ends ? l > sl + tol * 1.5 : Math.abs(l - sl) > tol * 2) return;
      const raw = ((Math.atan2(sd[1], sd[0]) - Math.atan2(d[1], d[0])) * 180) / Math.PI, deg = canonical(set, hand.proto, raw, loose ? 2 : 0.01);
      if (o.fixed && Math.abs(((deg - hand.deg + 540) % 360) - 180) > 0.05) return;
      const a = (deg * Math.PI) / 180, turn = (p: Pt): Pt => [Math.cos(a) * p[0] - Math.sin(a) * p[1], Math.sin(a) * p[0] + Math.cos(a) * p[1]];
      const spots: Pt[] = [sub(s.a, turn(u))];
      if (s.ends && sl - l > tol * 2) spots.push(sub(s.b, turn(v)));
      for (const at of spots) {
        const p: Pose = { proto: hand.proto, x: at[0], y: at[1], deg, flip: hand.flip }, k = `${Math.round(p.x)},${Math.round(p.y)},${Math.round(deg)}`;
        if (seen.has(k)) continue;
        seen.add(k);
        const turnCost = o.fixed ? 0 : Math.min(30, Math.abs(((deg - hand.deg + 540) % 360) - 180) * 0.6);
        out.push({ p, cost: (o.near ? dist(at, o.near) : Math.hypot(...at)) + turnCost });
      }
    });
  }
  out.sort((a, b) => a.cost - b.cost);
  const good: Pose[] = [];
  for (const { p } of out) {
    if (fits(set, laid, p, o.region ?? null)) good.push(p);
    if (good.length >= (o.limit ?? 1)) break;
  }
  return good;
}
export function fits(set: TileSet, laid: Body[], p: Pose, region: Region | null) {
  const loose = !!region && !region.exact, tol = loose ? LOOSE : TOL, b = loose ? body(bodyOf(set, p).ring, tol) : bodyOf(set, p);
  if (region && !contained(b, region.ring, tol)) return false;
  return !laid.some((q) => overlaps(b, loose ? looser(q) : q, tol));
}
export const hands = (set: TileSet): Hand[] => set.outlines.flatMap((_, proto) => (set.mirrors ? [false, true] : [false]).map((flip) => ({ proto, deg: 0, flip })));
/** A piece and angle that still fits somewhere. Nothing means every open side was tried with every piece and the plane is blocked. */
export function deal(set: TileSet, tiles: Tile[], rnd: () => number): Hand | null {
  const c = tiles[Math.floor(rnd() * tiles.length)]!, near: Pt = [c.x + (rnd() - 0.5) * 200, c.y + (rnd() - 0.5) * 200];
  for (const h of shuffled(hands(set), rnd)) {
    const s = snaps(set, tiles, h, { near, limit: 4, edges: Infinity });
    if (s.length) { const p = s[Math.floor(rnd() * s.length)]!; return { proto: p.proto, deg: p.deg, flip: p.flip }; }
  }
  return null;
}
/** Deals start from one of the inner reference tiles, so 48 of them never reach the ragged edge of the patch. */
export const DEAL_FROM = 120;
export function dealt(set: TileSet, n: number, seed: number): Tile[] {
  const from = Math.floor(prng(seed)() * Math.min(DEAL_FROM, set.ref.length));
  return spreadFrom(set, from, n).map((k) => refTile(set, k));
}
export const tileAt = (set: TileSet, tiles: Tile[], p: Pt) => tiles.findIndex((t) => inside(p, ringOf(set, t)));
export const neighbours = (set: TileSet, tiles: Tile[], i: number) => [...boundary(tiles.map((t) => ringOf(set, t)), 0.2).near[i]!];
export function sameGroup(set: TileSet, tiles: Tile[], i: number) {
  const near = boundary(tiles.map((t) => ringOf(set, t)), 0.2).near, seen = new Set([i]), queue = [i];
  for (const q of queue) for (const n of near[q]!) if (!seen.has(n) && tiles[n]!.c === tiles[i]!.c) { seen.add(n); queue.push(n); }
  return seen;
}
export const asRegion = (ring: Ring): Region => ({ ring, area: Math.abs(area(ring)) });
/** A silhouette cut from the reference tiling, so it always has a solution. */
export function puzzle(set: TileSet, size: number, rnd: () => number): Region {
  for (let i = 0; i < 40; i++) {
    const ids = spreadFrom(set, Math.floor(rnd() * 60), size), s = silhouette(ids.map((k) => place(set.outlines[set.ref[k]!.proto]!, set.ref[k]!)), 0.2);
    if (s.ring) return { ...asRegion(s.ring), exact: true };
  }
  return { ...asRegion(place(set.outlines[set.ref[0]!.proto]!, set.ref[0]!)), exact: true };
}
const areaOf = (set: TileSet, t: Pose) => Math.abs(area(set.outlines[t.proto]!));
export const FULL = 0.995;
/**
 * How well tiles fill a silhouette. A win needs every tile wholly inside and at least 99.5% covered.
 * Cut silhouettes are measured: area inside the outline, less any overlap. Minted levels were rounded to whole units, which
 * moves their area a little, so they get that rounding back, but never as much as half of the smallest tile.
 */
export function fillOf(set: TileSet, tiles: Tile[], r: Region): { coverage: number; inside: boolean; solved: boolean } {
  if (!tiles.length) return { coverage: 0, inside: true, solved: false };
  const bs = tiles.map((t) => bodyOf(set, t));
  if (!r.exact) {
    const missing = r.area - tiles.reduce((n, t) => n + areaOf(set, t), 0), chords = r.ring.reduce((n, _, i, a) => n + dist(a[(i + 1) % a.length]!, a[(i - 1 + a.length) % a.length]!) ** 2, 0);
    const give = Math.min(3 * 0.29 * 0.5 * Math.sqrt(chords), 0.5 * Math.min(...set.outlines.map((o) => Math.abs(area(o))))), within = bs.every((b) => contained(looser(b), r.ring, LOOSE));
    return { coverage: Math.min(1, 1 - missing / r.area), inside: within, solved: within && missing <= (1 - FULL) * r.area + give };
  }
  let sum = 0, within = true;
  bs.forEach((b, i) => {
    const kept = shared(b.ring, r.ring);
    if (areaOf(set, tiles[i]!) - kept > 0.5 || !contained(b, r.ring, TOL)) within = false;
    sum += kept;
    for (let k = 0; k < i; k++) if (dist(b.c, bs[k]!.c) < b.r + bs[k]!.r) sum -= shared(b.ring, bs[k]!.ring);
  });
  const coverage = Math.max(0, Math.min(1, sum / r.area));
  return { coverage, inside: within, solved: within && coverage >= FULL };
}
export { loadSet, SETS };
export type { TileSet };
