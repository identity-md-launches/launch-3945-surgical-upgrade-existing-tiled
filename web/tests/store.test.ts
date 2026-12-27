/** The four engine fixes, played through the store the way the page plays it. */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { SETS, asRegion, dealt, fillOf, hands, loadSet, mk, puzzle, refTile, snaps, spreadFrom, type Region, type Tile } from "../src/game/engine";
import { packRing, toLevel, unpackRing } from "../src/geo/codec";
import { area, place } from "../src/geo/poly";
import { prng } from "../src/game/seed";

const S = Math.sqrt(2600) * 0.9;
vi.stubGlobal("window", globalThis);
let g: typeof import("../src/game/store");
beforeAll(async () => { g = await import("../src/game/store"); g.set({ muted: true }); });
beforeEach(() => { vi.useFakeTimers(); });
const key = (t: { x: number; y: number }) => `${Math.round(t.x)},${Math.round(t.y)}`;
const ids = () => g.get().tiles.map(key).join(" ");

describe("(a) every open side is tried", () => {
  it("lists more than the old 40 places, and one for every side that takes the piece", () => {
    g.setSet(20); g.setMode("Free-Lay"); g.set({ tiles: spreadFrom(loadSet(20), 0, 120).map((i) => refTile(loadSet(20), i)) });
    const n = g.targets().length; expect(n).toBeGreaterThan(40); expect(g.targets()).toBe(g.targets()); expect(n).toBe(new Set(g.targets().map((t) => t.kind === "add" && key(t.pose))).size);
  });
  it("finds the one side that takes a fixed piece when it is past the old 120-side cut-off", () => {
    // A tower of 70 squares has 142 open sides. A triangle at this angle fits only the last one, on top.
    const set = loadSet(28), sq = set.outlines.findIndex((o) => o.length === 4), base = set.ref.find((p) => p.proto === sq)!, r = place(set.outlines[sq]!, { ...base, x: 0, y: 0 }), up = [r[1]![0] - r[0]![0], r[1]![1] - r[0]![1]] as const;
    const tower = Array.from({ length: 70 }, (_, i) => mk({ ...base, x: i * up[0], y: i * up[1] })), old = { fixed: true, limit: 40, edges: 120 };
    const hand = [...Array(24)].flatMap((_, k) => [{ proto: 1 - sq, deg: k * 15, flip: false }]).find((h) => { const p = snaps(set, tower, h, { fixed: true, limit: Infinity, edges: Infinity }); return p.length === 1 && Math.hypot(p[0]!.x, p[0]!.y) > 69 * S; })!;
    expect(hand).toBeTruthy(); expect(snaps(set, tower, hand, old)).toHaveLength(0);
    g.setMode("Grow"); g.setSet(28); g.setMode("Locked"); g.set({ tiles: tower, hand }); expect(g.targets()).toHaveLength(1); g.moveCursor(1); expect(g.get().status).not.toMatch(/does not fit/);
  });
  it("only calls Locked blocked when no piece fits any side at any angle", () => {
    for (const ix of [5, 22, 28]) {
      g.setMode("Grow"); g.setSet(ix); g.setMode("Locked");
      for (let k = 0; k < 40 && !g.get().blocked; k++) { const t = g.targets(); expect(t.length, `${SETS[ix - 1]!.name}: a dealt piece has a place`).toBeGreaterThan(0); g.act(t[(k * 7) % t.length]!); }
      if (g.get().blocked) for (const h of hands(loadSet(ix))) expect(snaps(loadSet(ix), g.get().tiles, h, { limit: 1, edges: Infinity })).toHaveLength(0);
    }
  });
});
describe("(b) a silhouette is won only when it is filled", () => {
  const cut = (ix: number, seed: number) => { const set = loadSet(ix); let first = -1; const rnd = prng(seed), region = puzzle(set, 8, () => { const v = rnd(); first = Math.floor(v * 60); return v; }); return { set, region, tiles: spreadFrom(set, first, 8).map((i) => refTile(set, i)) }; };
  const oldRule = (set: ReturnType<typeof loadSet>, tiles: Tile[], r: Region) => tiles.reduce((n, t) => n + Math.abs(area(set.outlines[t.proto]!)), 0) / r.area > 0.985;
  it.each(SETS.map((s) => [s.index, s.name] as const))("%i %s: the true solution wins and can be laid piece by piece", (ix) => {
    for (const seed of [ix, ix + 100]) {
      const { set, region, tiles } = cut(ix, seed); expect(fillOf(set, tiles, region)).toMatchObject({ solved: true, inside: true }); expect(fillOf(set, tiles.slice(1), region).solved).toBe(false);
      let laid: Tile[] = [], todo = tiles;
      while (todo.length) {
        const hit = todo.flatMap((t) => { const p = snaps(set, laid, { proto: t.proto, deg: t.deg, flip: t.flip }, { region, limit: Infinity, edges: Infinity }).find((q) => Math.hypot(q.x - t.x, q.y - t.y) < 0.2 && Math.abs(((q.deg - t.deg + 540) % 360) - 180) < 0.2); return p ? [{ t, p }] : []; })[0];
        if (!hit) break; laid = [...laid, mk(hit.p)]; todo = todo.filter((t) => t !== hit.t);
      }
      expect(todo, "every piece of the solution has a legal place").toHaveLength(0); expect(fillOf(set, laid, region).solved).toBe(true);
    }
  });
  it("still lets every minted level be won after its outline is rounded to whole units, and never with a tile missing", () => {
    for (const s of SETS) for (let n = 0; n < 6; n++) {
      const { set, region, tiles } = cut(s.index, s.index * 31 + n); let ring; try { ring = unpackRing(packRing(toLevel(region.ring))); } catch { continue; } // Outlines the contract would refuse cannot be minted.
      const level = asRegion(ring); expect(fillOf(set, tiles, level), `${s.name} ${n}`).toMatchObject({ solved: true, inside: true });
      const least = tiles.reduce((a, b) => (Math.abs(area(set.outlines[a.proto]!)) <= Math.abs(area(set.outlines[b.proto]!)) ? a : b)); expect(fillOf(set, tiles.filter((t) => t !== least), level).solved, `${s.name} ${n} with a gap`).toBe(false);
    }
  });
  it("refuses Floret pentagonal boards the old 98.5% rule let through", () => {
    const { set, region, tiles } = cut(35, 5);
    const nudged = tiles.map((t, i) => (i === 7 ? mk({ ...t, x: t.x + 1.1, y: t.y + 0.4 }) : t)); expect(oldRule(set, nudged, region)).toBe(true); expect(fillOf(set, nudged, region)).toMatchObject({ solved: false, inside: false });
    const wide = region.ring.map(([x, y]) => { const c = tiles[0]!; return [c.x + (x - c.x) * 1.006, c.y + (y - c.y) * 1.006] as const; }), bigger = { ring: wide, area: Math.abs(area(wide)), exact: true };
    expect(oldRule(set, tiles, bigger)).toBe(true); const f = fillOf(set, tiles, bigger); expect(f.inside).toBe(true); expect(f.coverage).toBeGreaterThan(0.985); expect(f.coverage).toBeLessThan(0.995); expect(f.solved).toBe(false);
    const doubled = [...tiles.slice(1), mk(tiles[1]!)]; expect(oldRule(set, doubled, region)).toBe(true); expect(fillOf(set, doubled, region).solved).toBe(false);
  });
});
describe("(c) deals come from a seed", () => {
  it("gives the same board for the same seed and different boards for different seeds, on every set", () => { for (const s of SETS) { const set = loadSet(s.index), d = (n: number) => dealt(set, 48, n); expect(d(9)).toHaveLength(48); expect(d(9).map((t) => t.ref)).toEqual(d(9).map((t) => t.ref)); expect(new Set([1, 2, 3, 4, 5].map((n) => d(n)[0]!.ref)).size).toBeGreaterThan(1); } });
  it.each(["Shatter", "Clear"] as const)("%s: Same board again repeats the deal, New board does not", (m) => {
    g.setMode(m); const { seed } = g.get(), a = ids(); expect(seed).toBeGreaterThan(0); g.act({ kind: "tile", index: 3 }); expect(g.get().tiles.length).toBeLessThan(48);
    g.sameBoard(); expect(g.get()).toMatchObject({ seed, taps: 0 }); expect(ids()).toBe(a); expect(g.canUndo()).toBe(false); g.restart(); expect(g.get().seed).not.toBe(seed);
  });
});
describe("(d) undo and redo restore what the board knew", () => {
  it("keeps a filled silhouette filled, and its score", () => {
    g.setMode("Grow"); g.setSet(19); g.setMode("Bound"); const solve = () => { for (let k = 0; k < 400 && !g.get().solved; k++) { const t = g.targets(); if (!t.length) break; g.act(t[0]!); } };
    solve(); expect(g.get().solved).toBe(true); const won = g.tally()!.total, taps = g.get().taps;
    g.undo(); expect(g.get().solved).toBe(false); expect(g.get().taps).toBe(taps - 1); g.redo(); expect(g.get().solved).toBe(true); expect(g.tally()!.total).toBe(won); expect(g.get().status).toMatch(/filled/);
    g.clearBoard(); expect(g.get().solved).toBe(false); expect(g.tally()!.total).toBe(0); g.undo(); expect(g.get().solved).toBe(true);
  });
  it("keeps a blocked board blocked after undo and redo", () => {
    g.setMode("Locked"); g.act(g.targets()[0]!); g.set({ blocked: true }); const hand = g.get().hand; g.undo(); expect(g.get().blocked).toBe(false); g.redo(); expect(g.get().blocked).toBe(true); expect(g.get().hand).toEqual(hand); expect(g.get().status).toMatch(/No piece fits/); g.undo(); expect(g.get().blocked).toBe(false);
  });
  it("deals the same next piece after an undo, so undo cannot fish for a better one", () => { g.setMode("Grow"); g.setMode("Locked"); const t = g.targets()[0]!; g.act(t); const h = g.get().hand; g.undo(); g.act(t); expect(g.get().hand).toEqual(h); });
  it("moves the pot with the board", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true })); g.setSet(1); g.setMode("Shatter"); g.act({ kind: "tile", index: 0 }); const p = g.get().pot!; expect(p.started).toBe(true); expect(p.bank + p.held).toBeGreaterThan(0);
    g.undo(); expect(g.get().pot!.bank + g.get().pot!.held).toBe(0); g.redo(); expect(g.get().pot).toMatchObject({ bank: p.bank, held: p.held }); expect(g.receiptInput()).toMatchObject({ mode: "Shatter", score: p.bank, taps: 1 });
    vi.advanceTimersByTime(20000); expect(g.get().pot!.expired || g.get().pot!.settled).toBe(true); g.setPace("off"); expect(g.get().pot!.ms).toBeNull(); expect(g.get().taps).toBe(0);
  });
});
describe("a tally belongs to its board", () => {
  const SQ = Math.sqrt(2600), total = () => g.tally()!.total, square = (i: number, j: number) => g.act({ kind: "add", pose: { ...loadSet(19).ref[0]!, x: i * SQ, y: j * SQ }, ref: -1 }), lay = (n: number) => { for (let k = 0; k < n; k++) g.act(g.targets()[0]!); };
  const fresh = () => { g.setMode("Grow"); g.setSet(19); g.restart(); };
  it("counts from nothing after the board is emptied, and undo brings the old tally back", () => {
    fresh(); g.setMode("Free-Lay"); lay(6); const old = total(); expect(g.get().tiles.length).toBe(20); g.clearBoard(); expect(total()).toBe(0);
    square(0, 0); square(1, 0); square(0, 1); square(1, 1); expect(total()).toBe(30); for (let k = 0; k < 5; k++) g.undo(); expect(total()).toBe(old); g.redo(); expect(total()).toBe(0); square(3, 3); expect(total()).toBe(0);
  });
  it("is the same after a visit to another mode", () => {
    fresh(); lay(14); const n = total(); expect(n).toBeGreaterThan(0);
    for (const m of ["Clear", "Shatter", "Bound", "Fill", "Stepped", "Free-Lay"] as const) { g.setMode(m); g.setMode("Grow"); expect(total(), m).toBe(n); expect(g.get().status, m).toBe(""); }
  });
  it("does not count tiles laid in Fill, and says so", () => { fresh(); lay(14); g.setMode("Fill"); g.step(40); vi.advanceTimersByTime(5000); g.setMode("Grow"); expect(g.get().tiles.length).toBeGreaterThan(28); expect(total()).toBe(0); expect(g.get().status).toMatch(/^The tally starts from this board\. Tap an outline/); });
  it("survives a reload, even one made in another mode, and still opens boards saved before this was kept", async () => {
    let kept: string | null = null; vi.stubGlobal("localStorage", { getItem: () => kept, setItem: (_: string, v: string) => { kept = v; } });
    const reload = async () => { vi.advanceTimersByTime(400); vi.resetModules(); return import("../src/game/store"); };
    try {
      fresh(); lay(14); const n = total(), hash = JSON.stringify(g.receiptInput().score); let next = await reload(); expect(next.get().tiles).toHaveLength(28); expect(next.tally()!.total).toBe(n); expect(JSON.stringify(next.receiptInput().score)).toBe(hash);
      g.setMode("Clear"); next = await reload(); expect(next.get().mode).toBe("Grow"); expect(next.tally()!.total).toBe(n);
      const old = JSON.parse(kept!); delete old.opening; kept = JSON.stringify(old); vi.resetModules(); next = await import("../src/game/store"); expect(next.get().tiles).toHaveLength(28); expect(next.tally()!.total).toBe(0);
      kept = JSON.stringify({ ...old, opening: [{ proto: 99 }] }); vi.resetModules(); next = await import("../src/game/store"); expect(next.tally()!.total).toBe(0);
      g.setMode("Free-Lay"); g.clearBoard(); square(0, 0); square(1, 0); square(0, 1); square(1, 1); next = await reload(); expect(next.tally()!.total).toBe(30);
    } finally { vi.stubGlobal("localStorage", undefined); }
  });
});
describe("unscored modes", () => { it.each(["Fill", "Stepped", "Clear", "Follow"] as const)("%s keeps no tally", (m) => { g.setMode(m); expect(g.get().bloom).toBeNull(); expect(g.get().pot).toBeNull(); expect(g.tally()).toBeNull(); }); });
